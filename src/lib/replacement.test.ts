import { describe, expect, it } from 'vitest';
import { calcCommission, calcWithReplacement } from './products';

const base = { rate: 0, net: 0, gross: 0, factor: 12, duration: 30, installments: 12, contractSum: 0, lvFactor: 0 };

describe('Ersatzantrag', () => {
  it('ohne Vorvertrag wie bisher', () => {
    const o = { ...base, rate: 7.5, net: 20, gross: 23.8, lvFactor: 20 };
    const r = calcWithReplacement('courtage_rate', o, null);
    expect(r.commission).toBeCloseTo(calcCommission('courtage_rate', o).commission);
    expect(r.extraNetYearly).toBeNull();
  });

  it('Courtage: volle Courtage, Lebenswerte nur auf den Netto-Mehrbeitrag', () => {
    const o = { ...base, rate: 7.5, net: 20, gross: 23.8, lvFactor: 20 };
    const r = calcWithReplacement('courtage_rate', o, { net: 15, gross: 17.85, paymentMethod: 'monthly' });
    expect(r.commission).toBeCloseTo(20 * 0.075 * 12); // 18 €
    expect(r.valuation).toBeCloseTo(240);
    expect(r.extraNetYearly).toBeCloseTo(60);
    expect(r.lifeValues).toBeCloseTo(60 * 20); // 1.200
  });

  it('Abschlussprovision (Promille): Provision und Lebenswerte nur auf den Brutto-Mehrbeitrag', () => {
    const o = { ...base, rate: 8, net: 90, gross: 100, duration: 30, lvFactor: 1.142 };
    const r = calcWithReplacement('promille_sum', o, { net: 54, gross: 60, paymentMethod: 'monthly' });
    // Mehrbeitrag 40 € × 12 × 30 Jahre = 14.400 Beitragssumme
    expect(r.valuation).toBeCloseTo(14_400);
    expect(r.commission).toBeCloseTo(14_400 * 0.008);
    expect(r.lifeValues).toBeCloseTo(14_400 * 1.142);
    expect(r.extraGrossYearly).toBeCloseTo(480);
  });

  it('rechnet die Zahlweise des Vorvertrags über den Jahresbeitrag um', () => {
    const o = { ...base, rate: 7.5, net: 30, gross: 35.7, lvFactor: 20 };
    // alt 240 € netto jährlich = 20 € monatlich → Mehrbeitrag 10 € monatlich = 120 € im Jahr
    const r = calcWithReplacement('courtage_rate', o, { net: 240, gross: 285.6, paymentMethod: 'yearly' });
    expect(r.extraNetYearly).toBeCloseTo(120);
    expect(r.lifeValues).toBeCloseTo(2400);
  });

  it('kein Mehrbeitrag: 0 Lebenswerte und 0 Abschlussprovision, Courtage bleibt', () => {
    const ap = calcWithReplacement('promille_sum', { ...base, rate: 8, net: 50, gross: 55, lvFactor: 1.142 }, { net: 60, gross: 70, paymentMethod: 'monthly' });
    expect(ap.commission).toBe(0);
    expect(ap.lifeValues).toBe(0);
    const ct = calcWithReplacement('courtage_rate', { ...base, rate: 7.5, net: 10, gross: 11.9, lvFactor: 20 }, { net: 12, gross: 14.28, paymentMethod: 'monthly' });
    expect(ct.lifeValues).toBe(0);
    expect(ct.commission).toBeCloseTo(9);
  });

  it('Monatsbeiträge (Kranken): Provision nur auf den Mehrbeitrag', () => {
    const r = calcWithReplacement('monthly_multiple', { ...base, rate: 3, net: 300, gross: 320 }, { net: 200, gross: 220, paymentMethod: 'monthly' });
    expect(r.commission).toBeCloseTo(300);
  });

  it('Rechenarten ohne Beitrag ignorieren den Vorvertrag', () => {
    const r = calcWithReplacement('percent_sum', { ...base, rate: 1, contractSum: 10_000 }, { net: 5, gross: 5, paymentMethod: 'monthly' });
    expect(r.commission).toBe(100);
    expect(r.extraNetYearly).toBeNull();
  });
});
