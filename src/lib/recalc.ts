// Neuberechnung eigener Verträge mit den aktuellen Sätzen (Dry-Run). Gespeichert wird erst nach Bestätigung.
// Lebenswerte bleiben unverändert (hängen nicht am Satz), Beträge aus der Abrechnung werden nie überschrieben.
import { courtageInstallments } from './courtage';
import { calcWithReplacement, maxYearsFor, paymentsPerYear, productByName, recalcPromille, type PromilleEntry } from './products';

export type RecalcEntry = PromilleEntry & {
  id: string;
  user_id: string;
  customer_name: string | null;
  customer_firstname: string | null;
  policy_number: string | null;
  sub_category: string | null;
  status: string;
  net_premium: number | null;
  start_date: string | null;
  valuation_sum: number | null;
  commission_amount: number | null;
  amount_source?: string | null;
  previous_net_premium?: number | null;
};

export type RecalcChange = { entry: RecalcEntry; oldRate: number; newRate: number; oldAmount: number; newAmount: number };
export type RecalcPlan = { changes: RecalcChange[]; protectedEntries: RecalcEntry[] };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Provision eines gespeicherten Vertrags mit einem anderen Satz; null = nicht berechenbar */
export function commissionWithRate(e: RecalcEntry, rate: number): number | null {
  const product = productByName(e.sub_category);
  if (!product) return null;
  const method = product.calc_method;
  if (method === 'promille_sum') {
    const r = recalcPromille({ ...e, commission_rate: rate }, maxYearsFor(e.sub_category));
    return r ? round2(r.commission_amount) : null;
  }
  const r = calcWithReplacement(
    method,
    {
      rate, net: Number(e.net_premium || 0), gross: Number(e.gross_premium || 0), factor: paymentsPerYear(e.payment_method),
      duration: Number(e.duration || 0), installments: courtageInstallments(e.start_date, e.payment_method),
      contractSum: Number(e.valuation_sum || 0), lvFactor: 0, maxYears: maxYearsFor(e.sub_category),
    },
    e.is_replacement ? { net: Number(e.previous_net_premium || 0), gross: Number(e.previous_gross_premium || 0), paymentMethod: e.previous_payment_method || 'monthly' } : null,
  );
  return round2(r.commission);
}

/**
 * Welche eigenen Verträge sich mit den aktuellen Sätzen ändern würden.
 * Nur Verträge von userId, nicht storniert, optional nur ein Produkt.
 */
export function planRecalc(entries: RecalcEntry[], userId: string, rateFor: (product: string) => number | null, onlyProduct?: string): RecalcPlan {
  const changes: RecalcChange[] = [];
  const protectedEntries: RecalcEntry[] = [];
  for (const e of entries) {
    if (e.user_id !== userId || e.status === 'cancelled' || !e.sub_category) continue;
    if (onlyProduct && e.sub_category !== onlyProduct) continue;
    const newRate = rateFor(e.sub_category);
    if (newRate == null) continue;
    const newAmount = commissionWithRate(e, newRate);
    if (newAmount == null) continue;
    const oldAmount = round2(Number(e.commission_amount || 0));
    const oldRate = Number(e.commission_rate || 0);
    if (Math.abs(newAmount - oldAmount) < 0.005 && oldRate === newRate) continue;
    if (e.amount_source === 'statement') {
      protectedEntries.push(e);
      continue;
    }
    changes.push({ entry: e, oldRate, newRate, oldAmount, newAmount });
  }
  return { changes, protectedEntries };
}
