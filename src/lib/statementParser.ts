// Parser für NÜRNBERGER-Vermittlerabrechnungen (PDF → Kontoauszüge und Detailposten).
// Rein funktional: bekommt Textzeilen mit x-Positionen (aus pdf.js) und liefert strukturierte Daten.
// Ohne React, ohne Supabase, damit er voll testbar ist.

/** Ein Textstück einer Zeile: linker und rechter Rand in Leserichtung */
export type PdfItem = { x: number; x2: number; s: string };
export type PdfLine = { items: PdfItem[] };

/** Rohdaten aus pdf.js `getTextContent()` (nur die Felder, die wir brauchen) */
export type RawTextItem = { str: string; transform: number[]; width: number };

/**
 * Text-Items einer Seite zu Zeilen bündeln (gleiche Höhe, nach x sortiert).
 * Gedrehte Seiten (Bestandspflege-Tabellen laufen um 90° gedreht) werden so ausgerichtet,
 * dass die Leserichtung wieder x ist.
 */
export function linesFromTextItems(items: RawTextItem[]): PdfLine[] {
  const rows: { v: number; items: PdfItem[] }[] = [];
  for (const it of items) {
    const s = (it.str || '').trim();
    if (!s) continue;
    const [a, b, , , e, f] = it.transform;
    const rotated = Math.abs(b) > Math.abs(a);
    const u = rotated ? f : e; // Position in Leserichtung
    const v = rotated ? e : -f; // Zeile (von oben nach unten)
    let row = rows.find((r) => Math.abs(r.v - v) <= 2);
    if (!row) rows.push((row = { v, items: [] }));
    row.items.push({ x: u, x2: u + (it.width || 0), s });
  }
  return rows
    .sort((p, q) => p.v - q.v)
    .map((r) => ({ items: r.items.sort((p, q) => p.x - q.x) }));
}

export type LedgerKind = 'credit' | 'debit' | 'payout';
export type LedgerLine = {
  bookingNo: string;
  text: string;
  /** Buchungsmonat laut Verwendungszweck, z. B. '05.26' */
  bookingMonth: string | null;
  /** + zu Ihren Gunsten, − zu Ihren Lasten */
  amount: number;
  kind: LedgerKind;
};
export type Extract = {
  /** '70.01' (Provision) oder '91.01' (Stornoreserve) */
  subAccount: string;
  no: number;
  date: string;
  balanceBefore: number | null;
  balanceAfter: number | null;
  lines: LedgerLine[];
};

export type ItemKind = 'abschluss' | 'courtage' | 'bestandspflege' | 'korrektur';
export type Tariff = { name: string; amount: number };
export type StatementItem = {
  bookingNo: string;
  /** KG der Gesellschaft, z. B. '02' */
  company: string | null;
  policyRaw: string;
  policyNorm: string;
  customer: string | null;
  line: string | null;
  kind: ItemKind;
  paymentMethod: string | null;
  start: string | null;
  end: string | null;
  trigger: string | null;
  returnReason: string | null;
  applicationDate: string | null;
  dueDate: string | null;
  periodFrom: string | null;
  periodTo: string | null;
  plate: string | null;
  duration: number | null;
  yearlyPremium: number | null;
  /** Bestandspflege: courtageberechtigter Beitrag und Satz */
  courtageBase: number | null;
  courtageRate: number | null;
  /** Buchungsmonat 'YYYY-MM' laut „gebucht in“ */
  bookingMonth: string | null;
  /** Unterkonto 70.01 (ausgezahlt) */
  paid: number;
  /** Unterkonto 91.01 (Stornoreserve) */
  reserve: number;
  tariffs: Tariff[];
};

export type EndTotal = { bookingNo: string; subAccount: string; label: string; month: string; amount: number };
export type Check = { ok: boolean; message: string };

export type ParsedStatement = {
  date: string | null;
  agentNumber: string | null;
  maId: string | null;
  extracts: Extract[];
  items: StatementItem[];
  endTotals: EndTotal[];
  checks: Check[];
};

const MONEY = /^-?\d{1,3}(?:\.\d{3})*,\d{2}-?$/;
const DATE = '(\\d{2}\\.\\d{2}\\.\\d{4})';

/** Deutscher Betrag mit nachgestelltem Minus: '1.234,56-' → -1234.56 */
export function parseMoney(s: string): number {
  const t = s.trim();
  const neg = t.endsWith('-') || t.startsWith('-');
  const n = Number(t.replace(/-/g, '').replace(/\./g, '').replace(',', '.'));
  return neg ? -n : n;
}

/** 'TT.MM.JJJJ' → 'JJJJ-MM-TT' */
export const isoDate = (d: string | null | undefined) => (d ? `${d.slice(6, 10)}-${d.slice(3, 5)}-${d.slice(0, 2)}` : null);

/** VSNR für den Abgleich: Präfix bis '/' bzw. BA-Spalte weg, nur Ziffern, ohne führende Nullen */
export function normalizePolicy(raw: string | null | undefined): string {
  const t = String(raw || '').trim();
  const withoutPrefix = t.includes('/') ? t.slice(t.lastIndexOf('/') + 1) : t.replace(/^\d{2}\s+(?=\d)/, '');
  return withoutPrefix.replace(/\D/g, '').replace(/^0+/, '');
}

/** Cent-genau summieren */
export const sumCents = (values: number[]) => values.reduce((s, v) => s + Math.round(v * 100), 0) / 100;

const PAYMENT: Record<string, string> = {
  monatlich: 'monthly', vierteljährlich: 'quarterly', halbjährlich: 'half_yearly', jährlich: 'yearly', einmalig: 'one_time',
  '1/12': 'monthly', '1/4': 'quarterly', '1/2': 'half_yearly', '1/1': 'yearly',
};
const paymentOf = (s: string | null | undefined) => (s ? PAYMENT[s.toLowerCase()] ?? null : null);

const MONTHS: Record<string, string> = { Jan: '01', Feb: '02', Mär: '03', Mrz: '03', Apr: '04', Mai: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Okt: '10', Nov: '11', Dez: '12' };

const textOf = (l: PdfLine) => l.items.map((i) => i.s).join('  ');
const lastMoney = (l: PdfLine) => {
  const last = l.items[l.items.length - 1];
  return last && MONEY.test(last.s) ? last : null;
};
const pick = (text: string, re: RegExp) => {
  const m = text.match(re);
  return m ? m[1].trim() || null : null;
};

function emptyItem(bookingNo: string, company: string | null, bookingMonth: string | null, policyRaw: string): StatementItem {
  return {
    bookingNo, company, policyRaw, policyNorm: normalizePolicy(policyRaw), customer: null, line: null, kind: 'abschluss',
    paymentMethod: null, start: null, end: null, trigger: null, returnReason: null, applicationDate: null, dueDate: null,
    periodFrom: null, periodTo: null, plate: null, duration: null, yearlyPremium: null, courtageBase: null, courtageRate: null,
    bookingMonth, paid: 0, reserve: 0, tariffs: [],
  };
}

/** Eine Abrechnung (alle Seiten eines PDFs) auswerten */
export function parseStatement(lines: PdfLine[]): ParsedStatement {
  const out: ParsedStatement = { date: null, agentNumber: null, maId: null, extracts: [], items: [], endTotals: [], checks: [] };
  let mode: 'none' | 'ledger' | 'summary' | 'block' | 'table' = 'none';
  let extract: Extract | null = null;
  let creditX: number | null = null; // linker Rand der Spalte „zu Ihren Gunsten“
  let company: string | null = null;
  let bookingNo = '';
  let bookingMonth: string | null = null;
  let item: StatementItem | null = null;
  let inTariffs = false;
  let endLabel = '';

  // Vorzeichen nach Spalte: rechts von „Gunsten“ = +, sonst Lasten = −
  const signed = (l: PdfLine, money: PdfItem) => {
    const v = parseMoney(money.s);
    if (creditX == null) return v;
    return money.x2 > creditX ? v : -v;
  };

  for (const l of lines) {
    const t = textOf(l);
    if (!t) continue;

    if (!out.date) out.date = isoDate(pick(t, new RegExp(`^Nürnberg,\\s+${DATE}`)));
    if (!out.agentNumber) out.agentNumber = pick(t, /^Vermittler-Nummer\s+(\d{3}\.\d{2}\.\d{4})/);
    if (!out.maId) out.maId = pick(t, /MA-ID\s+(\d+)/);

    // Kopf eines Kontoauszugs
    const ka = t.match(new RegExp(`^Kontoauszug\\s+Nr\\.\\s*(\\d+)\\s+vom\\s+${DATE}\\s+Konto\\s+[\\d.]*?(\\d{2}\\.\\d{2})\\s+-`));
    if (ka) {
      mode = 'ledger';
      extract = { subAccount: ka[3], no: Number(ka[1]), date: isoDate(ka[2])!, balanceBefore: null, balanceAfter: null, lines: [] };
      out.extracts.push(extract);
      continue;
    }

    // Listenart: Summenblatt, Block-Format oder Tabelle. Wiederholt sich bei Seitenumbrüchen.
    const la = t.match(/^Listenart\s+(.+?)\s+Währung/);
    if (la) {
      mode = la[1] === 'Summenblatt' ? 'summary' : la[1] === 'Bestandspflege' ? 'table' : 'block';
      continue;
    }

    // Gesellschaft als Überschrift: „GARANTA Versicherungs-AG (13)“
    const kg = t.match(/^(?:NÜRNBERGER|GARANTA)\b[^,]*\((\d{2})\)$/);
    if (kg) {
      if (mode === 'block' || mode === 'table') company = kg[1];
      continue;
    }

    if (mode === 'ledger' && extract) {
      const gunsten = l.items.find((i) => /^Gunsten/.test(i.s));
      if (gunsten && /Lasten/.test(t)) {
        creditX = gunsten.x;
        continue;
      }
      const money = lastMoney(l);
      if (!money) continue;
      if (/^Alter Kontostand/.test(t)) extract.balanceBefore = signed(l, money);
      else if (/^Neuer Kontostand/.test(t)) extract.balanceAfter = signed(l, money);
      else {
        const m = t.match(/^(\d{5})\s+(.+?)\s+\S+$/);
        if (!m) continue;
        const amount = signed(l, money);
        const text = m[2].replace(/\s+/g, ' ');
        const month = text.match(/\s(\d{2}\.\d{2})$/);
        extract.lines.push({
          bookingNo: m[1],
          text: month ? text.slice(0, -month[0].length) : text,
          bookingMonth: month ? month[1] : null,
          amount,
          kind: /auszahlung/i.test(text) ? 'payout' : amount < 0 ? 'debit' : 'credit',
        });
      }
      continue;
    }

    if (mode !== 'block' && mode !== 'table') continue;

    const gm = t.match(/^gebucht in\s+(\d{2})\/(\d{4})$/);
    if (gm) {
      bookingMonth = `${gm[2]}-${gm[1]}`;
      continue;
    }
    const bn = t.match(/^Beleg-Nr\.\s*(\d+)$/);
    if (bn) {
      bookingNo = bn[1];
      continue;
    }

    // Endsummen (erste Zeile mit „Endsummen“, Folgezeilen ohne)
    if (/Beleg-Nummer\s+\d+/.test(t)) {
      const money = lastMoney(l);
      const m = t.match(/^(?:Endsummen\s+)?(\S+)\s+(\S+)\s+(\d{2})\s+Beleg-Nummer\s+(\d+)\s+Unterkonto\s+(\d{2}\.\d{2})/);
      if (m && money) {
        endLabel = m[1];
        out.endTotals.push({ bookingNo: m[4], subAccount: m[5], label: endLabel, month: `20${m[3]}-${MONTHS[m[2]] ?? '??'}`, amount: parseMoney(money.s) });
      }
      inTariffs = false;
      continue;
    }

    if (mode === 'table') {
      // Bestandspflege: eine Zeile je Vertrag
      const row = t.match(new RegExp(`^(\\d{2})\\s+(\\d{5,})\\s+(.+?)\\s+${DATE}\\s+(.*)$`));
      if (!row) continue;
      const money = lastMoney(l);
      if (!money) continue;
      const it = emptyItem(bookingNo, company, bookingMonth, `${row[1]} ${row[2]}`);
      it.kind = 'bestandspflege';
      it.customer = row[3];
      it.dueDate = isoDate(row[4]);
      const rest = row[5];
      const pw = rest.match(/(?:^|\s)(1\/\d{1,2})(?:\s|$)/);
      it.paymentMethod = paymentOf(pw?.[1]);
      it.trigger = pw ? rest.slice(0, pw.index).trim().replace(/\s+/g, ' ') || null : null;
      const rate = rest.match(/(\d+,\d+)\s*%/);
      it.courtageRate = rate ? parseMoney(rate[1]) : null;
      const amounts = l.items.filter((i) => MONEY.test(i.s));
      if (amounts.length >= 2) it.courtageBase = parseMoney(amounts[amounts.length - 2].s);
      it.paid = parseMoney(money.s);
      out.items.push(it);
      continue;
    }

    // Block-Format
    const vs = t.match(/^BA\/VSNR\s+(\S+)/);
    if (vs) {
      item = emptyItem(bookingNo, company, bookingMonth, vs[1]);
      item.line = pick(t, /Sparte\s+(.+?)(?:\s+Ref\. Vermittler|$)/);
      out.items.push(item);
      inTariffs = false;
      continue;
    }
    if (!item) continue;

    if (/^Name VN/.test(t)) {
      item.customer = pick(t, /^Name VN\s+(.+?)\s+Beginn\/Ablauf/);
      const ba = t.match(new RegExp(`Beginn\\/Ablauf\\s+${DATE}(?:\\s*\\/\\s*${DATE})?`));
      item.start = isoDate(ba?.[1]);
      item.end = isoDate(ba?.[2]);
      item.paymentMethod = paymentOf(pick(t, /Zahlweise\s+(\S+)/));
      continue;
    }
    if (/^Vorgang/.test(t)) {
      item.dueDate = isoDate(pick(t, new RegExp(`Fälligkeit\\s+${DATE}`)));
      continue;
    }
    if (/^Auslöser/.test(t)) {
      item.trigger = pick(t, /^Auslöser\s+(.*?)\s*Antrag\/Prov-Ber\. von/);
      item.applicationDate = isoDate(pick(t, new RegExp(`Antrag\\/Prov-Ber\\. von\\s+${DATE}`)));
      continue;
    }
    if (/^Retouren-Grund/.test(t)) {
      item.returnReason = pick(t, /^Retouren-Grund\s+(.*?)\s*Änd\.beginn/);
      continue;
    }
    if (/Zusatz-Info|für die Zeit vom|Versicherungssumme:/.test(t)) {
      const d = pick(t, /Dauer:\s+(\d+)\s+Jahre/);
      if (d) item.duration = Number(d);
      const jb = pick(t, /Jahresbeitrag:\s+([\d.,]+-?)/);
      if (jb) item.yearlyPremium = parseMoney(jb);
      const plate = pick(t, /amtliches Kennzeichen\s+(.+?)(?:\s{2,}|\s+für die Zeit vom|$)/);
      if (plate) item.plate = plate;
      const p = t.match(new RegExp(`für die Zeit vom\\s+${DATE}\\s+bis\\s+${DATE}`));
      if (p) {
        item.periodFrom = isoDate(p[1]);
        item.periodTo = isoDate(p[2]);
      }
      continue;
    }
    if (/^Provisionskorrektur$/.test(t)) {
      item.kind = 'korrektur';
      continue;
    }
    if (/Courtageberechtigter Betrag/.test(t)) {
      if (item.kind === 'abschluss') item.kind = 'courtage';
      continue;
    }

    const money = lastMoney(l);
    if (/^Buchung\s/.test(t) && money) {
      item.paid = sumCents([item.paid, parseMoney(money.s)]);
      inTariffs = false;
      continue;
    }
    if (/^Stornoreserve\s+\S+$/.test(t) && money) {
      item.reserve = sumCents([item.reserve, parseMoney(money.s)]);
      continue;
    }
    if (/^Tarife\s/.test(t)) inTariffs = true;
    if (inTariffs && money) {
      const name = l.items[0].s === 'Tarife' ? l.items[1]?.s : l.items[0].s;
      item.tariffs.push({ name: name || '', amount: parseMoney(money.s) });
    }
  }

  out.checks = selfCheck(out);
  return out;
}

/**
 * Selbstprüfung einer Abrechnung:
 * – Summe der Detailposten je Beleg und Unterkonto = Kontoauszugszeilen = Endsummen
 * – Saldo-Fortschreibung je Kontoauszug
 */
export function selfCheck(s: Pick<ParsedStatement, 'extracts' | 'items' | 'endTotals'>): Check[] {
  const checks: Check[] = [];
  const fmt = (n: number) => n.toFixed(2).replace('.', ',');

  for (const e of s.extracts) {
    const expected = sumCents([e.balanceBefore ?? 0, ...e.lines.map((l) => l.amount)]);
    const ok = e.balanceAfter != null && Math.abs(expected - e.balanceAfter) < 0.005;
    checks.push({ ok, message: `Kontoauszug ${e.subAccount} Nr. ${e.no}: Saldo ${fmt(e.balanceBefore ?? 0)} → ${fmt(e.balanceAfter ?? 0)}${ok ? '' : ` (gerechnet ${fmt(expected)})`}` });
  }

  const keys = new Set<string>();
  s.extracts.forEach((e) => e.lines.filter((l) => l.kind !== 'payout').forEach((l) => keys.add(`${l.bookingNo}|${e.subAccount}`)));
  s.items.forEach((i) => {
    if (i.paid) keys.add(`${i.bookingNo}|70.01`);
    if (i.reserve) keys.add(`${i.bookingNo}|91.01`);
  });
  s.endTotals.forEach((t) => keys.add(`${t.bookingNo}|${t.subAccount}`));

  for (const key of [...keys].sort()) {
    const [no, sub] = key.split('|');
    const ledger = sumCents(s.extracts.filter((e) => e.subAccount === sub).flatMap((e) => e.lines.filter((l) => l.bookingNo === no && l.kind !== 'payout').map((l) => l.amount)));
    const items = sumCents(s.items.filter((i) => i.bookingNo === no).map((i) => (sub === '91.01' ? i.reserve : i.paid)));
    const totals = sumCents(s.endTotals.filter((t) => t.bookingNo === no && t.subAccount === sub).map((t) => t.amount));
    const ok = Math.abs(ledger - items) < 0.005 && Math.abs(ledger - totals) < 0.005;
    checks.push({ ok, message: `Beleg ${no} (${sub}): Kontoauszug ${fmt(ledger)}, Posten ${fmt(items)}, Endsummen ${fmt(totals)}` });
  }
  return checks;
}

/**
 * Lücken in der Nummerierung der Kontoauszüge je Unterkonto und Jahr (über alle importierten Abrechnungen).
 * Die Nummern beginnen jedes Jahr bei 1.
 */
export function missingExtracts(extracts: { subAccount: string; no: number; date: string }[]): { subAccount: string; year: number; no: number }[] {
  const groups = new Map<string, Set<number>>();
  extracts.forEach((e) => {
    const key = `${e.subAccount}|${e.date.slice(0, 4)}`;
    (groups.get(key) || groups.set(key, new Set()).get(key)!).add(e.no);
  });
  const missing: { subAccount: string; year: number; no: number }[] = [];
  for (const [key, nos] of [...groups].sort()) {
    const [subAccount, year] = key.split('|');
    const max = Math.max(...nos);
    for (let no = 1; no <= max; no++) if (!nos.has(no)) missing.push({ subAccount, year: Number(year), no });
  }
  return missing;
}

export type LedgerTotals = {
  /** Gutschriften und Belastungen auf 70.01 (ohne Auszahlungen) */
  credits: number;
  /** Auszahlungen aufs Bankkonto (positiv) */
  payouts: number;
  /** Zuführungen zur Stornoreserve 91.01 */
  reserve: number;
  /** Saldo 70.01 vor dem ersten und nach dem letzten Auszug */
  openingBalance: number | null;
  closingBalance: number | null;
  closingDate: string | null;
  /** Auszüge 70.01, nach denen der Saldo negativ war */
  negative: { date: string; balance: number }[];
};

/** Kontrollsummen über Kontoauszüge (beliebig viele Abrechnungen, Reihenfolge egal). */
export function ledgerTotals(extracts: Extract[]): LedgerTotals {
  const sorted = [...extracts].sort((a, b) => a.date.localeCompare(b.date) || a.no - b.no);
  const prov = sorted.filter((e) => e.subAccount === '70.01');
  const res = sorted.filter((e) => e.subAccount === '91.01');
  const last = prov[prov.length - 1];
  return {
    credits: sumCents(prov.flatMap((e) => e.lines.filter((l) => l.kind !== 'payout').map((l) => l.amount))),
    payouts: -sumCents(prov.flatMap((e) => e.lines.filter((l) => l.kind === 'payout').map((l) => l.amount))),
    reserve: sumCents(res.flatMap((e) => e.lines.map((l) => l.amount))),
    openingBalance: prov[0]?.balanceBefore ?? null,
    closingBalance: last?.balanceAfter ?? null,
    closingDate: last?.date ?? null,
    negative: prov.filter((e) => (e.balanceAfter ?? 0) < 0).map((e) => ({ date: e.date, balance: e.balanceAfter ?? 0 })),
  };
}

/** Vermittlernummern vergleichen, egal ob mit Punkten geschrieben */
export const sameAgent = (a: string | null | undefined, b: string | null | undefined) => {
  const x = String(a || '').replace(/\D/g, '');
  return !!x && x === String(b || '').replace(/\D/g, '');
};
