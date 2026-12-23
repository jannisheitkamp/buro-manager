import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Modal } from '@/components/Modal';
import { Button } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { fetchAll } from '@/lib/fetchAll';
import { methodOf, productByName } from '@/lib/products';
import { planRecalc, type RecalcEntry } from '@/lib/recalc';

const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const num = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 });

const COLS =
  'id, user_id, customer_name, customer_firstname, policy_number, sub_category, status, net_premium, gross_premium, start_date, payment_method, duration, commission_rate, valuation_sum, commission_amount, life_value_factor, amount_source, is_replacement, previous_net_premium, previous_gross_premium, previous_payment_method';

type Props = {
  userId: string;
  myRates: Record<string, number>;
  /** nur Verträge dieses Produkts (nach dem Ändern eines Satzes) */
  product?: string;
  /** nach Satzänderung: still schließen, wenn nichts betroffen ist */
  quietIfEmpty?: boolean;
  onClose: () => void;
  onApplied?: () => void;
};

/** Vorschau: eigene Verträge mit den aktuellen Sätzen neu berechnen. Gespeichert wird erst nach Klick. */
export const RecalcPreview = ({ userId, myRates, product, quietIfEmpty, onClose, onApplied }: Props) => {
  const [entries, setEntries] = useState<RecalcEntry[] | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchAll((a, b) => {
      let q = supabase.from('production_entries').select(COLS).eq('user_id', userId);
      if (product) q = q.eq('sub_category', product);
      return q.order('id').range(a, b);
    }).then(({ data }) => setEntries((data as unknown as RecalcEntry[]) || []));
  }, [userId, product]);

  const plan = useMemo(
    () => (entries ? planRecalc(entries, userId, (name) => myRates[name] ?? productByName(name)?.default_rate ?? null, product) : null),
    [entries, userId, myRates, product],
  );

  useEffect(() => {
    if (quietIfEmpty && plan && plan.changes.length === 0 && plan.protectedEntries.length === 0) onClose();
  }, [quietIfEmpty, plan, onClose]);

  const apply = async () => {
    if (!plan) return;
    setSaving(true);
    let failed = 0;
    for (const c of plan.changes) {
      // Nur eigene Verträge (RLS), nur Satz und Provision; Lebenswerte bleiben
      const { error } = await supabase
        .from('production_entries')
        .update({ commission_rate: c.newRate, commission_amount: c.newAmount })
        .eq('id', c.entry.id)
        .eq('user_id', userId)
        .neq('amount_source', 'statement');
      if (error) failed++;
    }
    setSaving(false);
    if (failed) toast.error(`${failed} Verträge konnten nicht gespeichert werden`);
    else toast.success(plan.changes.length === 1 ? '1 Vertrag neu berechnet' : `${plan.changes.length} Verträge neu berechnet`);
    onApplied?.();
    onClose();
  };

  if (quietIfEmpty && (!plan || (plan.changes.length === 0 && plan.protectedEntries.length === 0))) return null;

  const total = plan ? plan.changes.reduce((s, c) => s + c.newAmount - c.oldAmount, 0) : 0;
  const unit = (name: string | null) => methodOf(productByName(name)?.calc_method || 'courtage_rate').unit;

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={product ? `${product}: Verträge neu berechnen?` : 'Mit meinen aktuellen Sätzen neu berechnen'}
      description="Vorschau deiner eigenen Verträge. Gespeichert wird erst, wenn du bestätigst. Lebenswerte und Sätze anderer bleiben unverändert."
      size="2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{plan?.changes.length ? 'Nicht neu berechnen' : 'Schließen'}</Button>
          {!!plan?.changes.length && (
            <Button onClick={apply} loading={saving}>
              {plan.changes.length === 1 ? '1 Vertrag speichern' : `${plan.changes.length} Verträge speichern`}
            </Button>
          )}
        </>
      }
    >
      {!plan ? (
        <div className="flex justify-center py-8 text-gray-400"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : (
        <div className="space-y-4">
          {plan.changes.length === 0 ? (
            <p className="text-sm text-gray-600 dark:text-gray-300">Alle Verträge passen schon zu deinen aktuellen Sätzen.</p>
          ) : (
            <>
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-gray-400">
                    <tr>
                      <th className="pb-2 font-normal">Vertrag</th>
                      <th className="pb-2 font-normal">Satz</th>
                      <th className="pb-2 text-right font-normal">Provision</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.changes.map((c) => (
                      <tr key={c.entry.id} className="border-t border-gray-100 dark:border-gray-700/60">
                        <td className="py-2 pr-3">
                          <span className="text-gray-900 dark:text-white">{[c.entry.customer_name, c.entry.customer_firstname].filter(Boolean).join(', ')}</span>
                          <span className="block text-xs text-gray-500">{c.entry.sub_category}{c.entry.policy_number ? ` · ${c.entry.policy_number}` : ''}</span>
                        </td>
                        <td className="tabular py-2 pr-3 text-gray-600 dark:text-gray-300">
                          {c.oldRate === c.newRate ? `${num.format(c.newRate)} ${unit(c.entry.sub_category)}` : `${num.format(c.oldRate)} → ${num.format(c.newRate)} ${unit(c.entry.sub_category)}`}
                        </td>
                        <td className="tabular py-2 text-right">
                          <span className="text-gray-500">{eur.format(c.oldAmount)}</span> → <span className="font-medium text-gray-900 dark:text-white">{eur.format(c.newAmount)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="tabular text-sm text-gray-600 dark:text-gray-300">Unterschied gesamt: {total >= 0 ? '+' : ''}{eur.format(total)}</p>
            </>
          )}
          {plan.protectedEntries.length > 0 && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {plan.protectedEntries.length === 1 ? '1 Vertrag hat' : `${plan.protectedEntries.length} Verträge haben`} einen Betrag aus der Vermittlerabrechnung und {plan.protectedEntries.length === 1 ? 'bleibt' : 'bleiben'} unverändert.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
};
