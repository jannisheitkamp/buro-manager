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
