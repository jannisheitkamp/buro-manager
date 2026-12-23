import { describe, expect, it } from 'vitest';
import { nextPayout, openPoints, reconcile, type RecEntry, type RecItem, type RecStatement } from './reconcile';

// Nur erfundene Nummern und Beträge
const U = 'user-1';
const entry = (p: Partial<RecEntry>): RecEntry => ({
  id: p.id || `e-${p.policy_number}`, user_id: U, policy_number: '', customer_name: 'Muster', customer_firstname: 'Max', category: 'life',
  sub_category: 'BU', status: 'policed', submission_date: '2026-03-01', policing_date: '2026-03-05', start_date: '2026-04-01',
  payment_method: 'monthly', duration: 30, net_premium: 50, gross_premium: 50, commission_rate: 12, commission_amount: 100, commission_received_date: null,
  cancelled_at: null, ...p,
});
let n = 0;
const item = (p: Partial<RecItem>): RecItem => ({
  id: `i${n++}`, statement_id: 's1', booking_no: '10001', policy_norm: '', policy_raw: '', customer_raw: null, line: null, kind: 'abschluss',
  trigger: null, return_reason: null, payment_method: null, start_date: null, period_from: null, period_to: null, plate: null,
  duration_years: null, yearly_premium: null, courtage_base: null, courtage_rate: null, company_code: null, amount_paid: 0, amount_reserve: 0,
  entry_id: null, status: 'open', ...p,
});
const payoutExtract = (date: string) => ({ subAccount: '70.01', no: 1, date, balanceBefore: 0, balanceAfter: 0, lines: [{ bookingNo: '', text: 'Auszahlung', bookingMonth: null, amount: -1, kind: 'payout' as const }] });
const statements: RecStatement[] = [
  { id: 's1', statement_date: '2026-05-10', extracts: [] },
  { id: 's2', statement_date: '2026-05-20', extracts: [payoutExtract('2026-05-20')] },
  { id: 's3', statement_date: '2026-09-01', extracts: [] },
];
const courtage = (s?: string | null) => s === 'KFZ' || s === 'PHV';
const run = (entries: RecEntry[], items: RecItem[]) =>
  reconcile({ year: 2026, userId: U, entries, items, statements, isCourtage: courtage, today: '2026-12-20' });

describe('reconcile', () => {
  it('summiert ausgezahlt und Reserve und meldet „passt“ innerhalb von 1 Cent', () => {
    const rows = run([entry({ policy_number: '02/900000001', commission_amount: 100.004 })], [item({ policy_norm: '900000001', amount_paid: 90, amount_reserve: 10 })]);
    expect(rows[0]).toMatchObject({ group: 'match', statementAmount: 100, paid: 90, reserve: 10 });
  });

  it('zeigt „gutgeschrieben, nicht erhalten“ mit der nächsten Auszahlung, setzt aber nichts', () => {
    const e = entry({ policy_number: '900000002' });
    const rows = run([e], [item({ policy_norm: '900000002', amount_paid: 100 })]);
    expect(rows[0].notReceived).toEqual({ creditedOn: '2026-05-10', paidOutOn: '2026-05-20' });
    expect(e.commission_received_date).toBeNull();
  });

  it('Korrektur und Neubuchung netto: +66 −66 +66 = 66 passt', () => {
    const rows = run([entry({ policy_number: '900000003', sub_category: 'KV', commission_amount: 66 })], [66, -66, 66].map((a) => item({ policy_norm: '900000003', amount_paid: a })));
    expect(rows[0].group).toBe('match');
    expect(rows[0].postings).toHaveLength(3);
  });

  it('kleine Differenz unter 10 Cent ist grau (Teilperiode)', () => {
    const rows = run([entry({ policy_number: '900000004', sub_category: 'KFZ', category: 'car', commission_amount: 4.97 })],
      [item({ policy_norm: '900000004', kind: 'courtage', period_from: '2026-09-01', amount_paid: 2.3 }), item({ policy_norm: '900000004', kind: 'courtage', period_from: '2026-09-01', amount_paid: 2.63 })]);
    expect(rows[0]).toMatchObject({ group: 'diff', minor: true, diff: -0.04 });
    expect(openPoints(rows)).toBe(0);
  });

  it('erkennt Brutto statt Netto bei Bestandspflege', () => {
    // Netto 50,00 × 7,5 % = 3,75; im Buch brutto 59,50 × 7,5 % = 4,46
    const rows = run([entry({ policy_number: '900000005', sub_category: 'PHV', category: 'property', commission_amount: 4.4625 })],
      [item({ policy_norm: '900000005', kind: 'bestandspflege', courtage_base: 50, courtage_rate: 7.5, amount_paid: 3.75 })]);
    expect(rows[0].group).toBe('diff');
    expect(rows[0].hints[0]).toMatch(/Brutto statt Netto/);
  });

  it('erkennt einen anderen Satz bei Bestandspflege', () => {
    const rows = run([entry({ policy_number: '900000006', sub_category: 'PHV', category: 'property', commission_amount: 7.5 })],
      [item({ policy_norm: '900000006', kind: 'bestandspflege', courtage_base: 100, courtage_rate: 6.5, amount_paid: 6.5 })]);
    expect(rows[0].hints[0]).toMatch(/Anderer Satz/);
  });

  it('weist bei Risikowegfall auf einen Nachfolger hin', () => {
    const rows = run([entry({ policy_number: '900000007', sub_category: 'KFZ', category: 'car', commission_amount: 9 })], [
      item({ policy_norm: '900000007', kind: 'courtage', period_from: '2026-07-01', amount_paid: 5 }),
      item({ policy_norm: '900000007', kind: 'courtage', period_from: '2026-08-24', return_reason: 'RISIKOWEGFALL', amount_paid: -2 }),
    ]);
    expect(rows[0].hints[0]).toMatch(/Risikowegfall ab 24\.08\.2026/);
  });

  it('meldet Laufzeitfehler', () => {
    const rows = run([entry({ policy_number: '900000008', duration: 28, commission_amount: 50 })], [item({ policy_norm: '900000008', duration_years: 42, amount_paid: 80 })]);
    expect(rows[0].hints).toContain('Laufzeit: Buch 28 Jahre, Abrechnung 42 Jahre');
  });

  it('Posten ohne Vertrag landen unter „nur in Abrechnung“, Bestand zählt als erledigt', () => {
    const rows = run([], [
      item({ policy_norm: '900000009', kind: 'courtage', period_from: '2026-02-01', amount_paid: 3, status: 'stock' }),
      item({ policy_norm: '900000010', kind: 'bestandspflege', amount_paid: -1 }),
    ]);
    expect(rows.map((r) => [r.group, r.handled])).toEqual([['statement_only', 'stock'], ['statement_only', null]]);
    expect(openPoints(rows)).toBe(1);
  });

  it('Courtage zählt nach Zeitraum: Rate für das Folgejahr fehlt im Jahr', () => {
    const rows = run([], [
      item({ policy_norm: '900000011', kind: 'courtage', period_from: '2026-10-01', amount_paid: 2 }),
      item({ policy_norm: '900000011', kind: 'courtage', period_from: '2027-01-01', amount_paid: 2 }),
    ]);
    expect(rows[0].statementAmount).toBe(2);
    expect(rows[0].postings).toHaveLength(2);
  });

  it('Verträge ohne Beleg: Antrag neutral, storniert, Courtage zum 31.12., überfällig', () => {
    const rows = run([
      entry({ id: 'a', status: 'submitted', policy_number: '' }),
      entry({ id: 'b', status: 'cancelled', policy_number: '900000012' }),
      entry({ id: 'c', sub_category: 'PHV', category: 'property', policy_number: '900000013' }),
      entry({ id: 'd', sub_category: 'KFZ', category: 'car', policy_number: '900000014', policing_date: '2026-03-01' }),
      entry({ id: 'e', policy_number: '900000015', policing_date: '2026-12-01' }),
      entry({ id: 'f', policy_number: '900000016', submission_date: '2025-06-01' }),
      entry({ id: 'g', user_id: 'jemand-anders', policy_number: '900000017' }),
    ], []);
    expect(rows.map((r) => [r.entry!.id, r.bookNote])).toEqual([['a', 'submitted'], ['b', 'cancelled'], ['c', 'year_end'], ['d', 'overdue'], ['e', 'waiting']]);
  });

  it('Hand-Verknüpfung (entry_id) geht vor der VSNR', () => {
    const rows = run([entry({ id: 'x', policy_number: '900000018', commission_amount: 5 })], [item({ policy_norm: '900000099', entry_id: 'x', amount_paid: 5 })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ group: 'match', key: 'e:x' });
  });

  it('schlägt einen Nachfolger vor: Risikowegfall alt, Neuzugang mit gleichem Kennzeichen neu', () => {
    const rows = run([entry({ id: 'alt', policy_number: '900000020', sub_category: 'KFZ', category: 'car', commission_amount: 9 })], [
      item({ policy_norm: '900000020', kind: 'courtage', period_from: '2026-08-24', period_to: '2026-10-22', return_reason: 'RISIKOWEGFALL', plate: 'XX-AB 12', payment_method: 'quarterly', amount_paid: -2 }),
      item({ policy_norm: '900000021', kind: 'courtage', period_from: '2026-08-24', period_to: '2026-10-22', trigger: 'NEUZUGANG', plate: 'XX AB12', payment_method: 'quarterly', amount_paid: 1.5 }),
      item({ policy_norm: '900000022', kind: 'courtage', period_from: '2026-08-24', period_to: '2026-10-22', trigger: 'NEUZUGANG', plate: 'YY-CD 34', payment_method: 'quarterly', amount_paid: 1 }),
    ]);
    const neu = rows.find((r) => r.policyNorm === '900000021')!;
    expect(neu.successorOf).toEqual({ entry: expect.objectContaining({ id: 'alt' }), lossDate: '2026-08-24' });
    expect(rows.find((r) => r.policyNorm === '900000022')!.successorOf).toBeNull();
  });

  it('meldet eine fehlende Folgerate 14 Tage nach Fälligkeit, auch bei Bestand', () => {
    const rate = (from: string, to: string) => item({ policy_norm: '900000030', kind: 'courtage', period_from: from, period_to: to, payment_method: 'monthly', amount_paid: 3, status: 'stock' });
    const at = (today: string) => reconcile({ year: 2026, userId: U, entries: [], items: [rate('2026-09-28', '2026-10-28'), rate('2026-10-28', '2026-11-28')], statements, isCourtage: courtage, today })[0];
    expect(at('2026-12-12').missingRate).toBeNull();
    expect(at('2026-12-13').missingRate).toEqual({ dueOn: '2026-11-28' });
    expect(openPoints([at('2026-12-13')])).toBe(1);
  });

  it('keine fehlende Rate nach Risikowegfall', () => {
    const rows = run([], [item({ policy_norm: '900000031', kind: 'courtage', period_from: '2026-02-01', period_to: '2026-03-01', payment_method: 'monthly', return_reason: 'RISIKOWEGFALL', amount_paid: -1 })]);
    expect(rows[0].missingRate).toBeNull();
  });

  it('nextPayout nimmt die erste Auszahlung am oder nach dem Datum', () => {
    expect(nextPayout(statements, '2026-05-10')).toBe('2026-05-20');
    expect(nextPayout(statements, '2026-05-21')).toBeNull();
  });
});
