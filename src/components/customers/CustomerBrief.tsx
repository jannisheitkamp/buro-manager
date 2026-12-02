import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { differenceInYears, format } from 'date-fns';
import { de } from 'date-fns/locale';
import { BellRing, Cake, FileDown, FolderOpen, Mail, MessageSquare, Phone, ShieldAlert } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { Button, Spinner } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useProducts } from '@/lib/products';
import { upcomingDeadlines } from '@/lib/followups';
import type { GapRule } from '@/lib/gaps';
import { loadHistory, mergeHistory, type HistoryItem } from './history';
import { exportCustomerPdf } from './customerPdf';
import { buildCustomerRow, ENTRY_COLUMNS, existingAsEntry } from './rows';
import { day, lifestyleText, product, type Customer, type Entry, type Existing, type OpenCallback } from './shared';

type Data = { customer: Customer; entries: Entry[]; existing: Existing[]; callbacks: OpenCallback[]; rules: GapRule[]; history: HistoryItem[]; names: Map<string, string> };

/** Gesprächsvorbereitung: alles Wichtige zu einem Kunden auf einen Blick, mit PDF */
export function CustomerBrief({ customerId, onClose, when }: { customerId: string | null; onClose: () => void; /** Termin, für den vorbereitet wird */ when?: string | null }) {
  return (
    <Modal isOpen={!!customerId} onClose={onClose} title="Gesprächsvorbereitung" description={when || undefined} size="2xl">
      {customerId && <Brief key={customerId} id={customerId} onClose={onClose} />}
    </Modal>
  );
}

function Brief({ id, onClose }: { id: string; onClose: () => void }) {
  const { products } = useProducts();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [c, e, x, cb, gr, pp, h] = await Promise.all([
        supabase.from('customers').select('*').eq('id', id).maybeSingle(),
        supabase.from('production_entries').select(ENTRY_COLUMNS).eq('customer_id', id),
        supabase.from('customer_contracts').select('*').eq('customer_id', id),
        supabase.from('callbacks').select('id, customer_id, topic, priority, status, created_at').eq('customer_id', id).neq('status', 'done'),
        supabase.from('gap_rules').select('*').order('sort'),
        supabase.from('profiles').select('id, full_name'),
        loadHistory(id),
      ]);
      if (!alive) return;
      if (!c.data) return setFailed(true);
      setData({
        customer: c.data as Customer,
        entries: (e.data as Entry[]) || [],
        existing: (x.data as Existing[]) || [],
        callbacks: (cb.data as OpenCallback[]) || [],
        rules: (gr.data as GapRule[]) || [],
        history: mergeHistory(h.notes, h.callbacks),
        names: new Map(((pp.data as { id: string; full_name: string }[]) || []).map((p) => [p.id, p.full_name])),
      });
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  // products: Lücken brauchen den geladenen Produktkatalog
  const row = useMemo(() => (data ? buildCustomerRow(data.customer, data.entries, data.existing, data.callbacks, data.rules, true) : null), [data, products]); // eslint-disable-line react-hooks/exhaustive-deps
  const deadlines = useMemo(
    () => (row ? upcomingDeadlines([...row.active, ...row.existing.map((x) => existingAsEntry(x, row.customer))]) : []),
    [row],
  );

  if (failed) return <p className="py-6 text-sm text-gray-500">Der Kunde wurde nicht gefunden oder du hast keinen Zugriff.</p>;
  if (!row || !data) return <div className="flex justify-center py-12"><Spinner /></div>;

  const c = row.customer;
  const age = c.birth_date ? differenceInYears(new Date(), day(c.birth_date)) : null;
  const life = lifestyleText(c);
  const pdf = async () => {
    setPdfBusy(true);
    try {
      await exportCustomerPdf(row, data.names);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="font-display text-xl font-semibold text-gray-900 dark:text-white">{[c.first_name, c.last_name].filter(Boolean).join(' ')}</p>
          <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-sm text-gray-600 dark:text-gray-300">
            {age !== null && <span>{age} Jahre</span>}
            {c.phone && <a href={`tel:${c.phone.replace(/\s/g, '')}`} className="inline-flex items-center gap-1 hover:underline"><Phone className="h-3.5 w-3.5" />{c.phone}</a>}
            {c.email && <a href={`mailto:${c.email}`} className="inline-flex min-w-0 items-center gap-1 truncate hover:underline"><Mail className="h-3.5 w-3.5" />{c.email}</a>}
          </p>
          {life && <p className="mt-1 text-xs text-gray-500">{life}</p>}
        </div>
        {row.birthday && row.birthday.days <= 30 && (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
            <Cake className="h-3.5 w-3.5" /> {row.birthday.days === 0 ? 'Heute Geburtstag' : `Geburtstag in ${row.birthday.days} Tagen`}
          </span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Section title="Verträge" count={row.active.length + row.existing.length}>
          {row.active.length + row.existing.length === 0 ? <Empty>Noch kein Vertrag</Empty> : (
            <ul className="space-y-1 text-sm">
              {row.active.map((e) => <li key={e.id} className="flex justify-between gap-2"><span>{product(e)}</span><span className="text-xs text-gray-500">{e.status === 'policed' ? 'policiert' : 'eingereicht'}{e.start_date ? ` · seit ${format(day(e.start_date), 'MM/yyyy')}` : ''}</span></li>)}
              {row.existing.map((x) => <li key={x.id} className="flex justify-between gap-2"><span>{x.sub_category}</span><span className="text-xs text-gray-500">Bestand{x.insurer ? ` · ${x.insurer}` : ''}</span></li>)}
            </ul>
          )}
        </Section>

        <Section title="Lücken" icon={ShieldAlert} count={row.gaps.length}>
          {row.gaps.length === 0 ? <Empty>Keine offenen Lücken</Empty> : (
            <div className="flex flex-wrap gap-1.5">
              {row.gaps.map((g) => <span key={g} className="rounded-md border border-dashed border-amber-400 px-1.5 py-0.5 text-xs font-medium text-amber-700 dark:border-amber-600 dark:text-amber-300">{g}</span>)}
            </div>
          )}
        </Section>

        <Section title="Fristen (60 Tage)" icon={BellRing} count={deadlines.length}>
          {deadlines.length === 0 ? <Empty>Keine Frist in den nächsten 60 Tagen</Empty> : (
            <ul className="space-y-1 text-sm">
              {deadlines.map((d) => <li key={d.key} className="flex justify-between gap-2"><span>{d.entry.sub_category || d.entry.category}</span><span className="text-xs text-gray-500">Frist {format(d.deadline, 'dd.MM.yyyy')}</span></li>)}
            </ul>
          )}
        </Section>

        <Section title="Letzte Gespräche" icon={MessageSquare} count={data.history.length}>
          {data.history.length === 0 ? <Empty>Noch keine Notizen</Empty> : (
            <ul className="space-y-1.5 text-sm">
              {data.history.slice(0, 3).map((h) => (
                <li key={`${h.kind}-${h.id}`}>
                  <span className="text-xs text-gray-500">{format(new Date(h.at), 'dd.MM.yyyy', { locale: de })}{h.kind === 'callback' ? (h.done ? ' · Rückruf erledigt' : ' · Rückruf offen') : ''}</span>
                  <p className="line-clamp-2 text-gray-700 dark:text-gray-200">{h.text}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Link to={`/customers?c=${c.id}`} onClick={onClose} className="btn-secondary btn-sm"><FolderOpen className="h-3.5 w-3.5" /> Kundenakte</Link>
        <Button size="sm" icon={FileDown} loading={pdfBusy} onClick={pdf}>Als PDF</Button>
      </div>
    </div>
  );
}

function Section({ title, icon: Icon, count, children }: { title: string; icon?: React.ComponentType<{ className?: string }>; count: number; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-gray-100 p-3 dark:border-gray-700">
      <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
        {Icon && <Icon className="h-3.5 w-3.5" />} {title} <span className="tabular font-normal text-gray-400">{count}</span>
      </h3>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-gray-400">{children}</p>;
