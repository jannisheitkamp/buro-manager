import { describe, expect, it } from 'vitest';
import { calcCommission } from './products';
import { insuranceTaxRate, netFromGross, plausibilityWarnings } from './plausibility';

const phv = { area: 'property', gap_group: 'phv', calc_method: 'courtage_rate', insurance_tax_rate: null };
const kfz = { area: 'car', gap_group: null, calc_method: 'courtage_rate', insurance_tax_rate: null };
const bu = { area: 'life', gap_group: 'akv', calc_method: 'promille_sum', insurance_tax_rate: null };
const base = { paymentMethod: 'yearly', net: 0, gross: 0, duration: 1 };

describe('Netto aus Brutto', () => {
  it('PHV 58,37 brutto → 49,05 netto → 7,5 % = 3,68', () => {
    const net = netFromGross(58.37, insuranceTaxRate(phv));
    expect(net).toBe(49.05);
    expect(Math.round(net * 0.075 * 100) / 100).toBe(3.68);
  });

  it('Steuer: hinterlegt, sonst 19 % bei Courtage, sonst 0', () => {
    expect(insuranceTaxRate({ ...phv, insurance_tax_rate: 0 })).toBe(0);
    expect(insuranceTaxRate(phv)).toBe(19);
    expect(insuranceTaxRate(bu)).toBe(0);
  });

  it('warnt, wenn Netto = Brutto', () => {
    expect(plausibilityWarnings({ ...base, product: phv, net: 58.37, gross: 58.37 })[0]).toMatch(/Netto und Brutto sind gleich.*49,05/);
    expect(plausibilityWarnings({ ...base, product: bu, net: 50, gross: 50 })).toEqual([]);
  });
});

describe('Plausibilität', () => {
  it('PHV 66,79 monatlich → Warnung, 25 € nicht', () => {
    expect(plausibilityWarnings({ ...base, product: phv, paymentMethod: 'monthly', net: 66.79 })).toHaveLength(1);
    expect(plausibilityWarnings({ ...base, product: phv, paymentMethod: 'monthly', net: 25 })).toEqual([]);
    expect(plausibilityWarnings({ ...base, product: phv, paymentMethod: 'yearly', net: 66.79 })).toEqual([]);
  });

  it('KFZ erst über 150 € monatlich', () => {
    expect(plausibilityWarnings({ ...base, product: kfz, paymentMethod: 'monthly', gross: 120 })).toEqual([]);
    expect(plausibilityWarnings({ ...base, product: kfz, paymentMethod: 'monthly', gross: 180 })).toHaveLength(1);
  });

  it('BU Laufzeit 28 bei Beginn 2026 und Ablauf 2068 → Warnung, 42 nicht', () => {
    const w = (duration: number) => plausibilityWarnings({ ...base, product: bu, paymentMethod: 'monthly', duration, startDate: '2026-05-01', endDate: '2068-05-01' });
    expect(w(28)[0]).toMatch(/Laufzeit 28 Jahre .*42 Jahre/);
    expect(w(42)).toEqual([]);
    expect(w(40)).toEqual([]);
  });

  it('Regel Fondsrente bleibt: 50 € × 12 × 35 × 10 ‰ = 210', () => {
    expect(calcCommission('promille_sum', { rate: 10, net: 50, gross: 50, factor: 12, duration: 47, installments: 12, contractSum: 0, lvFactor: 0 }).commission).toBe(210);
  });
});
