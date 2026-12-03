// Ausweis auslesen: maschinenlesbare Zone (MRZ) und Anschrift aus dem OCR-Text.
// Personalausweis (Rückseite, 3 × 30 Zeichen) und Reisepass (2 × 44 Zeichen).

export type IdData = {
  lastName: string | null;
  firstName: string | null;
  /** yyyy-MM-dd */
  birthDate: string | null;
  address: string | null;
  /** yyyy-MM-dd */
  expiry: string | null;
  /** Prüfziffer des Geburtsdatums stimmt */
  verified: boolean;
};

const WEIGHTS = [7, 3, 1];
const charValue = (ch: string) => (ch === '<' ? 0 : /\d/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 55);

/** Prüfziffer nach ICAO 9303 */
export function checkDigit(s: string): number {
  let sum = 0;
  for (let i = 0; i < s.length; i++) sum += charValue(s[i]) * WEIGHTS[i % 3];
  return sum % 10;
}

// Typische Lesefehler in Zahlenfeldern
const toDigits = (s: string) => s.replace(/O|Q|D/g, '0').replace(/I|L/g, '1').replace(/Z/g, '2').replace(/S/g, '5').replace(/B/g, '8').replace(/G/g, '6');
// … und in Namen
const toLetters = (s: string) => s.replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B').replace(/2/g, 'Z');

/** OCR-Zeile in MRZ-Zeichen bringen */
export function mrzLine(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[«‹]/g, '<<')
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9<]/g, '<');
}

function mrzDate(yymmdd: string, kind: 'birth' | 'expiry'): string | null {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  const dd = Number(yymmdd.slice(4, 6));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const now = new Date().getFullYear() % 100;
  // Geburt: nie in der Zukunft. Ablauf: höchstens gut 10 Jahre voraus.
  const century = kind === 'birth' ? (yy > now ? 1900 : 2000) : yy > now + 20 ? 1900 : 2000;
  return `${century + yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

const SMALL = new Set(['am', 'an', 'der', 'die', 'das', 'im', 'in', 'ob', 'bei', 'von', 'vom', 'zu', 'zum', 'zur', 'und', 'a', 'd', 'i']);

/** „MUSTERMANN“ → „Mustermann“, „FRANKFURT AM MAIN“ → „Frankfurt am Main“ */
export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((w, i) => (i > 0 && SMALL.has(w.replace(/\.$/, '')) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join('')
    .replace(/strasse\b/g, 'straße')
    .replace(/Strasse\b/g, 'Straße');
}

function names(field: string): { lastName: string | null; firstName: string | null } {
  // Nachname<<Vorname<Zweiter Vorname; ausgefranstes Ende („KKK“ statt „<<<“) abschneiden
  const clean = toLetters(field).replace(/[KC<]{3,}$/, '').replace(/<+$/, '');
  const [last, ...rest] = clean.split('<<');
  const first = rest.join(' ').replace(/</g, ' ').trim();
  const lastName = last.replace(/</g, ' ').trim();
  return { lastName: lastName ? titleCase(lastName) : null, firstName: first ? titleCase(first) : null };
}

type Mrz = Omit<IdData, 'address'>;

/** MRZ in den OCR-Zeilen finden und auslesen */
export function parseMrz(lines: string[]): Mrz | null {
  const cand = lines.map(mrzLine).filter((l) => l.length >= 25 && (l.match(/</g) || []).length >= 2);
  for (let i = 0; i < cand.length; i++) {
    const l = cand[i];
    // Personalausweis, Zeile 2: Geburt(6) Prüf(1) Geschlecht(1) Ablauf(6) Prüf(1) …
    const td1 = toDigits(l.slice(0, 7)) + l[7] + toDigits(l.slice(8, 15));
    const m1 = /^(\d{6})(\d)[MFX<](\d{6})(\d)/.exec(td1);
    if (m1 && cand[i + 1] && !/\d/.test(toLetters(cand[i + 1]).replace(/</g, ''))) {
      const birthDate = mrzDate(m1[1], 'birth');
      if (birthDate) {
        return { ...names(cand[i + 1]), birthDate, expiry: mrzDate(m1[3], 'expiry'), verified: checkDigit(m1[1]) === Number(m1[2]) };
      }
    }
    // Reisepass, Zeile 1: P<Staat Namen; Zeile 2: Nummer(9) Prüf(1) Staat(3) Geburt(6) Prüf(1) Geschlecht(1) Ablauf(6) Prüf(1)
    if (/^P[A-Z<][A-Z<]{3}/.test(l) && cand[i + 1]) {
      const l2 = cand[i + 1];
      const birth = toDigits(l2.slice(13, 19));
      const check = toDigits(l2.slice(19, 20));
      const birthDate = mrzDate(birth, 'birth');
      if (birthDate) {
        return { ...names(l.slice(5)), birthDate, expiry: mrzDate(toDigits(l2.slice(21, 27)), 'expiry'), verified: checkDigit(birth) === Number(check) };
      }
    }
  }
  return null;
}

const STREET = /^([A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß.\- ]{2,}?)\s+(\d{1,4}\s?[a-zA-Z]?(?:\s?[-/]\s?\d{1,4}\s?[a-zA-Z]?)?)$/;
const PLZ = /^(?:D\s?-?\s?)?(\d{5})\s+([A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß.\-/() ]+)$/;

/** Anschrift von der Ausweis-Rückseite: Zeile mit PLZ und Ort, daneben die Straße */
export function parseAddress(lines: string[]): string | null {
  const ls = lines.map((l) => l.replace(/[|_~]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  for (let i = 0; i < ls.length; i++) {
    const plz = PLZ.exec(ls[i]);
    if (!plz) continue;
    const near = [ls[i + 1], ls[i - 1], ls[i + 2]].filter(Boolean) as string[];
    const street = near.map((l) => STREET.exec(l)).find((m) => m && !/anschrift|address|adresse/i.test(m[1]));
    const city = titleCase(plz[2].trim());
    if (street) return `${titleCase(street[1].trim())} ${street[2].replace(/\s+/g, '').toLowerCase()}, ${plz[1]} ${city}`;
    return `${plz[1]} ${city}`;
  }
  return null;
}

/** Fallback für die Vorderseite: Geburtsdatum im Format TT.MM.JJJJ */
function parseFrontBirth(lines: string[]): string | null {
  for (const l of lines) {
    const m = /\b(\d{2})\s?\.\s?(\d{2})\s?\.\s?(19\d{2}|20\d{2})\b/.exec(l);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  }
  return null;
}

/** Alles zusammen: erst die MRZ-Erkennung (genauer), dann der normale Text für die Anschrift */
export function parseIdText(mrzText: string, fullText: string): IdData {
  const mrzLines = mrzText.split(/\r?\n/);
  const fullLines = fullText.split(/\r?\n/);
  const mrz = parseMrz(mrzLines) || parseMrz(fullLines);
  return {
    lastName: mrz?.lastName ?? null,
    firstName: mrz?.firstName ?? null,
    birthDate: mrz?.birthDate ?? parseFrontBirth(fullLines),
    expiry: mrz?.expiry ?? null,
    verified: mrz?.verified ?? false,
    address: parseAddress(fullLines),
  };
}
