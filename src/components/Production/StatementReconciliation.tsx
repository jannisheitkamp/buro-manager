import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, CircleDashed, FilePlus2, Inbox, Loader2, UploadCloud } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Modal } from '@/components/Modal';
import { Button, EmptyState, Field } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { isCourtage } from '@/lib/courtage';
import { ledgerTotals } from '@/lib/statementParser';
import { MISSING_RATE_GRACE_DAYS, openPoints, reconcile, type RecEntry, type RecItem, type RecPosting, type RecRow, type RecStatement } from '@/lib/reconcile';
import { cn } from '@/utils/cn';
import { NUMBER_CHANGE_REASON } from '@/lib/storno';

const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const num = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const day = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '–');
const PAYMENT_LABEL: Record<string, string> = { monthly: 'monatlich', quarterly: 'vierteljährlich', half_yearly: 'halbjährlich', yearly: 'jährlich', one_time: 'einmalig' };
const PERIODS: Record<string, number> = { monthly: 12, quarterly: 4, half_yearly: 2, yearly: 1, one_time: 1 };

export type EntryPrefill = {
  customerName: string;
  policyNumber: string;
  category: string;
  subCategory: string;
  startDate: string;
  paymentMethod: string;
  netPremium: number | '';
  duration: number | null;
  /** Nachfolger: Daten des alten Vertrags für den Ersatzantrag */
  previous?: { policyNumber: string; net: number | ''; gross: number | ''; paymentMethod: string };
};

type Props = {
  year: number;
  userId: string;
  entries: RecEntry[];
  onEntriesChanged: () => void;
  onCreateEntry: (prefill: EntryPrefill) => void;
  onOpenImport: () => void;
  /** Ändert sich nach jedem Import, damit die Ansicht neu lädt */
  reloadKey?: number;
};

type Pending =
  | { kind: 'received'; row: RecRow; date: string }
  | { kind: 'amount'; row: RecRow; takePayment: boolean; takeDuration: boolean; takeRate: boolean }
  | { kind: 'status'; row: RecRow; status: 'open' | 'stock' | 'ignored' }
  | { kind: 'successor'; row: RecRow };

const ITEM_COLS =
  'id, statement_id, booking_no, policy_norm, policy_raw, customer_raw, line, kind, trigger, return_reason, payment_method, start_date, period_from, period_to, plate, duration_years, yearly_premium, courtage_base, courtage_rate, company_code, amount_paid, amount_reserve, entry_id, status, tariffs';

const prefillFor = (row: RecRow): EntryPrefill => {
  const p = row.postings[row.postings.length - 1];
  const line = (p.line || '').toLowerCase();
  const tariffs = (p.tariffs || []).map((t) => t.name.toUpperCase());
  // Vorschlag, im Formular änderbar: SBU-Tarif → BU, NFX → Fondsrente, Reise-KV, sonst KV Zusatz
  const [category, subCategory] =
    p.kind === 'courtage' || line.includes('kfz') ? ['car', 'KFZ']
      : line.includes('kranken') ? (tariffs.some((t) => t.includes('REISE')) ? ['health', 'Reise-KV'] : ['health', 'KV Zusatz'])
      : line.includes('leben') ? (tariffs.some((t) => t.startsWith('SBU') || t.includes('SBU')) ? ['life', 'BU'] : tariffs.some((t) => t.startsWith('NFX')) ? ['life', 'Fondsgebundene Lebensversicherung'] : ['life', 'Leben'])
      : ['property', 'Sach'];
  const pm = p.payment_method || 'yearly';
  const net = p.courtage_base != null ? Number(p.courtage_base) : p.yearly_premium != null ? Math.round((Number(p.yearly_premium) / (PERIODS[pm] || 1)) * 100) / 100 : '';
  return {
    customerName: row.postings.find((x) => x.customer_raw)?.customer_raw || '',
    policyNumber: row.policyNorm,
    category,
    subCategory,
    startDate: row.postings.find((x) => x.start_date)?.start_date || p.period_from || '',
    paymentMethod: pm,
    netPremium: net,
    duration: row.postings.find((x) => x.duration_years)?.duration_years ?? null,
  };
};

/** Abgleich „Abrechnung vs. Buch“. Ändert Verträge nur nach Bestätigung, „erhalten“ nur per Einzelklick. */
export const StatementReconciliation = ({ year, userId, entries, onEntriesChanged, onCreateEntry, onOpenImport, reloadKey }: Props) => {
  const [statements, setStatements] = useState<RecStatement[]>([]);
  const [items, setItems] = useState<RecItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data: st }, { data: it }] = await Promise.all([
      supabase.from('commission_statements').select('id, statement_date, extracts').eq('user_id', userId),
      supabase.from('commission_items').select(ITEM_COLS).eq('user_id', userId),
    ]);
    setStatements((st as RecStatement[]) || []);
    setItems((it as RecItem[]) || []);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const rows = useMemo(() => reconcile({ year, userId, entries, items, statements, isCourtage }), [year, userId, entries, items, statements]);
  const totals = useMemo(() => ledgerTotals(statements.flatMap((s) => s.extracts.filter((e) => e.date.startsWith(`${year}-`)))), [statements, year]);
  const open = openPoints(rows);

  const missing = rows.filter((r) => r.missingRate);
  const groups: { id: RecRow['group']; title: string; hint: string }[] = [
    { id: 'diff', title: 'Abweichung', hint: 'Buch und Abrechnung unterscheiden sich' },
    { id: 'statement_only', title: 'Nur in Abrechnung', hint: 'Posten ohne passenden Vertrag im Buch' },
    { id: 'book_only', title: 'Nur im Buch', hint: 'Vertrag ohne Beleg in den Abrechnungen dieses Jahres' },
    { id: 'match', title: 'Passt', hint: 'Betrag stimmt auf den Cent' },
  ];

  const confirm = async () => {
    if (!pending) return;
    setSaving(true);
    let error: { message: string } | null = null;
    if (pending.kind === 'received') {
      ({ error } = await supabase.from('production_entries').update({ commission_received_date: pending.date }).eq('id', pending.row.entry!.id));
    } else if (pending.kind === 'amount') {
      const s = suggestion(pending.row);
      const patch: Record<string, unknown> = { commission_amount: pending.row.statementAmount, amount_source: 'statement' };
      if (pending.takePayment && s.payment) patch.payment_method = s.payment;
      if (pending.takeDuration && s.duration) patch.duration = s.duration;
      if (pending.takeRate && s.rate) patch.commission_rate = s.rate;
      ({ error } = await supabase.from('production_entries').update(patch).eq('id', pending.row.entry!.id));
    } else if (pending.kind === 'successor') {
      // Alter Vertrag: beendet zum Wegfalldatum, Grund Nummernwechsel (kein Storno, bleibt in Summe und Lebenswerten)
      const s = pending.row.successorOf!;
      ({ error } = await supabase
        .from('production_entries')
        .update({ status: 'cancelled', cancelled_at: s.lossDate, cancel_reason: NUMBER_CHANGE_REASON })
        .eq('id', s.entry.id));
    } else {
      const ids = pending.row.postings.map((p) => p.id);
      ({ error } = await supabase.from('commission_items').update({ status: pending.status }).in('id', ids));
    }
    setSaving(false);
    if (error) {
      toast.error('Speichern fehlgeschlagen');
      return;
    }
    toast.success('Gespeichert');
    if (pending.kind === 'status') load();
    else onEntriesChanged();
    if (pending.kind === 'successor') {
      // Danach den neuen Vertrag vorbelegt öffnen; gespeichert wird er erst per Klick
      const old = pending.row.successorOf!.entry;
      onCreateEntry({
        ...prefillFor(pending.row),
        previous: { policyNumber: old.policy_number || '', net: old.net_premium ?? '', gross: old.gross_premium ?? '', paymentMethod: old.payment_method || 'yearly' },
      });
    }
    setPending(null);
  };

  if (!loading && statements.length === 0) {
    return (
      <div className="card p-6">
        <EmptyState
          icon={Inbox}
          title="Noch keine Abrechnungen"
          description="Importiere deine Vermittlerabrechnungen (PDF), dann siehst du hier, was zu deinem Buch passt und was nicht."
          action={<Button icon={UploadCloud} onClick={onOpenImport}>Abrechnungen importieren</Button>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section aria-label="Kontrollsummen" className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">Abrechnung vs. Buch {year}</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">{open === 0 ? 'Keine offenen Punkte' : open === 1 ? '1 offener Punkt' : `${open} offene Punkte`}</p>
          </div>
          <Button variant="secondary" size="sm" icon={UploadCloud} onClick={onOpenImport}>Abrechnungen importieren</Button>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
          <Stat label="Gutschriften" value={eur.format(totals.credits)} />
          <Stat label="Auszahlungen" value={eur.format(totals.payouts)} />
          <Stat label={`Kontostand${totals.closingDate ? ` am ${day(totals.closingDate)}` : ''}`} value={eur.format(totals.closingBalance ?? 0)} negative={(totals.closingBalance ?? 0) < 0} />
          <Stat label="Stornoreserve" value={eur.format(totals.reserve)} />
        </dl>
      </section>

      {!loading && missing.length > 0 && (
        <section className="card overflow-hidden">
          <header className="flex items-baseline justify-between gap-3 border-b border-gray-100 px-5 py-3 dark:border-gray-700/60">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Erwartete Rate fehlt <span className="font-normal text-gray-400">{missing.length}</span></h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">Folgerate {MISSING_RATE_GRACE_DAYS} Tage nach Fälligkeit noch nicht abgerechnet</p>
          </header>
          <ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
            {missing.map((r) => (
              <li key={r.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900 dark:text-white">{entryName(r)} <span className="tabular text-xs font-normal text-gray-500">{r.policyNorm}</span></span>
                <span className="text-xs text-gray-600 dark:text-gray-300">
                  fällig seit {day(r.missingRate!.dueOn)}
                  {r.handled === 'stock' && ' · Bestand'}
                  {(() => { const last = r.postings.filter((p) => p.period_to).at(-1); return last ? ` · zuletzt ${eur.format(Number(last.amount_paid))} ${PAYMENT_LABEL[last.payment_method || ''] || ''}` : ''; })()}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {loading ? (
        <div className="card flex items-center justify-center p-10 text-gray-400"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : (
        groups.map((g) => {
          const list = rows.filter((r) => r.group === g.id);
          if (!list.length) return null;
          return (
            <section key={g.id} className="card overflow-hidden">
              <header className="flex items-baseline justify-between gap-3 border-b border-gray-100 px-5 py-3 dark:border-gray-700/60">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{g.title} <span className="font-normal text-gray-400">{list.length}</span></h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">{g.hint}</p>
              </header>
              <ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
                {list.map((r) => (
                  <RowView
                    key={r.key}
                    row={r}
                    expanded={openKey === r.key}
                    onToggle={() => setOpenKey(openKey === r.key ? null : r.key)}
                    onReceived={() => setPending({ kind: 'received', row: r, date: r.notReceived?.paidOutOn || r.notReceived?.creditedOn || '' })}
                    onAmount={() => setPending({ kind: 'amount', row: r, takePayment: false, takeDuration: false, takeRate: false })}
                    onStatus={(status) => setPending({ kind: 'status', row: r, status })}
                    onCreate={() => onCreateEntry(prefillFor(r))}
                    onSuccessor={() => setPending({ kind: 'successor', row: r })}
                  />
                ))}
              </ul>
            </section>
          );
        })
      )}

      <ConfirmDialog pending={pending} setPending={setPending} onConfirm={confirm} saving={saving} />
    </div>
  );
};

const Stat = ({ label, value, negative }: { label: string; value: string; negative?: boolean }) => (
  <div>
    <dt className="text-gray-500 dark:text-gray-400">{label}</dt>
    <dd className={cn('tabular font-medium', negative ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white')}>{value}</dd>
  </div>
);

const entryName = (r: RecRow) =>
  r.entry ? [r.entry.customer_name, r.entry.customer_firstname].filter(Boolean).join(', ') : r.postings.find((p) => p.customer_raw)?.customer_raw || 'Unbekannt';

const BOOK_NOTE: Record<string, string> = {
  submitted: 'Eingereicht, noch nicht policiert',
  cancelled: 'Storniert',
  year_end: 'Courtage kommt zum 31.12. über die Agentur',
  waiting: 'Noch kein Beleg, ist aber noch frisch',
  overdue: 'Policiert, aber seit über 60 Tagen kein Beleg',
};

const RowView = ({ row: r, expanded, onToggle, onReceived, onAmount, onStatus, onCreate, onSuccessor }: {
  row: RecRow;
  expanded: boolean;
  onToggle: () => void;
  onReceived: () => void;
  onAmount: () => void;
  onStatus: (s: 'open' | 'stock' | 'ignored') => void;
  onCreate: () => void;
  onSuccessor: () => void;
}) => {
  const tone = r.group === 'match' ? 'text-emerald-600 dark:text-emerald-400' : r.group === 'diff' && !r.minor ? 'text-amber-600 dark:text-amber-400' : 'text-gray-400';
  const Icon = r.group === 'match' ? CheckCircle2 : r.group === 'diff' && !r.minor ? AlertTriangle : CircleDashed;
  return (
    <li className={cn('px-5 py-3', r.minor && 'opacity-70')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Icon className={cn('h-4 w-4 shrink-0', tone)} />
        <button type="button" onClick={onToggle} disabled={!r.postings.length} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <span className="truncate text-sm font-medium text-gray-900 dark:text-white">{entryName(r)}</span>
          <span className="tabular text-xs text-gray-500 dark:text-gray-400">{r.policyNorm || 'ohne Nr.'}</span>
          {r.entry?.sub_category && <span className="hidden text-xs text-gray-400 sm:inline">{r.entry.sub_category}</span>}
          {r.postings.length > 0 && <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform', expanded && 'rotate-180')} />}
        </button>
        <span className="tabular text-sm text-gray-900 dark:text-white">
          {r.group === 'book_only' ? <>Buch {eur.format(r.bookAmount ?? 0)}</>
            : r.group === 'statement_only' ? eur.format(r.statementAmount)
            : r.group === 'diff' ? <>Buch {eur.format(r.bookAmount ?? 0)} → <span className="font-medium">{eur.format(r.statementAmount)}</span></>
            : eur.format(r.statementAmount)}
        </span>
      </div>

      <div className="mt-1 space-y-1 pl-7 text-xs">
        {r.hints.map((h) => <p key={h} className={r.minor ? 'text-gray-500' : 'text-amber-700 dark:text-amber-400'}>{h}</p>)}
        {r.bookNote && <p className={r.bookNote === 'overdue' ? 'text-amber-700 dark:text-amber-400' : 'text-gray-500 dark:text-gray-400'}>{BOOK_NOTE[r.bookNote]}</p>}
        {r.reserve !== 0 && <p className="text-gray-500 dark:text-gray-400">davon ausgezahlt {eur.format(r.paid)}, Stornoreserve {eur.format(r.reserve)}</p>}
        {r.notReceived && (
          <p className="text-gray-600 dark:text-gray-300">
            Laut Abrechnung gutgeschrieben am {day(r.notReceived.creditedOn)}
            {r.notReceived.paidOutOn ? `, ausgezahlt am ${day(r.notReceived.paidOutOn)}` : ''}. Im Buch noch nicht als erhalten markiert.
          </p>
        )}
        {r.successorOf && (
          <p className="text-gray-600 dark:text-gray-300">
            Vermutlich Nachfolger von {r.successorOf.entry.customer_name}{r.successorOf.entry.policy_number ? ` (${r.successorOf.entry.policy_number})` : ''}: gleiches Kennzeichen, dort Risikowegfall ab {day(r.successorOf.lossDate)}.
          </p>
        )}
        {r.missingRate && <p className="text-amber-700 dark:text-amber-400">Folgerate fällig seit {day(r.missingRate.dueOn)}, noch nicht abgerechnet</p>}
        {r.handled && <p className="text-gray-500 dark:text-gray-400">{r.handled === 'stock' ? 'Als Bestand markiert' : 'Ignoriert'} (bleibt in den Summen)</p>}
      </div>

      {expanded && <History postings={r.postings} />}

      <div className="mt-2 flex flex-wrap gap-2 pl-7">
        {r.notReceived && <Button size="sm" variant="secondary" onClick={onReceived}>Als erhalten markieren</Button>}
        {r.group === 'diff' && !r.minor && <Button size="sm" variant="secondary" onClick={onAmount}>Betrag aus Abrechnung übernehmen</Button>}
        {r.group === 'statement_only' && !r.handled && (
          <>
            {r.successorOf && <Button size="sm" variant="secondary" onClick={onSuccessor}>Nachfolger von {r.successorOf.entry.policy_number || 'Vorvertrag'}</Button>}
            <Button size="sm" variant="secondary" icon={FilePlus2} onClick={onCreate}>Als Vertrag anlegen</Button>
            <Button size="sm" variant="ghost" onClick={() => onStatus('stock')}>Bestand</Button>
            <Button size="sm" variant="ghost" onClick={() => onStatus('ignored')}>Ignorieren</Button>
          </>
        )}
        {r.group === 'statement_only' && r.handled && <Button size="sm" variant="ghost" onClick={() => onStatus('open')}>Zurücksetzen</Button>}
      </div>
    </li>
  );
};

const History = ({ postings }: { postings: RecPosting[] }) => (
  <div className="mt-2 overflow-x-auto pl-7">
    <table className="w-full text-xs">
      <thead className="text-left text-gray-400">
        <tr>
          <th className="py-1 pr-3 font-normal">Abrechnung</th>
          <th className="py-1 pr-3 font-normal">Beleg</th>
          <th className="py-1 pr-3 font-normal">Zeitraum</th>
          <th className="py-1 pr-3 font-normal">Auslöser</th>
          <th className="py-1 text-right font-normal">Betrag</th>
        </tr>
      </thead>
      <tbody className="text-gray-600 dark:text-gray-300">
        {postings.map((p) => (
          <tr key={p.id}>
            <td className="py-1 pr-3">{day(p.creditedOn)}</td>
            <td className="py-1 pr-3">{p.booking_no}</td>
            <td className="py-1 pr-3">{p.period_from ? `${day(p.period_from)} – ${day(p.period_to)}` : '–'}</td>
            <td className="py-1 pr-3">{[p.trigger, p.return_reason].filter(Boolean).join(' · ') || (p.kind === 'korrektur' ? 'Korrektur' : '–')}</td>
            <td className="tabular py-1 text-right">
              {eur.format(Number(p.amount_paid) + Number(p.amount_reserve))}
              {Number(p.amount_reserve) !== 0 && <span className="text-gray-400"> (Reserve {eur.format(Number(p.amount_reserve))})</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** Werte aus der Abrechnung, die sich vom Buch unterscheiden und mit übernommen werden können */
const suggestion = (r: RecRow) => {
  const e = r.entry!;
  const payment = r.postings.find((p) => p.payment_method)?.payment_method || null;
  const duration = r.postings.find((p) => p.duration_years)?.duration_years || null;
  const rate = r.postings.find((p) => p.kind === 'bestandspflege' && p.courtage_rate)?.courtage_rate ?? null;
  return {
    payment: payment && payment !== e.payment_method ? payment : null,
    duration: duration && duration !== e.duration ? duration : null,
    rate: rate != null && Number(rate) !== Number(e.commission_rate) ? Number(rate) : null,
  };
};

const ConfirmDialog = ({ pending, setPending, onConfirm, saving }: { pending: Pending | null; setPending: (p: Pending | null) => void; onConfirm: () => void; saving: boolean }) => {
  if (!pending) return null;
  const name = entryName(pending.row);
  const footer = (
    <>
      <Button variant="secondary" onClick={() => setPending(null)}>Abbrechen</Button>
      <Button onClick={onConfirm} loading={saving} disabled={pending.kind === 'received' && !pending.date}>Bestätigen</Button>
    </>
  );

  if (pending.kind === 'received') {
    return (
      <Modal isOpen onClose={() => setPending(null)} title="Als erhalten markieren" description={`${name} · ${pending.row.policyNorm}`} size="sm" footer={footer}>
        <Field label="Erhalten am" htmlFor="rec-received">
          <input id="rec-received" type="date" className="input" value={pending.date} onChange={(e) => setPending({ ...pending, date: e.target.value })} />
        </Field>
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">Vorgeschlagen ist die Provisionsauszahlung, die diesen Posten abdeckt.</p>
      </Modal>
    );
  }

  if (pending.kind === 'amount') {
    const e = pending.row.entry!;
    const s = suggestion(pending.row);
    const rows: [string, string, string, keyof Pick<typeof pending, 'takePayment' | 'takeDuration' | 'takeRate'> | null][] = [
      ['Provision', eur.format(Number(e.commission_amount) || 0), eur.format(pending.row.statementAmount), null],
      ...(s.payment ? [['Zahlweise', PAYMENT_LABEL[e.payment_method || ''] || '–', PAYMENT_LABEL[s.payment] || s.payment, 'takePayment'] as [string, string, string, 'takePayment']] : []),
      ...(s.duration ? [['Laufzeit', `${e.duration ?? '–'} Jahre`, `${s.duration} Jahre`, 'takeDuration'] as [string, string, string, 'takeDuration']] : []),
      ...(s.rate != null ? [['Satz', e.commission_rate != null ? `${num.format(Number(e.commission_rate))} %` : '–', `${num.format(s.rate)} %`, 'takeRate'] as [string, string, string, 'takeRate']] : []),
    ];
    return (
      <Modal isOpen onClose={() => setPending(null)} title="Betrag aus Abrechnung übernehmen" description={`${name} · ${pending.row.policyNorm}`} size="md" footer={footer}>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-gray-400">
            <tr><th className="pb-2 font-normal" /><th className="pb-2 font-normal">Bisher</th><th className="pb-2 font-normal">Neu</th></tr>
          </thead>
          <tbody>
            {rows.map(([label, before, after, flag]) => (
              <tr key={label} className="border-t border-gray-100 dark:border-gray-700/60">
                <td className="py-2 pr-3 text-gray-600 dark:text-gray-300">
                  {flag ? (
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={pending[flag]} onChange={(ev) => setPending({ ...pending, [flag]: ev.target.checked })} />
                      {label}
                    </label>
                  ) : label}
                </td>
                <td className="tabular py-2 pr-3 text-gray-500">{before}</td>
                <td className="tabular py-2 font-medium text-gray-900 dark:text-white">{after}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
          Der Betrag wird als „aus Abrechnung“ gemerkt und bei einer späteren Neuberechnung nicht überschrieben. Lebenswerte bleiben unverändert.
        </p>
      </Modal>
    );
  }

  if (pending.kind === 'successor') {
    const s = pending.row.successorOf!;
    return (
      <Modal isOpen onClose={() => setPending(null)} title="Als Nachfolger übernehmen" description={`${s.entry.policy_number || 'Vorvertrag'} → ${pending.row.policyNorm}`} size="md" footer={footer}>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-gray-600 dark:text-gray-300">
          <li>Der alte Vertrag {s.entry.policy_number} endet am {day(s.lossDate)} mit dem Grund „{NUMBER_CHANGE_REASON}“.</li>
          <li>Er zählt nicht in die Stornoquote und behält Provision und Lebenswerte. Courtage läuft nur bis zum {day(s.lossDate)}.</li>
          <li>Danach öffnet sich „Vertrag erfassen“ für {pending.row.policyNorm}, vorbelegt als Ersatz des alten Vertrags. Gespeichert wird er erst, wenn du dort speicherst.</li>
        </ul>
      </Modal>
    );
  }

  const label = pending.status === 'stock' ? 'Als Bestand markieren' : pending.status === 'ignored' ? 'Ignorieren' : 'Zurücksetzen';
  return (
    <Modal isOpen onClose={() => setPending(null)} title={label} description={`${name} · ${pending.row.policyNorm}`} size="sm" footer={footer}>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        {pending.status === 'open'
          ? 'Der Posten erscheint wieder als offener Punkt.'
          : 'Der Posten gehört nicht ins Produktionsbuch und zählt nicht mehr als offener Punkt. In den Summen der Abrechnung bleibt er.'}
      </p>
    </Modal>
  );
};
