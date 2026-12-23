// Plausibilitätsprüfungen beim Erfassen. Nur Warnungen, nichts wird blockiert.

/** Monatsbeitrag, ab dem PHV, Hausrat, Unfall und Rechtsschutz verdächtig sind (vermutlich Jahresbeitrag) */
export const MONTHLY_MAX_SMALL = 30;
/** Monatsbeitrag, ab dem KFZ verdächtig ist */
export const MONTHLY_MAX_CAR = 150;
/** Erlaubte Abweichung der Laufzeit von „Ablaufjahr − Beginnjahr“ */
export const DURATION_TOLERANCE_YEARS = 2;
/** Versicherungsteuer in %, wenn beim Produkt nichts hinterlegt ist (nur Courtage-Produkte) */
export const DEFAULT_INSURANCE_TAX = 19;

const SMALL_GROUPS = new Set(['phv', 'hr', 'unf', 'rs']);

type ProductLike = { area?: string | null; gap_group?: string | null; calc_method?: string | null; insurance_tax_rate?: number | null } | null | undefined;

/** Versicherungsteuer des Produkts in %: hinterlegt, sonst 19 bei Courtage-Produkten, sonst 0 */
export const insuranceTaxRate = (p: ProductLike) =>
  p?.insurance_tax_rate != null ? Number(p.insurance_tax_rate) : p?.calc_method === 'courtage_rate' ? DEFAULT_INSURANCE_TAX : 0;

/** Netto = Brutto / (1 + Steuer), auf Cent gerundet */
export const netFromGross = (gross: number, taxPct: number) => Math.round((gross / (1 + taxPct / 100)) * 100) / 100;

const eur = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;

export function plausibilityWarnings(input: {
  product: ProductLike;
  paymentMethod: string;
  net: number;
  gross: number;
  duration: number;
  startDate?: string | null;
  endDate?: string | null;
}): string[] {
  const { product, paymentMethod, net, gross, duration, startDate, endDate } = input;
  const warnings: string[] = [];
  const premium = Math.max(net || 0, gross || 0);

  if (paymentMethod === 'monthly' && premium > 0) {
    const max = product?.area === 'car' ? MONTHLY_MAX_CAR : SMALL_GROUPS.has(String(product?.gap_group)) ? MONTHLY_MAX_SMALL : null;
    if (max !== null && premium > max) warnings.push(`${eur(premium)} monatlich ist ungewöhnlich hoch. Ist das vielleicht der Jahresbeitrag?`);
  }

  const tax = insuranceTaxRate(product);
  if (product?.calc_method === 'courtage_rate' && tax > 0 && net > 0 && gross > 0 && Math.abs(net - gross) < 0.005) {
    warnings.push(`Netto und Brutto sind gleich. Courtage wird vom Nettobeitrag ohne Versicherungsteuer gerechnet (${eur(netFromGross(gross, tax))}).`);
  }

  if (startDate && endDate && duration > 0) {
    const years = Number(endDate.slice(0, 4)) - Number(startDate.slice(0, 4));
    if (years > 0 && Math.abs(years - duration) > DURATION_TOLERANCE_YEARS) {
      warnings.push(`Laufzeit ${duration} ${duration === 1 ? 'Jahr' : 'Jahre'} passt nicht zu Beginn und Ablauf (${years} Jahre).`);
    }
  }
  return warnings;
}
