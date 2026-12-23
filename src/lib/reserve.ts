// Stornoreserve: Bei Leben/BU zahlt die Gesellschaft ca. 90 % aus (Unterkonto 70.01),
// ca. 10 % gehen in die Stornoreserve (91.01). Mit importierter Abrechnung zählen die echten Beträge.
import { normalizePolicy, sumCents } from './statementParser';

/** Geschätzter Anteil der Stornoreserve ohne Abrechnung, nur Bereich „life“ */
export const RESERVE_ESTIMATE_RATE = 0.1;
export const RESERVE_AREAS = new Set(['life']);

export type ReserveEntry = { id: string; category: string; policy_number: string | null; commission_amount: number | null };
export type ReserveItem = { policy_norm: string; entry_id: string | null; amount_reserve: number };
export type ReserveSplit = { paid: number; reserve: number; /** mindestens ein Vertrag nur geschätzt */ estimated: boolean };

/** Teilt die Provision der Verträge in „ausgezahlt“ und „Stornoreserve“ */
export function reserveSplit(entries: ReserveEntry[], items: ReserveItem[]): ReserveSplit {
  const byEntry = new Map<string, number[]>();
  const byPolicy = new Map<string, number[]>();
  for (const i of items) {
    if (i.entry_id) (byEntry.get(i.entry_id) || byEntry.set(i.entry_id, []).get(i.entry_id)!).push(Number(i.amount_reserve));
    else (byPolicy.get(i.policy_norm) || byPolicy.set(i.policy_norm, []).get(i.policy_norm)!).push(Number(i.amount_reserve));
  }
  let estimated = false;
  const reserves: number[] = [];
  const total = sumCents(entries.map((e) => Number(e.commission_amount) || 0));
  for (const e of entries) {
    const actual = byEntry.get(e.id) || byPolicy.get(normalizePolicy(e.policy_number));
    if (actual) reserves.push(sumCents(actual));
    else if (RESERVE_AREAS.has(e.category)) {
      reserves.push(Math.round((Number(e.commission_amount) || 0) * RESERVE_ESTIMATE_RATE * 100) / 100);
      estimated = true;
    }
  }
  const reserve = sumCents(reserves);
  return { paid: sumCents([total, -reserve]), reserve, estimated };
}
