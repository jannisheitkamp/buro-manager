// Bewertungszeitraum aus den Provisionssätzen geht vor dem Standard (35 / Biometrie 45)
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: async () => ({
          data: [
            { id: '1', name: 'BU', area: 'life', calc_method: 'promille_sum', lv_factor: 1.142, default_rate: 8, gap_group: null, aliases: null, max_years: 40, active: true, created_by: null },
            { id: '2', name: 'Fondsrente', area: 'life', calc_method: 'promille_sum', lv_factor: 1.142, default_rate: 8, gap_group: null, aliases: null, max_years: null, active: true, created_by: null },
          ],
        }),
      }),
    }),
  },
}));

import { loadProducts, maxYearsFor } from './products';

describe('maxYearsFor', () => {
  it('nimmt den eingestellten Zeitraum, sonst den Standard', async () => {
    await loadProducts();
    expect(maxYearsFor('BU')).toBe(40);
    expect(maxYearsFor('Fondsrente')).toBe(35);
    expect(maxYearsFor('Risikolebensversicherung')).toBe(45);
  });
});

import { recalcPromille } from './products';

describe('recalcPromille', () => {
  const entry = { payment_method: 'monthly', gross_premium: 40.49, duration: 49, commission_rate: 12, life_value_factor: 1.142 };
  it('rechnet mit dem neuen Zeitraum, Satz und Faktor bleiben', () => {
    const r = recalcPromille(entry, 45)!;
    expect(r.valuation_sum).toBeCloseTo(21864.6);
    expect(r.commission_amount).toBeCloseTo(262.3752);
    const r40 = recalcPromille(entry, 40)!;
    expect(r40.valuation_sum).toBeCloseTo(40.49 * 12 * 40);
    expect(r40.life_values).toBeCloseTo(40.49 * 12 * 40 * 1.142);
  });
  it('Ersatzantrag: nur der Mehrbeitrag zählt', () => {
    const r = recalcPromille({ ...entry, gross_premium: 100, duration: 30, is_replacement: true, previous_gross_premium: 600, previous_payment_method: 'yearly' }, 35)!;
    // 600 €/Jahr = 50 €/Monat vorher → 50 € Mehrbeitrag × 12 × 30
    expect(r.valuation_sum).toBeCloseTo(18000);
  });
  it('ohne Laufzeit nicht berechenbar', () => {
    expect(recalcPromille({ ...entry, duration: null }, 45)).toBeNull();
  });
});
