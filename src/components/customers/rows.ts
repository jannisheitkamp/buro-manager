// Eine Zeile der Kundenakte aus Kunde, Verträgen und Rückrufen; genutzt von Kundenseite und Gesprächsvorbereitung
import { customerGaps, type GapRule } from '@/lib/gaps';
import { productByName } from '@/lib/products';
import { fullName, hasLifestyle, nextBirthday, product, type Customer, type CustomerRow, type Entry, type Existing, type OpenCallback } from './shared';

export function buildCustomerRow(c: Customer, all: Entry[], prior: Existing[], callbacks: OpenCallback[], rules: GapRule[], mine: boolean): CustomerRow {
  const active = all.filter((e) => e.status !== 'cancelled');
  // Betreuer: wer die meisten aktiven Verträge hält, sonst wer den Kunden angelegt hat
  const counts = new Map<string, number>();
  active.forEach((e) => {
    const who = e.managed_by || e.user_id;
    counts.set(who, (counts.get(who) || 0) + 1);
  });
  const owner = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || c.created_by || prior[0]?.created_by || null;
  // Lücken nach Lebenslage: Gruppen, die ein aktiver Vertrag abdeckt (productByName liest den geladenen Katalog)
  const covered = new Set([...active.map(product), ...prior.map((x) => x.sub_category)].map((n) => productByName(n)?.gap_group).filter((g): g is string => !!g));
  return {
    customer: c,
    name: fullName(c),
    entries: all,
    active,
    existing: prior,
    mine,
    owner,
    cancelled: all.length - active.length,
    gaps: active.length || prior.length || hasLifestyle(c) ? customerGaps(rules, c, covered) : [],
    lv: active.reduce((a, e) => a + Number(e.life_values || 0), 0),
    commission: active.reduce((a, e) => a + Number(e.commission_amount || 0), 0),
    birthday: c.birth_date ? nextBirthday(c.birth_date) : null,
    callbacks: callbacks.filter((cb) => cb.customer_id === c.id),
  };
}

/** Bestandsvertrag in Vertragsform, damit die Fristberechnung ihn mitnimmt */
export const existingAsEntry = (x: Existing, c: Customer) => ({
  id: x.id,
  user_id: x.created_by,
  managed_by: null,
  customer_id: x.customer_id,
  status: 'policed' as const,
  category: x.category,
  sub_category: x.sub_category,
  start_date: x.start_date,
  end_date: x.end_date,
  main_due: x.main_due,
  submission_date: x.start_date || '',
  customer_name: c.last_name,
  customer_firstname: c.first_name,
  policy_number: x.policy_number,
  commission_amount: null,
  life_values: null,
  cancelled_at: null,
  cancel_reason: null,
  existing: x,
});

export const ENTRY_COLUMNS =
  'id, user_id, managed_by, customer_id, status, category, sub_category, start_date, submission_date, customer_name, customer_firstname, policy_number, commission_amount, life_values, cancelled_at, cancel_reason';
