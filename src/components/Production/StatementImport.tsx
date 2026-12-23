import { useEffect, useMemo, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { AlertTriangle, CheckCircle2, ChevronDown, FileText, Loader2, UploadCloud, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Modal } from '@/components/Modal';
import { Button } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { cn } from '@/utils/cn';
import { extractPdfLines } from '@/utils/extractPdfText';
import { ledgerTotals, missingExtracts, parseStatement, sameAgent, type Extract, type ParsedStatement, type StatementItem } from '@/lib/statementParser';

const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const day = (iso: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '–');

type Status = 'reading' | 'ready' | 'duplicate' | 'error' | 'imported';
type Entry = {
  key: string;
  name: string;
  status: Status;
  error?: string;
  parsed?: ParsedStatement;
  /** Fremde Vermittlernummer: nur nach ausdrücklicher Bestätigung importieren */
  foreignConfirmed?: boolean;
};

type Props = {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  agencyNumber?: string | null;
  onImported?: () => void;
};

type Existing = { agent_number: string; statement_date: string; extracts: Extract[] };

const itemRow = (statementId: string, userId: string, i: StatementItem) => ({
  statement_id: statementId,
  user_id: userId,
  booking_no: i.bookingNo,
  booking_month: i.bookingMonth,
  company_code: i.company,
  policy_raw: i.policyRaw,
  policy_norm: i.policyNorm,
  customer_raw: i.customer,
  line: i.line,
  kind: i.kind,
  trigger: i.trigger,
  return_reason: i.returnReason,
  payment_method: i.paymentMethod,
  start_date: i.start,
  end_date: i.end,
  application_date: i.applicationDate,
  due_date: i.dueDate,
  period_from: i.periodFrom,
  period_to: i.periodTo,
  plate: i.plate,
  duration_years: i.duration,
  yearly_premium: i.yearlyPremium,
  courtage_base: i.courtageBase,
  courtage_rate: i.courtageRate,
  amount_paid: i.paid,
  amount_reserve: i.reserve,
  tariffs: i.tariffs,
  status: 'open' as const,
});

/**
 * Import der Vermittlerabrechnungen (PDF). Liest mehrere Dateien, prüft jede gegen sich selbst
 * (Salden, Belege, Endsummen) und speichert nur die Daten, nicht das PDF.
 * Verträge im Buch werden hier nicht verändert.
 */
export const StatementImport = ({ isOpen, onClose, userId, agencyNumber, onImported }: Props) => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [existing, setExisting] = useState<Existing[]>([]);
  const [saving, setSaving] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setEntries([]);
    supabase
      .from('commission_statements')
      .select('agent_number, statement_date, extracts')
      .eq('user_id', userId)
      .then(({ data }) => setExisting((data as Existing[]) || []));
  }, [isOpen, userId]);

  const isKnown = (p: ParsedStatement, others: Entry[]) =>
    existing.some((e) => sameAgent(e.agent_number, p.agentNumber) && e.statement_date === p.date) ||
    others.some((o) => o.parsed && o.status !== 'error' && sameAgent(o.parsed.agentNumber, p.agentNumber) && o.parsed.date === p.date);

  const onDrop = async (files: File[]) => {
    const fresh: Entry[] = files.map((f, n) => ({ key: `${f.name}-${f.size}-${Date.now()}-${n}`, name: f.name, status: 'reading' }));
    setEntries((list) => [...list, ...fresh]);
    for (let n = 0; n < files.length; n++) {
      let result: Partial<Entry>;
      try {
        const parsed = parseStatement(await extractPdfLines(files[n]));
        if (!parsed.date || !parsed.agentNumber || parsed.extracts.length === 0) {
          result = { status: 'error', error: 'Keine Vermittlerabrechnung erkannt' };
        } else {
          result = { status: 'ready', parsed };
        }
      } catch {
        result = { status: 'error', error: 'PDF konnte nicht gelesen werden' };
      }
      setEntries((list) => {
        const others = list.filter((e) => e.key !== fresh[n].key);
        const r = result.parsed && isKnown(result.parsed, others) ? { ...result, status: 'duplicate' as const } : result;
        return list.map((e) => (e.key === fresh[n].key ? { ...e, ...r } : e));
      });
    }
  };

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop,
    accept: { 'application/pdf': ['.pdf'] },
    multiple: true,
    noClick: true,
  });

  const isForeign = (p?: ParsedStatement) => !!p && !!agencyNumber && !sameAgent(p.agentNumber, agencyNumber);
  const importable = entries.filter((e) => e.status === 'ready' && (!isForeign(e.parsed) || e.foreignConfirmed));
  const reading = entries.some((e) => e.status === 'reading');

  const totals = useMemo(() => ledgerTotals(importable.flatMap((e) => e.parsed!.extracts)), [importable]);
  const gaps = useMemo(
    () =>
      missingExtracts([
        ...existing.flatMap((e) => e.extracts || []),
        ...entries.filter((e) => e.parsed && (e.status === 'ready' || e.status === 'imported')).flatMap((e) => e.parsed!.extracts),
      ]),
    [existing, entries],
  );
  const failedChecks = importable.reduce((n, e) => n + e.parsed!.checks.filter((c) => !c.ok).length, 0);
  const itemCount = importable.reduce((n, e) => n + e.parsed!.items.length, 0);

  const save = async () => {
    setSaving(true);
    let ok = 0;
    for (const e of importable) {
      const p = e.parsed!;
      const { data: st, error } = await supabase
        .from('commission_statements')
        .insert({ user_id: userId, agent_number: p.agentNumber, statement_date: p.date, ma_id: p.maId, extracts: p.extracts, checks: p.checks })
        .select('id')
        .single();
      if (error || !st) {
        const dup = (error as { code?: string } | null)?.code === '23505';
        setEntries((list) => list.map((x) => (x.key === e.key ? { ...x, status: dup ? 'duplicate' : 'error', error: dup ? undefined : 'Speichern fehlgeschlagen' } : x)));
        continue;
      }
      if (p.items.length) {
        const { error: itemErr } = await supabase.from('commission_items').insert(p.items.map((i) => itemRow(st.id, userId, i)));
        if (itemErr) {
          // Ohne Posten wäre die Abrechnung unvollständig: lieber ganz zurücknehmen
          const { error: undoError } = await supabase.from('commission_statements').delete().eq('id', st.id);
          setEntries((list) => list.map((x) => (x.key === e.key ? { ...x, status: 'error', error: undoError ? 'Posten nicht gespeichert, Abrechnung unvollständig angelegt – bitte melden' : 'Posten konnten nicht gespeichert werden' } : x)));
          continue;
        }
      }
      ok++;
      setExisting((list) => [...list, { agent_number: p.agentNumber!, statement_date: p.date!, extracts: p.extracts }]);
      setEntries((list) => list.map((x) => (x.key === e.key ? { ...x, status: 'imported' } : x)));
    }
    setSaving(false);
    if (ok) {
      toast.success(ok === 1 ? '1 Abrechnung importiert' : `${ok} Abrechnungen importiert`);
      onImported?.();
    }
  };

  const sorted = [...entries].sort((a, b) => String(a.parsed?.date || '9').localeCompare(String(b.parsed?.date || '9')));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Vermittlerabrechnungen importieren"
      description="PDFs der NÜRNBERGER hineinziehen. Gespeichert werden nur die Daten, nicht die Datei. Deine Verträge bleiben unverändert."
      size="full"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Schließen</Button>
          <Button onClick={save} loading={saving} disabled={reading || importable.length === 0}>
            {importable.length === 1 ? '1 Abrechnung importieren' : `${importable.length} Abrechnungen importieren`}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div
          {...getRootProps()}
          className={cn(
            'flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors',
            isDragActive ? 'border-brand-400 bg-brand-50/60 dark:bg-brand-500/10' : 'border-gray-200 dark:border-gray-700',
          )}
        >
          <input {...getInputProps()} aria-label="Abrechnungen auswählen" />
          <UploadCloud className="h-7 w-7 text-gray-400" />
          <p className="text-sm text-gray-600 dark:text-gray-300">PDFs hierher ziehen, auch mehrere auf einmal</p>
          <Button variant="secondary" size="sm" onClick={open}>Dateien auswählen</Button>
        </div>

        {entries.length > 0 && (
          <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100 dark:divide-gray-700/60 dark:border-gray-700/60">
            {sorted.map((e) => {
              const p = e.parsed;
              const failed = p?.checks.filter((c) => !c.ok) || [];
              const foreign = e.status === 'ready' && isForeign(p);
              const expanded = openKey === e.key;
              return (
                <li key={e.key} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <FileText className="h-4 w-4 shrink-0 text-gray-400" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900 dark:text-white">
                      {p?.date ? `Abrechnung vom ${day(p.date)}` : e.name}
                      {p && <span className="ml-2 font-normal text-gray-500 dark:text-gray-400">{p.items.length} Posten · {p.extracts.length} {p.extracts.length === 1 ? 'Kontoauszug' : 'Kontoauszüge'}</span>}
                    </span>
                    {e.status === 'reading' && <span className="flex items-center gap-1 text-xs text-gray-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> wird gelesen</span>}
                    {e.status === 'error' && <span className="text-xs text-red-600 dark:text-red-400">{e.error}</span>}
                    {e.status === 'duplicate' && <span className="text-xs text-gray-500 dark:text-gray-400">schon importiert, wird übersprungen</span>}
                    {e.status === 'imported' && <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400"><CheckCircle2 className="h-3.5 w-3.5" /> importiert</span>}
                    {e.status === 'ready' && p && (
                      <button type="button" onClick={() => setOpenKey(expanded ? null : e.key)} className={cn('flex items-center gap-1 text-xs', failed.length ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400')}>
                        {failed.length ? <AlertTriangle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                        {failed.length ? `${failed.length} von ${p.checks.length} Prüfungen abweichend` : `${p.checks.length} Prüfungen stimmen`}
                        <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', expanded && 'rotate-180')} />
                      </button>
                    )}
                    {(e.status === 'ready' || e.status === 'error' || e.status === 'duplicate') && (
                      <button type="button" aria-label="Entfernen" onClick={() => setEntries((l) => l.filter((x) => x.key !== e.key))} className="rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {foreign && (
                    <label className="mt-2 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={!!e.foreignConfirmed}
                        onChange={(ev) => setEntries((l) => l.map((x) => (x.key === e.key ? { ...x, foreignConfirmed: ev.target.checked } : x)))}
                      />
                      <span>
                        Vermittler-Nr. {p?.agentNumber} passt nicht zu deiner Nummer im Profil ({agencyNumber}). Trotzdem importieren?
                      </span>
                    </label>
                  )}
                  {expanded && p && (
                    <ul className="mt-2 space-y-0.5 pl-7 text-xs">
                      {p.checks.map((c, n) => (
                        <li key={n} className={c.ok ? 'text-gray-500 dark:text-gray-400' : 'text-amber-700 dark:text-amber-400'}>
                          {c.ok ? '✓' : '✗'} {c.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {importable.length > 0 && (
          <section aria-label="Kontrollsummen" className="rounded-2xl bg-gray-50 p-4 dark:bg-gray-800/60">
            <p className="text-sm font-semibold text-gray-900 dark:text-white">Kontrollsummen der ausgewählten Abrechnungen</p>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
              <div><dt className="text-gray-500 dark:text-gray-400">Gutschriften</dt><dd className="tabular font-medium text-gray-900 dark:text-white">{eur.format(totals.credits)}</dd></div>
              <div><dt className="text-gray-500 dark:text-gray-400">Auszahlungen</dt><dd className="tabular font-medium text-gray-900 dark:text-white">{eur.format(totals.payouts)}</dd></div>
              <div><dt className="text-gray-500 dark:text-gray-400">Stornoreserve</dt><dd className="tabular font-medium text-gray-900 dark:text-white">{eur.format(totals.reserve)}</dd></div>
              <div>
                <dt className="text-gray-500 dark:text-gray-400">Kontostand {totals.closingDate ? `am ${day(totals.closingDate)}` : ''}</dt>
                <dd className={cn('tabular font-medium', (totals.closingBalance ?? 0) < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white')}>{eur.format(totals.closingBalance ?? 0)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
              {itemCount} Posten · {failedChecks ? `${failedChecks} Prüfungen weichen ab` : 'alle Prüfungen stimmen'}
              {totals.negative.length > 0 && <> · Konto zwischendurch im Minus: {totals.negative.map((n) => `${eur.format(n.balance)} am ${day(n.date)}`).join(', ')}</>}
            </p>
          </section>
        )}

        {gaps.length > 0 && entries.length > 0 && (
          <p className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Es fehlen Kontoauszüge:{' '}
              {gaps.map((g) => `${g.subAccount} Nr. ${g.no} (${g.year})`).join(', ')}. Vermutlich fehlt eine Abrechnung.
            </span>
          </p>
        )}
      </div>
    </Modal>
  );
};
