import type { ApplicationData } from '@/utils/applicationParser';
import { matchAgency } from '@/utils/applicationParser';
import type { parseContractFromText } from '@/utils/pdfParser';

type Generic = ReturnType<typeof parseContractFromText>;
type Person = { id: string; agency_number?: string | null; full_name?: string | null; is_approved?: boolean | null };

/** Alle Formularfelder, die ein PDF füllen kann, mit den Werten eines leeren Formulars */
export type PdfFormValues = {
  customerName: string;
  customerFirstname: string;
  policyNumber: string;
  category: string;
  subCategory: string;
  startDate: string;
  endDate: string;
  submissionDate: string;
  netPremium: number | '';
  grossPremium: number | '';
  paymentMethod: string;
  duration: number;
  closedBy: string;
  managedBy: string;
};

/**
 * Formularwerte aus einem PDF. Felder, die das PDF nicht enthält, bekommen den Wert eines leeren
 * Formulars, damit beim zweiten PDF nichts vom ersten stehen bleibt. Antragswerte gehen vor.
 */
export function pdfFormFill(g: Generic, app: ApplicationData, people: Person[], selfId: string, today: string) {
  const unknown: string[] = [];
  const others: string[] = [];
  // Abschluss/Betreuung getrennt über die Vermittlernummer (nie die Inkassostelle), sonst ich selbst
  const person = (n: string | undefined, label: string) => {
    if (!n) return selfId;
    const id = matchAgency(n, people, selfId);
    if (!id) {
      unknown.push(`${label} ${n}`);
      return selfId;
    }
    if (id !== selfId) others.push(`${label}: ${people.find((p) => p.id === id)?.full_name ?? ''}`);
    return id;
  };
  const values: PdfFormValues = {
    customerName: g.customer_name ?? '',
    customerFirstname: g.customer_firstname ?? '',
    policyNumber: g.policy_number ?? '',
    category: g.category ?? 'life',
    subCategory: g.sub_category ?? (g.category ? '' : 'Leben'),
    startDate: app.start_date ?? g.start_date ?? '',
    endDate: app.end_date ?? '',
    submissionDate: app.submission_date ?? today,
    netPremium: app.net_premium ?? g.net_premium ?? '',
    grossPremium: app.gross_premium ?? '',
    paymentMethod: app.payment_method ?? g.payment_method ?? 'monthly',
    duration: app.duration ?? 1,
    closedBy: person(app.closer_number, 'Abschlussstelle'),
    managedBy: person(app.advisor_number, 'Betreuungsstelle'),
  };
  return { values, unknown, others };
}

export type DupEntry = {
  id: string;
  user_id: string;
  policy_number?: string | null;
  customer_name?: string | null;
  customer_firstname?: string | null;
  sub_category?: string | null;
  start_date?: string | null;
};
export type DupCandidate = Omit<DupEntry, 'id' | 'user_id'>;

const policyKey = (s: string | null | undefined) => String(s || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
const textKey = (s: string | null | undefined) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Eigene Verträge, die schon so erfasst sind: gleiche Scheinnummer, oder gleicher Kunde,
 * gleiches Produkt und gleicher Beginn. Nur zur Warnung, nicht zum Blockieren.
 */
export function findDuplicates(entries: DupEntry[], c: DupCandidate, userId: string, editingId?: string | null) {
  const pol = policyKey(c.policy_number);
  const cust = textKey(c.customer_name);
  const hits: { id: string; reason: 'policy' | 'customer' }[] = [];
  for (const e of entries) {
    if (e.user_id !== userId || e.id === editingId) continue;
    if (pol && policyKey(e.policy_number) === pol) hits.push({ id: e.id, reason: 'policy' });
    else if (
      cust && c.sub_category && c.start_date &&
      textKey(e.customer_name) === cust &&
      textKey(e.customer_firstname) === textKey(c.customer_firstname) &&
      e.sub_category === c.sub_category &&
      e.start_date === c.start_date
    ) hits.push({ id: e.id, reason: 'customer' });
  }
  return hits;
}
