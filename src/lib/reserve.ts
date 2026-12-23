// Stornoreserve: Bei Leben/BU zahlt die Gesellschaft ca. 90 % aus (Unterkonto 70.01),
// ca. 10 % gehen in die Stornoreserve (91.01). Reihenfolge: echte Beträge aus der Abrechnung,
// sonst der Satz am Vertrag (liability_rate), sonst 10 % bei Leben (alte Verträge stehen auf 0).
import { normalizePolicy, sumCents } from './statementParser';

/** Geschätzter Anteil der Stornoreserve ohne Abrechnung, nur Bereich „life“ */
export const RESERVE_ESTIMATE_RATE = 0.1;
export const RESERVE_AREAS = new Set(['life']);

export type ReserveEntry = { id: string; category: string; policy_number: string | null; commission_amount: number | null; liability_rate?: number | null };

/** Satz der Stornoreserve in % für einen Vertrag ohne Abrechnung */
export const reserveRateOf = (e: Pick<ReserveEntry, 'category' | 'liability_rate'>) =>
  Number(e.liability_rate) > 0 ? Number(e.liability_rate) : RESERVE_AREAS.has(e.category) ? RESERVE_ESTIMATE_RATE * 100 : 0;
export type ReserveItem = { policy_norm: string; entry_id: string | null; amount_reserve: number };
export type ReserveSplit = { paid: number; reserve: number; /** mindestens ein Vertrag nur geschätzt */ estimated: boolean };

export type EntryReserve = { reserve: number; estimated: boolean };

/** Stornoreserve je Vertrag: echter Betrag aus der Abrechnung, sonst Satz am Vertrag bzw. 10 % bei Leben */
export function reserveByEntry(entries: ReserveEntry[], items: ReserveItem[]): Map<string, EntryReserve> {
  const byEntry = new Map<string, number[]>();
  const byPolicy = new Map<string, number[]>();
  for (const i of items) {
    if (i.entry_id) (byEntry.get(i.entry_id) || byEntry.set(i.entry_id, []).get(i.entry_id)!).push(Number(i.amount_reserve));
    else (byPolicy.get(i.policy_norm) || byPolicy.set(i.policy_norm, []).get(i.policy_norm)!).push(Number(i.amount_reserve));
  }
  const out = new Map<string, EntryReserve>();
  for (const e of entries) {
    const actual = byEntry.get(e.id) || byPolicy.get(normalizePolicy(e.policy_number));
    if (actual) out.set(e.id, { reserve: sumCents(actual), estimated: false });
    else if (reserveRateOf(e) > 0) out.set(e.id, { reserve: Math.round((Number(e.commission_amount) || 0) * reserveRateOf(e)) / 100, estimated: true });
  }
  return out;
}

/** Provision nach Abzug der Stornoreserve (für die Anzeige) */
export const netOfReserve = (e: ReserveEntry, r: EntryReserve | undefined) => sumCents([Number(e.commission_amount) || 0, -(r?.reserve ?? 0)]);

/** Teilt die Provision der Verträge in „ausgezahlt“ und „Stornoreserve“ */
export function reserveSplit(entries: ReserveEntry[], items: ReserveItem[]): ReserveSplit {
  const per = reserveByEntry(entries, items);
  const total = sumCents(entries.map((e) => Number(e.commission_amount) || 0));
  const reserve = sumCents([...per.values()].map((r) => r.reserve));
  return { paid: sumCents([total, -reserve]), reserve, estimated: [...per.values()].some((r) => r.estimated) };
}
