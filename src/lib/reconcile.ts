// Abgleich Vermittlerabrechnung ↔ Produktionsbuch (rein funktional, ohne React und Supabase).
import { normalizePolicy, sumCents, type Extract } from './statementParser';
import { isNumberChange } from './storno';
import type { CommissionItem, ProductionEntry } from '@/types';

/** Ab dieser Differenz (in €) ist es eine echte Abweichung, darunter „passt“. */
export const MATCH_TOLERANCE = 0.01;
/** Differenzen darunter: grau als „Rundung/Teilperiode“, keine Aktion nötig. */
export const MINOR_DIFF = 0.1;
/** So lange nach Policierung darf ein Vertrag ohne Beleg sein, bevor er auffällt. */
export const BOOK_ONLY_GRACE_DAYS = 60;
/** Courtagesätze der KFZ-Gesellschaften laut Abrechnung (KG → %), nur für Hinweise. */
export const KFZ_COURTAGE_RATES: Record<string, number> = { '02': 3, '05': 2.5, '13': 2.5 };
/** Versicherungsteuer, mit der ein Brutto-statt-Netto-Fehler erkannt wird. */
export const DEFAULT_INSURANCE_TAX = 0.19;
/** So viele Tage nach Fälligkeit (Ende der letzten bezahlten Periode) darf die Folgerate fehlen */
export const MISSING_RATE_GRACE_DAYS = 14;
/** Höchstabstand zwischen Risikowegfall (alt) und Neuzugang (neu) für einen Nachfolger-Vorschlag */
export const SUCCESSOR_MAX_DAYS = 31;

export type RecItem = Pick<
  CommissionItem,
  | 'id' | 'statement_id' | 'booking_no' | 'policy_norm' | 'policy_raw' | 'customer_raw' | 'line' | 'kind' | 'trigger'
  | 'return_reason' | 'payment_method' | 'start_date' | 'period_from' | 'period_to' | 'plate' | 'duration_years'
  | 'yearly_premium' | 'courtage_base' | 'courtage_rate' | 'company_code' | 'amount_paid' | 'amount_reserve' | 'entry_id' | 'status'
> & Partial<Pick<CommissionItem, 'tariffs'>>;
export type RecStatement = { id: string; statement_date: string; extracts: Extract[] };
export type RecEntry = Pick<
  ProductionEntry,
  | 'id' | 'user_id' | 'policy_number' | 'customer_name' | 'customer_firstname' | 'category' | 'sub_category' | 'status'
  | 'submission_date' | 'policing_date' | 'start_date' | 'payment_method' | 'duration' | 'net_premium' | 'gross_premium' | 'commission_rate'
  | 'commission_amount' | 'commission_received_date' | 'cancelled_at'
> & { cancel_reason?: string | null };

/** Posten mit Datum der Gutschrift (Abrechnung) und der Auszahlung, die ihn abdeckt */
export type RecPosting = RecItem & { creditedOn: string; paidOutOn: string | null; year: number };

export type RecGroup = 'match' | 'diff' | 'statement_only' | 'book_only';
export type BookNote = 'submitted' | 'cancelled' | 'waiting' | 'overdue' | 'year_end';

export type RecRow = {
  key: string;
  policyNorm: string;
  entry: RecEntry | null;
  postings: RecPosting[];
  group: RecGroup;
  /** Summe laut Abrechnung im Jahr (ausgezahlt + Reserve) */
  statementAmount: number;
  paid: number;
  reserve: number;
  bookAmount: number | null;
  diff: number | null;
  /** kleine Differenz (Rundung/Teilperiode) */
  minor: boolean;
  hints: string[];
  /** Laut Abrechnung gutgeschrieben, im Buch aber nicht als erhalten markiert (nur Provision, nicht Courtage) */
  notReceived: { creditedOn: string; paidOutOn: string | null } | null;
  bookNote: BookNote | null;
  /** Nur in Abrechnung: vom Nutzer als Bestand/ignoriert markiert */
  handled: 'stock' | 'ignored' | null;
  /** Vorschlag: dieser Posten ist der Nachfolger eines weggefallenen Vertrags (gleiches Kennzeichen) */
  successorOf: { entry: RecEntry; lossDate: string } | null;
  /** Laufende Courtage: Folgerate fehlt seit Fälligkeit */
  missingRate: { dueOn: string } | null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const pct = (n: number) => `${String(round2(n)).replace('.', ',')} %`;
const COURTAGE_KINDS = new Set(['courtage', 'bestandspflege']);

/** Jahr, zu dem ein Posten gehört: Courtage nach „für die Zeit vom“, sonst nach Abrechnungsdatum */
export const postingYear = (i: Pick<RecItem, 'kind' | 'period_from'>, statementDate: string) =>
  Number((COURTAGE_KINDS.has(i.kind) && i.period_from ? i.period_from : statementDate).slice(0, 4));

/** Datum der ersten Provisionsauszahlung (70.01) am oder nach dem Stichtag */
export function nextPayout(statements: RecStatement[], from: string): string | null {
  const dates = statements
    .flatMap((s) => s.extracts.filter((e) => e.subAccount === '70.01' && e.lines.some((l) => l.kind === 'payout')).map((e) => e.date))
    .filter((d) => d >= from)
    .sort();
  return dates[0] ?? null;
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

function hintsFor(entry: RecEntry, postings: RecPosting[], statementAmount: number): string[] {
  const hints: string[] = [];
  const book = Number(entry.commission_amount) || 0;
  const loss = postings.find((p) => /RISIKOWEGFALL/i.test(p.return_reason || ''));
  if (loss) {
    const since = loss.period_from ? ` ab ${loss.period_from.split('-').reverse().join('.')}` : '';
    hints.push(isNumberChange(entry) ? `Nummernwechsel${since} erfasst, Courtage nur bis dahin` : `Vertrag laut Abrechnung weggefallen (Risikowegfall${since}). Nachfolger?`);
  }

  const care = postings.find((p) => p.kind === 'bestandspflege' && p.courtage_base && p.courtage_rate);
  if (care) {
    const base = Number(care.courtage_base);
    const rate = Number(care.courtage_rate);
    const bookRate = (book / base) * 100;
    if (Math.abs(book - base * (1 + DEFAULT_INSURANCE_TAX) * (rate / 100)) < 0.02) hints.push(`Brutto statt Netto: Courtage vom Nettobeitrag ${base.toFixed(2).replace('.', ',')} € rechnen`);
    else if (Math.abs(bookRate - rate) > 0.05) hints.push(`Anderer Satz: Buch etwa ${pct(bookRate)}, Abrechnung ${pct(rate)}`);
  }

  const life = postings.find((p) => p.duration_years);
  if (life && entry.duration && life.duration_years !== entry.duration) hints.push(`Laufzeit: Buch ${entry.duration} Jahre, Abrechnung ${life.duration_years} Jahre`);

  const pm = postings.find((p) => p.payment_method)?.payment_method;
  if (pm && entry.payment_method && pm !== entry.payment_method) hints.push('Zahlweise im Buch weicht von der Abrechnung ab');

  const kfz = postings.find((p) => p.kind === 'courtage' && p.company_code && KFZ_COURTAGE_RATES[p.company_code]);
  if (kfz && !loss && hints.length === 0) hints.push(`Satz oder Beitrag prüfen: Gesellschaft KG ${kfz.company_code} rechnet ${pct(KFZ_COURTAGE_RATES[kfz.company_code!])} vom Nettobeitrag`);

  if (hints.length === 0) hints.push(statementAmount > book ? 'Abrechnung höher als Buch' : 'Abrechnung niedriger als Buch');
  return hints;
}

/**
 * Baut die Abgleich-Zeilen für ein Jahr.
 * - Zuordnung über die normalisierte VSNR, eine Hand-Verknüpfung (entry_id) geht vor.
 * - Mehrere Posten einer VSNR werden summiert.
 * - Verträge im Buch werden nur gelesen, nie verändert.
 */
export function reconcile(opts: {
  year: number;
  userId: string;
  entries: RecEntry[];
  items: RecItem[];
  statements: RecStatement[];
  isCourtage: (subCategory: string | null | undefined) => boolean;
  today?: string;
}): RecRow[] {
  const { year, userId, statements, isCourtage } = opts;
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const dateOf = new Map(statements.map((s) => [s.id, s.statement_date]));
  const entries = opts.entries.filter((e) => e.user_id === userId);

  const byPolicy = new Map<string, RecEntry>();
  entries.forEach((e) => {
    const n = normalizePolicy(e.policy_number);
    if (n && !byPolicy.has(n)) byPolicy.set(n, e);
  });
  const byId = new Map(entries.map((e) => [e.id, e]));

  // Posten nach Vertrag (oder VSNR, wenn kein Vertrag) bündeln
  const groups = new Map<string, { entry: RecEntry | null; policyNorm: string; postings: RecPosting[] }>();
  for (const it of opts.items) {
    const creditedOn = dateOf.get(it.statement_id);
    if (!creditedOn) continue;
    const entry = (it.entry_id && byId.get(it.entry_id)) || byPolicy.get(it.policy_norm) || null;
    const key = entry ? `e:${entry.id}` : `p:${it.policy_norm}`;
    const g = groups.get(key) || groups.set(key, { entry, policyNorm: it.policy_norm, postings: [] }).get(key)!;
    g.postings.push({ ...it, creditedOn, paidOutOn: nextPayout(statements, creditedOn), year: postingYear(it, creditedOn) });
  }

  const rows: RecRow[] = [];
  for (const [key, g] of groups) {
    const all = g.postings.sort((a, b) => a.creditedOn.localeCompare(b.creditedOn) || a.booking_no.localeCompare(b.booking_no));
    // Provision (Leben/KV) einmalig: alle Jahre zählen; Courtage: nur Raten dieses Jahres
    const courtage = all.every((p) => COURTAGE_KINDS.has(p.kind));
    const inYear = courtage ? all.filter((p) => p.year === year) : all;
    const relevant = inYear.length > 0 && (courtage || all.some((p) => p.year === year) || (g.entry && g.entry.submission_date.startsWith(`${year}-`)));
    if (!relevant) continue;

    const paid = sumCents(inYear.map((p) => Number(p.amount_paid)));
    const reserve = sumCents(inYear.map((p) => Number(p.amount_reserve)));
    const statementAmount = sumCents([paid, reserve]);
    const row: RecRow = {
      key, policyNorm: g.policyNorm, entry: g.entry, postings: all, group: 'statement_only', statementAmount, paid, reserve,
      bookAmount: null, diff: null, minor: false, hints: [], notReceived: null, bookNote: null, handled: null,
      successorOf: null, missingRate: missingRate(all, g.entry, today),
    };

    if (g.entry) {
      const book = round2(Number(g.entry.commission_amount) || 0);
      row.bookAmount = book;
      row.diff = round2(statementAmount - book);
      const abs = Math.abs(row.diff);
      if (abs <= MATCH_TOLERANCE + 1e-9) row.group = 'match';
      else {
        row.group = 'diff';
        row.minor = abs < MINOR_DIFF;
        row.hints = row.minor ? ['Rundung oder Teilperiode'] : hintsFor(g.entry, inYear, statementAmount);
      }
      if (!isCourtage(g.entry.sub_category) && !g.entry.commission_received_date && statementAmount > 0) {
        const first = inYear.find((p) => Number(p.amount_paid) > 0) || inYear[0];
        row.notReceived = { creditedOn: first.creditedOn, paidOutOn: first.paidOutOn };
      }
    } else {
      const st = all.map((p) => p.status || 'open');
      row.handled = st.every((s) => s === 'stock') ? 'stock' : st.every((s) => s !== 'open') ? 'ignored' : null;
    }
    rows.push(row);
  }

  // Im Buch, aber ohne Beleg in diesem Jahr
  const matched = new Set(rows.filter((r) => r.entry).map((r) => r.entry!.id));
  for (const e of entries) {
    if (matched.has(e.id) || !String(e.submission_date || '').startsWith(`${year}-`)) continue;
    let note: BookNote;
    if (e.status === 'cancelled') note = 'cancelled';
    else if (e.status === 'submitted') note = 'submitted';
    else if (isCourtage(e.sub_category) && e.category !== 'car') note = 'year_end';
    else note = daysBetween(e.policing_date || e.submission_date, today) > BOOK_ONLY_GRACE_DAYS ? 'overdue' : 'waiting';
    rows.push({
      key: `e:${e.id}`, policyNorm: normalizePolicy(e.policy_number), entry: e, postings: [], group: 'book_only',
      statementAmount: 0, paid: 0, reserve: 0, bookAmount: round2(Number(e.commission_amount) || 0), diff: null, minor: false,
      hints: [], notReceived: null, bookNote: note, handled: null, successorOf: null, missingRate: null,
    });
  }

  // Nachfolger: Risikowegfall beim alten Vertrag, Neuzugang mit gleichem Kennzeichen beim neuen
  const plate = (p: string | null) => String(p || '').replace(/[\s-]/g, '').toUpperCase();
  const losses = rows.flatMap((r) =>
    r.entry ? r.postings.filter((p) => /RISIKOWEGFALL/i.test(p.return_reason || '') && p.plate && p.period_from).map((p) => ({ entry: r.entry!, plate: plate(p.plate), date: p.period_from! })) : [],
  );
  for (const r of rows) {
    if (r.group !== 'statement_only') continue;
    const start = r.postings.find((p) => /NEUZUGANG/i.test(p.trigger || '') && p.plate && p.period_from);
    if (!start) continue;
    const loss = losses.find((l) => l.plate === plate(start.plate) && Math.abs(daysBetween(l.date, start.period_from!)) <= SUCCESSOR_MAX_DAYS);
    if (loss) r.successorOf = { entry: loss.entry, lossDate: loss.date };
  }
  return rows;
}

/**
 * Fehlende Folgerate bei laufender Courtage aus der Abrechnung (KFZ): Die nächste Rate ist am Ende der
 * letzten bezahlten Periode fällig. Fehlt sie MISSING_RATE_GRACE_DAYS danach noch, wird gemeldet.
 * Nicht bei weggefallenen oder stornierten Verträgen und nicht bei Einmalzahlung.
 */
function missingRate(postings: RecPosting[], entry: RecEntry | null, today: string): { dueOn: string } | null {
  const rates = postings.filter((p) => p.kind === 'courtage' && p.period_to && p.payment_method && p.payment_method !== 'one_time');
  if (!rates.length) return null;
  if (postings.some((p) => /RISIKOWEGFALL/i.test(p.return_reason || ''))) return null;
  if (entry && entry.status === 'cancelled') return null;
  const dueOn = rates.map((p) => p.period_to!).sort().at(-1)!;
  return daysBetween(dueOn, today) > MISSING_RATE_GRACE_DAYS ? { dueOn } : null;
}

/** Offene Punkte: echte Abweichungen, unbearbeitete Posten ohne Vertrag, fehlende „erhalten“-Markierungen, überfällige Verträge */
export const openPoints = (rows: RecRow[]) =>
  rows.filter((r) => (r.group === 'diff' && !r.minor) || (r.group === 'statement_only' && !r.handled) || r.notReceived || r.bookNote === 'overdue' || r.missingRate).length;
