import type { PdfLine } from '@/lib/statementParser';

/**
 * Antrag (z. B. NÜRNBERGER BT4all) aus Zeilen mit x-Position lesen.
 * Werte werden über ihre Beschriftung gefunden: rechts daneben in derselben Zeile
 * bzw. bei der Kopftabelle (Abschluss-/Betreuungsstelle) in der Spalte darunter.
 * Was nicht eindeutig gefunden wird, bleibt weg. Häkchen (z. B. Ersatzantrag) sind
 * im PDF nur gezeichnet und werden deshalb bewusst nicht gelesen.
 */
export type ApplicationData = {
  gross_premium?: number;
  net_premium?: number;
  payment_method?: string;
  start_date?: string;
  end_date?: string;
  duration?: number;
  submission_date?: string;
  closer_number?: string;
  advisor_number?: string;
};

const PAYMENT: Record<string, string> = {
  monatlich: 'monthly',
  vierteljährlich: 'quarterly',
  halbjährlich: 'half_yearly',
  jährlich: 'yearly',
  einmalig: 'one_time',
};
const PAY_WORDS = 'monatlich|vierteljährlich|halbjährlich|jährlich|einmalig';

const DATE = /(\d{2})\.(\d{2})\.(\d{4})/;
const isoDate = (s: string) => {
  const m = s.match(DATE);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined;
};
const amount = (s: string) => {
  const m = s.match(/^(\d{1,3}(?:\.\d{3})*,\d{2})\s*EUR\b/);
  return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : undefined;
};
const digits = (s: string | null | undefined) => (s || '').replace(/\D/g, '');

/** Text rechts neben der Beschriftung in derselben Zeile (Rest des Felds oder nächstes Feld) */
function valueRightOf(lines: PdfLine[], label: RegExp): { label: RegExpMatchArray; value: string } | null {
  for (const line of lines) {
    for (let i = 0; i < line.items.length; i += 1) {
      const m = line.items[i].s.match(label);
      if (!m) continue;
      const restOfItem = line.items[i].s.slice((m.index || 0) + m[0].length).trim();
      const value = restOfItem || line.items[i + 1]?.s.trim() || '';
      return { label: m, value };
    }
  }
  return null;
}

/** Wert in der Spalte unter einer Kopf-Beschriftung (bis zur nächsten Spalte) */
function columnBelow(lines: PdfLine[], header: string): string | undefined {
  for (let n = 0; n < lines.length - 1; n += 1) {
    const heads = lines[n].items;
    const i = heads.findIndex((it) => it.s.trim() === header);
    if (i < 0) continue;
    const from = heads[i].x - 3;
    const to = heads[i + 1] ? heads[i + 1].x - 3 : Infinity;
    const cell = lines[n + 1].items.filter((it) => it.x >= from && it.x < to).map((it) => it.s).join(' ');
    const d = digits(cell);
    return /^[\d\s.]+$/.test(cell.trim()) && d.length >= 6 ? d : undefined;
  }
  return undefined;
}

/** Ganze Jahre zwischen zwei ISO-Daten; bei Restmonaten undefined (nicht raten) */
function wholeYears(from: string, to: string): number | undefined {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  if (fm !== tm || fd !== td || ty <= fy) return undefined;
  return ty - fy;
}

export function parseApplicationLines(lines: PdfLine[]): ApplicationData {
  const r: ApplicationData = {};

  // Tarifbeitrag = Brutto, Zahlbeitrag = Netto (nach Überschuss); Zahlweise steckt in der Beschriftung
  const gross = valueRightOf(lines, new RegExp(`^Tarifbeitrag (${PAY_WORDS})$`, 'i'));
  if (gross) {
    const v = amount(gross.value);
    if (v !== undefined) {
      r.gross_premium = v;
      r.payment_method = PAYMENT[gross.label[1].toLowerCase()];
    }
  }
  const net = valueRightOf(lines, new RegExp(`^Zahlbeitrag (${PAY_WORDS})$`, 'i'));
  const netValue = net && amount(net.value);
  if (netValue !== undefined && netValue !== null) r.net_premium = netValue;

  const start = valueRightOf(lines, /^Vertragsbeginn$/i);
  const startIso = start && DATE.test(start.value) ? isoDate(start.value) : undefined;
  if (startIso) r.start_date = startIso;

  const end = valueRightOf(lines, /^Vertragsdauer$/i);
  const endIso = end && /^bis\s/i.test(end.value) ? isoDate(end.value) : undefined;
  if (endIso) r.end_date = endIso;

  const pay = valueRightOf(lines, /^Beitragszahlungsdauer$/i);
  const payIso = pay && /^bis\s/i.test(pay.value) ? isoDate(pay.value) : undefined;
  if (startIso && payIso) {
    const years = wholeYears(startIso, payIso);
    if (years) r.duration = years;
  }

  const created = valueRightOf(lines, /^Antragserstellungsdatum:?/i);
  const createdIso = created && isoDate(created.value);
  if (createdIso) r.submission_date = createdIso;

  const closer = columnBelow(lines, 'Abschlussstelle');
  if (closer) r.closer_number = closer;
  const advisor = columnBelow(lines, 'Betreuungsstelle');
  if (advisor) r.advisor_number = advisor;

  return r;
}

/**
 * Person zur Vermittlernummer finden; verglichen werden nur die Ziffern.
 * Nur freigeschaltete Profile, die eigene Nummer zuerst; bei mehreren Treffern keiner (nicht raten).
 */
export function matchAgency<T extends { id: string; agency_number?: string | null; is_approved?: boolean | null }>(
  number: string | undefined,
  people: T[],
  selfId?: string,
): string | null {
  const d = digits(number);
  if (!d) return null;
  const hits = people.filter((p) => p.is_approved !== false && digits(p.agency_number) === d);
  if (selfId && hits.some((p) => p.id === selfId)) return selfId;
  return hits.length === 1 ? hits[0].id : null;
}
