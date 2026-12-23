import { describe, expect, it } from 'vitest';
import { commissionWithRate, planRecalc, type RecalcEntry } from './recalc';

const fonds = (o: Partial<RecalcEntry> = {}): RecalcEntry => ({
  id: 'a', user_id: 'me', customer_name: 'Muster', customer_firstname: null, policy_number: '900000001', sub_category: 'Leben', status: 'policed',
  net_premium: 50, gross_premium: 50, start_date: '2026-05-01', payment_method: 'monthly', duration: 47, commission_rate: 8,
  valuation_sum: 21000, commission_amount: 168, life_value_factor: 1.142, amount_source: 'calculated', ...o,
});

describe('Neuberechnung', () => {
  it('Fondsrente 50 €/Monat, 47 Jahre: 8 ‰ = 168, 10 ‰ = 210', () => {
    expect(commissionWithRate(fonds(), 8)).toBe(168);
    expect(commissionWithRate(fonds({ sub_category: 'Fondsgebundene Lebensversicherung' }), 10)).toBe(210);
  });

  it('plant nur eigene, nicht stornierte Verträge und schützt Abrechnungsbeträge', () => {
    const plan = planRecalc([
      fonds(),
      fonds({ id: 'b', user_id: 'jemand-anders' }),
      fonds({ id: 'c', status: 'cancelled' }),
      fonds({ id: 'd', amount_source: 'statement' }),
      fonds({ id: 'e', commission_rate: 10, commission_amount: 210 }),
    ], 'me', () => 10);
    expect(plan.changes.map((c) => [c.entry.id, c.oldAmount, c.newAmount])).toEqual([['a', 168, 210]]);
    expect(plan.protectedEntries.map((e) => e.id)).toEqual(['d']);
  });

  it('Courtage: Satz × Netto × Raten ab Beginn', () => {
    const phv = fonds({ sub_category: 'PHV', net_premium: 49.05, payment_method: 'yearly', start_date: '2026-05-06', commission_rate: 7.5, commission_amount: 4.38 });
    expect(commissionWithRate(phv, 7.5)).toBe(3.68);
  });

  it('nur ein Produkt, wenn angegeben', () => {
    const plan = planRecalc([fonds(), fonds({ id: 'x', sub_category: 'BU', duration: 30, commission_rate: 12, commission_amount: 1 })], 'me', () => 10, 'Leben');
    expect(plan.changes.map((c) => c.entry.id)).toEqual(['a']);
  });
});
