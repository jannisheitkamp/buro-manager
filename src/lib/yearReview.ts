import { correctedMonthlyLv, sumUntil, type LvSnapshot } from '@/lib/lifeValues';
import { countsAsActive } from '@/lib/storno';

/*
 * Jahresrückblick („Dein Jahr“) aus dem Antragsbuch.
 * Reine Berechnung ohne Datenbankzugriff, damit sie testbar bleibt.
 */

export type ReviewEntry = {
  user_id: string;
  submission_date: string | null;
  status?: string | null;
  category?: string | null;
  sub_category?: string | null;
  commission_amount?: number | string | null;
  life_values?: number | string | null;
};

export type YearReview = {
  year: number;
  contracts: number;
  policed: number;
  cancelled: number;
  stornoRate: number;
  commission: number;
  lifeValues: number;
  goal: number;
  goalPct: number | null;
  bestMonth: { month: number; lifeValues: number; contracts: number } | null;
  monthlyLv: number[];
  topCategory: { id: string; count: number; commission: number } | null;
  topProduct: { name: string; count: number } | null;
  biggest: { product: string; commission: number; month: number } | null;
  favoriteWeekday: { day: number; count: number } | null;
  longestWeekStreak: number;
  previous: { contracts: number; commission: number } | null;
  team: { members: number; contracts: number; commission: number; lifeValues: number; rank: number | null };
};

const num = (v: unknown) => Number(v || 0) || 0;
const yearOf = (d: string | null | undefined) => Number(String(d || '').slice(0, 4));
const parseDay = (d: string) => {
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, day);
};

/** Längste Folge von Kalenderwochen (Mo–So) mit mindestens einem Antrag. */
export function longestWeekStreak(dates: string[]): number {
  const DAY = 86_400_000;
  const weeks = new Set<number>();
  for (const d of dates) {
    const date = parseDay(d);
    const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7));
    // Mittag gegen Sommerzeit-Sprünge
    weeks.add(Math.round((monday.getTime() + DAY / 2) / (7 * DAY)));
  }
  const sorted = [...weeks].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < sorted.length; i++) {
    run = i > 0 && sorted[i] === sorted[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

function topBy<T>(items: T[], key: (t: T) => string | null | undefined) {
  const counts = new Map<string, number>();
  for (const it of items) {
    const k = key(it)?.trim();
    if (k) counts.set(k, (counts.get(k) || 0) + 1);
  }
  let best: [string, number] | null = null;
  for (const e of counts) if (!best || e[1] > best[1]) best = e;
  return best;
}

export function buildYearReview(
  entries: ReviewEntry[],
  snapshots: LvSnapshot[],
  userId: string,
  year: number,
  goal = 0,
): YearReview {
  const inYear = entries.filter((e) => yearOf(e.submission_date) === year);
  const mine = inYear.filter((e) => e.user_id === userId);
  const active = mine.filter((e) => countsAsActive(e));
  const cancelled = mine.length - active.length;

  const monthlyLv = correctedMonthlyLv(entries, snapshots, userId, year);
  const lifeValues = sumUntil(monthlyLv);
  const commission = active.reduce((a, e) => a + num(e.commission_amount), 0);

  const monthCounts = Array(12).fill(0) as number[];
  active.forEach((e) => monthCounts[Number(String(e.submission_date).slice(5, 7)) - 1]++);
  let bestMonth: YearReview['bestMonth'] = null;
  monthlyLv.forEach((lv, i) => {
    if (lv > 0 && (!bestMonth || lv > bestMonth.lifeValues)) bestMonth = { month: i, lifeValues: lv, contracts: monthCounts[i] };
  });

  const cat = topBy(active, (e) => e.category);
  const prod = topBy(active, (e) => e.sub_category);

  const big = active.reduce<ReviewEntry | null>((b, e) => (!b || num(e.commission_amount) > num(b.commission_amount) ? e : b), null);

  const weekdays = Array(7).fill(0) as number[];
  active.forEach((e) => weekdays[parseDay(String(e.submission_date)).getDay()]++);
  const wdMax = Math.max(...weekdays);

  const prevMine = entries.filter((e) => e.user_id === userId && yearOf(e.submission_date) === year - 1 && countsAsActive(e));

  // Team: alle sichtbaren Verträge des Jahres, Rang nach Provision wie in der Rangliste
  const teamActive = inYear.filter((e) => countsAsActive(e));
  const byUser = new Map<string, number>();
  teamActive.forEach((e) => byUser.set(e.user_id, (byUser.get(e.user_id) || 0) + num(e.commission_amount)));
  const ranking = [...byUser.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const rankIdx = ranking.indexOf(userId);
  const teamLv = [...byUser.keys()].reduce((a, id) => a + sumUntil(correctedMonthlyLv(entries, snapshots, id, year)), 0);

  return {
    year,
    contracts: active.length,
    policed: active.filter((e) => e.status === 'policed').length,
    cancelled,
    stornoRate: mine.length ? (cancelled / mine.length) * 100 : 0,
    commission,
    lifeValues,
    goal,
    goalPct: goal > 0 ? Math.round((lifeValues / goal) * 100) : null,
    bestMonth,
    monthlyLv,
    topCategory: cat ? { id: cat[0], count: cat[1], commission: active.filter((e) => e.category === cat[0]).reduce((a, e) => a + num(e.commission_amount), 0) } : null,
    topProduct: prod ? { name: prod[0], count: prod[1] } : null,
    biggest: big && num(big.commission_amount) > 0
      ? { product: big.sub_category || 'Vertrag', commission: num(big.commission_amount), month: Number(String(big.submission_date).slice(5, 7)) - 1 }
      : null,
    favoriteWeekday: wdMax > 0 ? { day: weekdays.indexOf(wdMax), count: wdMax } : null,
    longestWeekStreak: longestWeekStreak(active.map((e) => String(e.submission_date))),
    previous: prevMine.length ? { contracts: prevMine.length, commission: prevMine.reduce((a, e) => a + num(e.commission_amount), 0) } : null,
    team: {
      members: byUser.size,
      contracts: teamActive.length,
      commission: teamActive.reduce((a, e) => a + num(e.commission_amount), 0),
      lifeValues: teamLv,
      rank: rankIdx >= 0 ? rankIdx + 1 : null,
    },
  };
}

/** Veränderung in Prozent gegenüber dem Vorjahr, gerundet; null wenn kein Vorjahr. */
export const changePct = (now: number, before: number | undefined) =>
  before && before > 0 ? Math.round(((now - before) / before) * 100) : null;
