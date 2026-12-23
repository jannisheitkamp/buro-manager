import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator, Eye, EyeOff, GitMerge, Pencil, Plus, Search } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { AREAS, METHODS, areaOf, defaultMaxYears, matchesProduct, maxYearsFor, methodOf, useProducts, type CalcMethod, type Product } from '@/lib/products';
import { GAP_GROUP_LABELS } from '@/lib/gaps';
import { Modal } from '@/components/Modal';
import { Button, Field } from '@/components/ui';
import { cn } from '@/utils/cn';
import { RecalcPreview } from './RecalcPreview';

const nf = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 });
const parse = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

type Props = {
  /** Eigene Sätze je Produktname */
  myRates: Record<string, number>;
  onSaved: (name: string, value: number | null) => void;
  /** nach einer bestätigten Neuberechnung */
  onEntriesChanged?: () => void;
};

type EditState = { product: Product | null; name: string; area: string; calc_method: CalcMethod; default_rate: string; lv_factor: string; max_years: string; tax: string; gap_group: string; aliases: string; active: boolean };

/** Alle Produkte mit Team-Standard und eigenem Satz; Admins pflegen den Katalog */
export const CommissionRates = ({ myRates, onSaved, onEntriesChanged }: Props) => {
  const { user, profile } = useStore();
  const isAdmin = !!profile?.roles?.includes('admin');
  const { products, reload } = useProducts();
  const [query, setQuery] = useState('');
  const [area, setArea] = useState('all');
  const [onlyMine, setOnlyMine] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [edit, setEdit] = useState<EditState | null>(null);
  const [saving, setSaving] = useState(false);
  const [mergeFrom, setMergeFrom] = useState<Product | null>(null);
  const [mergeInto, setMergeInto] = useState('');
  const [usage, setUsage] = useState<Record<string, number> | null>(null);
  // Neuberechnung eigener Verträge: alle Produkte oder nach Satzänderung nur das eine
  const [recalc, setRecalc] = useState<{ product?: string; quiet?: boolean } | null>(null);

  // Nutzung je Produkt (nur Admins, für das Aufräumen)
  const loadUsage = useCallback(async () => {
    if (!isAdmin) return;
    const { data, error } = await supabase.rpc('product_usage');
    if (error || !data) return setUsage(null);
    const m: Record<string, number> = {};
    (data as { name: string; entries: number; contracts: number; leads: number }[]).forEach((r) => (m[r.name] = Number(r.entries) + Number(r.contracts) + Number(r.leads)));
    setUsage(m);
  }, [isAdmin]);
  useEffect(() => {
    loadUsage();
  }, [loadUsage]);

  const toggleActive = async (p: Product) => {
    const { error } = await supabase.from('insurance_products').update({ active: !p.active }).eq('id', p.id);
    if (error) return toast.error('Konnte nicht geändert werden.');
    toast.success(p.active ? `${p.name} ausgeblendet` : `${p.name} wieder sichtbar`);
    reload();
  };

  const merge = async () => {
    if (!mergeFrom || !mergeInto) return;
    setSaving(true);
    const { error } = await supabase.rpc('merge_products', { p_keep: mergeInto, p_drop: mergeFrom.id });
    setSaving(false);
    if (error) return toast.error(error.code === 'PGRST202' ? 'Die Datenbank kennt das Zusammenführen noch nicht (Migration fehlt).' : error.message || 'Zusammenführen fehlgeschlagen.');
    toast.success(`${mergeFrom.name} zusammengeführt`);
    setMergeFrom(null);
    setMergeInto('');
    reload();
    loadUsage();
  };

  // Ähnliche Produkte zuerst: gleicher Bereich, gemeinsame Wörter
  const mergeCandidates = useMemo(() => {
    if (!mergeFrom) return [];
    const words = new Set(mergeFrom.name.toLowerCase().split(/[^a-zäöüß]+/).filter((w) => w.length > 2));
    const score = (p: Product) => (p.area === mergeFrom.area ? 2 : 0) + (p.name.toLowerCase().split(/[^a-zäöüß]+/).some((w) => words.has(w)) ? 3 : 0);
    return products.filter((p) => p.id !== mergeFrom.id).sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name, 'de'));
  }, [mergeFrom, products]);

  const list = useMemo(
    () =>
      products
        .filter((p) => (showHidden ? true : p.active))
        .filter((p) => area === 'all' || p.area === area)
        .filter((p) => !query.trim() || matchesProduct(p, query))
        .filter((p) => !onlyMine || myRates[p.name] !== undefined)
        .sort((a, b) => AREAS.findIndex((x) => x.id === a.area) - AREAS.findIndex((x) => x.id === b.area) || a.name.localeCompare(b.name, 'de')),
    [products, area, query, onlyMine, showHidden, myRates],
  );

  const saveMine = async (p: Product) => {
    if (!user || drafts[p.name] === undefined) return;
    const value = parse(drafts[p.name]);
    if (value !== null && (Number.isNaN(value) || value < 0)) return toast.error('Bitte eine Zahl eintragen.');
    if (value === (myRates[p.name] ?? null)) return;
    // Alten Eintrag ersetzen (ältere Einträge können eine andere Sparte tragen)
    const { error: delError } = await supabase.from('user_commission_settings').delete().eq('user_id', user.id).eq('sub_category', p.name);
    const { error } =
      delError || value === null || value === p.default_rate
        ? { error: delError }
        : await supabase.from('user_commission_settings').insert({ user_id: user.id, category: p.area, sub_category: p.name, rate_value: value, updated_at: new Date().toISOString() });
    if (error) return toast.error('Satz konnte nicht gespeichert werden.');
    onSaved(p.name, value === null || value === p.default_rate ? null : value);
    // Betroffene eigene Verträge zur Neuberechnung anbieten (Vorschau, nichts automatisch)
    setRecalc({ product: p.name, quiet: true });
    setDrafts((d) => {
      const n = { ...d };
      delete n[p.name];
      return n;
    });
    toast.success(`${p.name}: gespeichert`);
  };

  const openEdit = (p: Product | null) =>
    setEdit({
      product: p,
      name: p?.name || query.trim(),
      area: p?.area || (area !== 'all' ? area : 'other'),
      calc_method: p?.calc_method || areaOf(area !== 'all' ? area : 'other').method,
      default_rate: p ? String(p.default_rate).replace('.', ',') : '',
      lv_factor: p ? String(p.lv_factor).replace('.', ',') : String(areaOf(area !== 'all' ? area : 'other').lv).replace('.', ','),
      max_years: String(p ? maxYearsFor(p.name) : 35),
      tax: p?.insurance_tax_rate != null ? String(p.insurance_tax_rate).replace('.', ',') : '',
      gap_group: p?.gap_group || '',
      aliases: p?.aliases || '',
      active: p?.active ?? true,
    });

  const saveEdit = async () => {
    if (!edit || !user || !edit.name.trim()) return;
    const rate = parse(edit.default_rate) ?? 0;
    const lv = parse(edit.lv_factor) ?? 0;
    if ([rate, lv].some((n) => Number.isNaN(n) || n < 0)) return toast.error('Satz und Faktor bitte als Zahl eintragen.');
    const years = edit.calc_method === 'promille_sum' ? parse(edit.max_years) : null;
    if (years !== null && (!Number.isInteger(years) || years < 1 || years > 99)) return toast.error('Bewertungszeitraum bitte in ganzen Jahren (1–99) eintragen.');
    const tax = edit.calc_method === 'courtage_rate' && edit.tax.trim() ? parse(edit.tax) : null;
    if (tax !== null && (Number.isNaN(tax) || tax < 0 || tax > 100)) return toast.error('Versicherungsteuer bitte in Prozent (0–100) eintragen.');
    const payload = { name: edit.name.trim(), area: edit.area, calc_method: edit.calc_method, default_rate: rate, lv_factor: lv, ...(isAdmin ? { max_years: years, insurance_tax_rate: tax } : {}), gap_group: edit.gap_group || null, aliases: edit.aliases.trim() || null, active: edit.active };
    setSaving(true);
    const { error } = edit.product
      ? await supabase.from('insurance_products').update(payload).eq('id', edit.product.id)
      : await supabase.from('insurance_products').insert({ ...payload, active: true, created_by: user.id });
    setSaving(false);
    if (error) return toast.error(error.code === '23505' ? 'Dieses Produkt gibt es schon.' : 'Produkt konnte nicht gespeichert werden.');
    const yearsChanged = !!edit.product && edit.calc_method === 'promille_sum' && years !== null && years !== maxYearsFor(edit.product.name);
    toast.success(edit.product ? (yearsChanged ? `Gespeichert – alle Verträge mit ${payload.name} auf ${years} Jahre neu berechnet` : 'Produkt gespeichert') : 'Produkt angelegt, für alle sichtbar');
    setEdit(null);
    reload();
  };

  let lastArea = '';
  return (
    <section aria-labelledby="rates-title" className="card overflow-clip">
      <div className="flex flex-col gap-3 border-b border-gray-100 px-4 py-4 dark:border-gray-700 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="rates-title" className="font-display text-lg font-semibold text-gray-900 dark:text-white">
              Provisionssätze <span className="tabular ml-1 font-sans text-sm font-normal text-gray-400">{list.length} Produkte</span>
            </h2>
            <p className="text-xs text-gray-500">Leeres Feld bei „Mein Satz“ = Team-Standard. {isAdmin ? 'Als Admin legst du den Team-Standard fest.' : 'Den Team-Standard legt ein Admin fest.'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={Calculator} onClick={() => setRecalc({})}>Mit meinen aktuellen Sätzen neu berechnen</Button>
            <Button icon={Plus} onClick={() => openEdit(null)}>Produkt hinzufügen</Button>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Produkt suchen, z. B. Musik, Riester, Hund" aria-label="Produkte durchsuchen" className="input pl-9" />
          </div>
          <select value={area} onChange={(e) => setArea(e.target.value)} className="input sm:w-56" aria-label="Bereich">
            <option value="all">Alle Bereiche</option>
            {AREAS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
          <label className="flex shrink-0 items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
            <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} className="rounded" /> Nur eigene Sätze
          </label>
          {isAdmin && (
            <label className="flex shrink-0 items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
              <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} className="rounded" /> Ausgeblendete
            </label>
          )}
        </div>
      </div>

      {list.length === 0 ? (
        <p className="px-6 py-8 text-center text-sm text-gray-500">
          Kein Produkt gefunden.{' '}
          <button type="button" onClick={() => openEdit(null)} className="font-medium text-brand-700 hover:underline dark:text-brand-300">„{query.trim() || 'Neues Produkt'}“ anlegen</button>
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-white dark:bg-gray-800">
              <tr className="border-b border-gray-100 text-left text-xs text-gray-500 dark:border-gray-700 [&>th]:px-4 [&>th]:py-2 [&>th]:font-medium sm:[&>th]:px-6">
                <th>Produkt</th>
                <th className="hidden md:table-cell">Berechnung</th>
                <th className="text-right">Team-Standard</th>
                <th className="w-36 text-right">Mein Satz</th>
                {isAdmin && <th className="w-32"><span className="sr-only">Bearbeiten</span></th>}
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const m = methodOf(p.calc_method);
                const showArea = p.area !== lastArea;
                lastArea = p.area;
                const mine = myRates[p.name];
                return (
                  <FragmentRow key={p.id} header={showArea ? areaOf(p.area).label : null} color={areaOf(p.area).color} cols={isAdmin ? 5 : 4}>
                    <tr className={cn('border-b border-gray-50 dark:border-gray-700/50 [&>td]:px-4 [&>td]:py-1.5 sm:[&>td]:px-6', !p.active && 'opacity-50')}>
                      <td>
                        <span className="font-medium text-gray-900 dark:text-white">{p.name}</span>
                        {!p.active && <EyeOff className="ml-1.5 inline h-3.5 w-3.5 text-gray-400" aria-label="ausgeblendet" />}
                        {usage && <span className="ml-2 text-2xs text-gray-400">{usage[p.name] ? `${usage[p.name]}× genutzt` : 'ungenutzt'}</span>}
                        <span className="block text-2xs text-gray-400 md:hidden">{m.label}</span>
                      </td>
                      <td className="hidden text-xs text-gray-500 md:table-cell" title={m.hint}>
                        {m.label}
                        {p.calc_method === 'promille_sum' && <span className="tabular ml-1 text-gray-400">· max. {maxYearsFor(p.name)} J.</span>}
                      </td>
                      <td className="tabular text-right text-gray-600 dark:text-gray-300">{nf.format(p.default_rate)} {m.unit}</td>
                      <td className="text-right">
                        <div className="relative ml-auto w-28">
                          <input
                            inputMode="decimal"
                            aria-label={`Mein Satz ${p.name}`}
                            placeholder={nf.format(p.default_rate)}
                            value={drafts[p.name] ?? (mine !== undefined ? String(mine).replace('.', ',') : '')}
                            onChange={(e) => setDrafts((d) => ({ ...d, [p.name]: e.target.value }))}
                            onBlur={() => saveMine(p)}
                            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                            className={cn('input tabular h-8 py-0 pr-9 text-right', mine !== undefined && 'border-brand-400 font-semibold dark:border-brand-500')}
                          />
                          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">{m.unit}</span>
                        </div>
                      </td>
                      {isAdmin && (
                        <td className="whitespace-nowrap text-right">
                          <button type="button" onClick={() => toggleActive(p)} className="btn-icon p-1.5" title={p.active ? 'In der Auswahl ausblenden' : 'Wieder anzeigen'} aria-label={p.active ? `${p.name} ausblenden` : `${p.name} anzeigen`}>
                            {p.active ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                          <button type="button" onClick={() => { setMergeFrom(p); setMergeInto(''); }} className="btn-icon p-1.5" title="Mit anderem Produkt zusammenführen" aria-label={`${p.name} zusammenführen`}>
                            <GitMerge className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => openEdit(p)} className="btn-icon p-1.5" aria-label={`${p.name} bearbeiten`}>
                            <Pencil className="h-4 w-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  </FragmentRow>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={!!edit} onClose={() => setEdit(null)} title={edit?.product ? 'Produkt bearbeiten' : 'Produkt hinzufügen'} description={edit?.product ? 'Umbenennen ändert den Namen auch in allen Verträgen.' : 'Wird für das ganze Team in die Liste aufgenommen.'}>
        {edit && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Name" htmlFor="pe-name" className="sm:col-span-2">
                <input id="pe-name" autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className="input" />
              </Field>
              <Field label="Bereich" htmlFor="pe-area">
                <select
                  id="pe-area"
                  value={edit.area}
                  onChange={(e) => {
                    const a = areaOf(e.target.value);
                    setEdit({ ...edit, area: a.id, ...(edit.product ? {} : { calc_method: a.method, lv_factor: String(a.lv).replace('.', ',') }) });
                  }}
                  className="input"
                >
                  {AREAS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                </select>
              </Field>
              <Field label="Provision berechnen als" htmlFor="pe-method" hint={methodOf(edit.calc_method).hint}>
                <select id="pe-method" value={edit.calc_method} onChange={(e) => setEdit({ ...edit, calc_method: e.target.value as CalcMethod })} className="input">
                  {METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </Field>
              {isAdmin && (
                <Field label={`Team-Standard (${methodOf(edit.calc_method).unit})`} htmlFor="pe-rate">
                  <input id="pe-rate" inputMode="decimal" value={edit.default_rate} onChange={(e) => setEdit({ ...edit, default_rate: e.target.value })} className="input tabular" />
                </Field>
              )}
              {isAdmin && edit.calc_method === 'promille_sum' && (
                <Field label="Bewertungszeitraum (Jahre)" htmlFor="pe-years" hint={`Höchstens so viele Jahre Laufzeit zählen für Provision und Lebenswerte. Eine Änderung rechnet alle erfassten Verträge des Produkts neu. Standard: ${defaultMaxYears(edit.name.trim())}`}>
                  <input id="pe-years" inputMode="numeric" value={edit.max_years} onChange={(e) => setEdit({ ...edit, max_years: e.target.value })} className="input tabular" />
                </Field>
              )}
              {isAdmin && edit.calc_method === 'courtage_rate' && (
                <Field label="Versicherungsteuer (%)" htmlFor="pe-tax" hint="Für den Netto-Vorschlag aus dem Bruttobeitrag. Leer = 19 %. Bestehende Verträge ändern sich nicht.">
                  <input id="pe-tax" inputMode="decimal" placeholder="19" value={edit.tax} onChange={(e) => setEdit({ ...edit, tax: e.target.value })} className="input tabular" />
                </Field>
              )}
              {isAdmin && (
              <Field label="Faktor Lebenswerte" htmlFor="pe-lv">
                <input id="pe-lv" inputMode="decimal" value={edit.lv_factor} onChange={(e) => setEdit({ ...edit, lv_factor: e.target.value })} className="input tabular" />
              </Field>
              )}
              {isAdmin && (
              <Field label="Schließt Lücke" htmlFor="pe-gap" hint="z. B. Grundfähigkeit schließt die Lücke Arbeitskraft (BU)">
                <select id="pe-gap" value={edit.gap_group} onChange={(e) => setEdit({ ...edit, gap_group: e.target.value })} className="input">
                  <option value="">keine</option>
                  {Object.entries(GAP_GROUP_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </Field>
              )}
              <Field label="Suchbegriffe" htmlFor="pe-alias" hint="Weitere Wörter, unter denen man es findet">
                <input id="pe-alias" value={edit.aliases} onChange={(e) => setEdit({ ...edit, aliases: e.target.value })} className="input" />
              </Field>
            </div>
            {!isAdmin && <p className="text-xs text-gray-500">Team-Standard und Lebenswerte-Faktor kommen vom Bereich, ein Admin kann sie anpassen. Deinen eigenen Satz trägst du danach in der Liste ein.</p>}
            {edit.product && isAdmin && (
              <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                <input type="checkbox" checked={!edit.active} onChange={(e) => setEdit({ ...edit, active: !e.target.checked })} className="rounded" />
                In der Auswahl ausblenden (bestehende Verträge bleiben)
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEdit(null)}>Abbrechen</Button>
              <Button loading={saving} onClick={saveEdit}>{edit.product ? 'Speichern' : 'Anlegen'}</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={!!mergeFrom}
        onClose={() => setMergeFrom(null)}
        title="Produkte zusammenführen"
        description={mergeFrom ? `„${mergeFrom.name}“ wird gelöscht. Verträge, Bestandsverträge, Leads und eigene Sätze wandern zum gewählten Produkt.` : undefined}
      >
        <div className="space-y-4">
          <Field label="Zusammenführen in" htmlFor="pm-into" hint="Der alte Name bleibt als Suchbegriff erhalten.">
            <select id="pm-into" value={mergeInto} onChange={(e) => setMergeInto(e.target.value)} className="input">
              <option value="">Bitte wählen</option>
              {mergeCandidates.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {areaOf(p.area).label}{!p.active ? ' (ausgeblendet)' : ''}
                </option>
              ))}
            </select>
          </Field>
          {mergeFrom && usage && <p className="text-xs text-gray-500">Betroffen: {usage[mergeFrom.name] || 0} Einträge.</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setMergeFrom(null)}>Abbrechen</Button>
            <Button icon={GitMerge} disabled={!mergeInto} loading={saving} onClick={merge}>Zusammenführen</Button>
          </div>
        </div>
      </Modal>
      {recalc && user && (
        <RecalcPreview userId={user.id} myRates={myRates} product={recalc.product} quietIfEmpty={recalc.quiet} onClose={() => setRecalc(null)} onApplied={onEntriesChanged} />
      )}
    </section>
  );
};

/** Zeile mit optionaler Bereichs-Überschrift davor */
const FragmentRow = ({ header, color, cols, children }: { header: string | null; color: string; cols: number; children: React.ReactNode }) => (
  <>
    {header && (
      <tr className="bg-gray-50 dark:bg-gray-900/40">
        <td colSpan={cols} className="px-4 py-2 text-xs font-semibold text-gray-600 dark:text-gray-300 sm:px-6">
          <span className="mr-2 inline-block h-2 w-2 rounded-full align-middle" style={{ background: color }} />
          {header}
        </td>
      </tr>
    )}
    {children}
  </>
);
