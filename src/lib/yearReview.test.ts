import { describe, expect, it } from 'vitest';
import { buildYearReview, changePct, longestWeekStreak, type ReviewEntry } from './yearReview';

const e = (p: Partial<ReviewEntry>): ReviewEntry => ({
  user_id: 'me',
  submission_date: '2026-03-02',
  status: 'policed',
  category: 'life',
  sub_category: 'Risikoleben',
  commission_amount: 100,
  life_values: 1000,
  ...p,
});

describe('longestWeekStreak', () => {
  it('zählt aufeinanderfolgende Kalenderwochen', () => {
    // KW: 2.3., 9.3. (Mo), 15.3. (So, gleiche Woche wie 9.3.), 16.3., dann Lücke, 6.4.
    expect(longestWeekStreak(['2026-03-02', '2026-03-09', '2026-03-15', '2026-03-16', '2026-04-06'])).toBe(3);
  });
  it('funktioniert über den Jahreswechsel und mit leerer Liste', () => {
    expect(longestWeekStreak(['2025-12-29', '2026-01-05'])).toBe(2);
    expect(longestWeekStreak([])).toBe(0);
  });
});

describe('buildYearReview', () => {
  const entries: ReviewEntry[] = [
    e({ submission_date: '2026-03-02', commission_amount: 100, life_values: 1000 }),
    e({ submission_date: '2026-03-04', commission_amount: 300, life_values: 2000, sub_category: 'BU', category: 'life' }),
    e({ submission_date: '2026-05-05', commission_amount: 50, life_values: 500, category: 'car', sub_category: 'Kfz' }),
    e({ submission_date: '2026-06-01', status: 'cancelled', commission_amount: 999, life_values: 9999 }),
    e({ submission_date: '2026-04-01', status: 'submitted', commission_amount: 20, life_values: 100, sub_category: 'Risikoleben' }),
    e({ submission_date: '2025-07-01', commission_amount: 200 }),
    e({ user_id: 'other', submission_date: '2026-02-01', commission_amount: 1000, life_values: 4000 }),
  ];
  const r = buildYearReview(entries, [], 'me', 2026, 7200);

  it('summiert ohne Stornos', () => {
    expect(r.contracts).toBe(4);
    expect(r.policed).toBe(3);
    expect(r.cancelled).toBe(1);
    expect(r.stornoRate).toBe(20);
    expect(r.commission).toBe(470);
    expect(r.lifeValues).toBe(3600);
    expect(r.goalPct).toBe(50);
  });

  it('findet Highlights', () => {
    expect(r.bestMonth).toEqual({ month: 2, lifeValues: 3000, contracts: 2 });
    expect(r.topCategory?.id).toBe('life');
    expect(r.topProduct).toEqual({ name: 'Risikoleben', count: 2 });
    expect(r.biggest).toEqual({ product: 'BU', commission: 300, month: 2 });
  });

  it('vergleicht mit Vorjahr und Team', () => {
    expect(r.previous).toEqual({ contracts: 1, commission: 200 });
    expect(changePct(r.commission, r.previous?.commission)).toBe(135);
    expect(r.team.members).toBe(2);
    expect(r.team.rank).toBe(2);
    expect(r.team.commission).toBe(1470);
    expect(r.team.lifeValues).toBe(7600);
  });

  it('nutzt die Monatsliste für Lebenswerte', () => {
    const withSnap = buildYearReview(entries, [{ user_id: 'me', month: '2026-03-01', ytd_lv: 5000 }], 'me', 2026);
    expect(withSnap.lifeValues).toBe(5600);
    expect(withSnap.goalPct).toBeNull();
  });

  it('kommt mit einem leeren Jahr klar', () => {
    const empty = buildYearReview([], [], 'me', 2026);
    expect(empty.contracts).toBe(0);
    expect(empty.bestMonth).toBeNull();
    expect(empty.biggest).toBeNull();
    expect(empty.team.rank).toBeNull();
  });
});
