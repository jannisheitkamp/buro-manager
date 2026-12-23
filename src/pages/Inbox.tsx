import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { Apple, Camera, Check, FileStack, FileText, FolderInput, ImageIcon, Inbox as InboxIcon, Share2, Smartphone, Trash2, Upload } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { openStoredFile } from '@/lib/storage';
import { Badge, Button, Card, EmptyState, Field, PageHeader } from '@/components/ui';
import { Modal } from '@/components/Modal';
import { DocumentScanner } from '@/components/scan/DocumentScanner';
import { CustomerPicker } from '@/components/customers/CustomerPicker';
import { useCustomerDirectory } from '@/components/customers/useCustomerDirectory';
import { DOC_KINDS } from '@/lib/contractDocuments';
import { assignInboxItem, CUSTOMER_DOC_KINDS, discardInboxItem, discardSharedFiles, downloadStored, importSharedFiles, pendingSharedFiles, uploadToInbox, type CustomerDocKind, type InboxItem } from '@/lib/documentInbox';
import { detectDocument, loadImage, pagesToPdf, renderPage, scanFileName } from '@/lib/scan';
import { cn } from '@/utils/cn';

const SOURCE: Record<InboxItem['source'], string> = { app: 'Hochgeladen', android: 'Geteilt', iphone: 'iPhone', scan: 'Scan' };
const isImage = (i: InboxItem) => (i.mime_type || '').startsWith('image/') && !/hei[cf]/.test(i.mime_type || '');
const size = (b: number | null) => (b == null ? '' : b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Eingang: geteilte und gescannte Dateien sammeln und Kunden zuordnen */
export function Inbox() {
  const userId = useStore((s) => s.user?.id);
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<InboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [scanning, setScanning] = useState(false);
  const [assigning, setAssigning] = useState<InboxItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('share_inbox').select('*').order('created_at', { ascending: false });
    const list = (data as InboxItem[]) || [];
    setItems(list);
    setLoading(false);
    const imgs = list.filter(isImage);
    if (imgs.length) {
      const { data: urls } = await supabase.storage.from('production_docs').createSignedUrls(imgs.map((i) => i.file_path), 600);
      const map: Record<string, string> = {};
      urls?.forEach((u, idx) => u.signedUrl && (map[imgs[idx].id] = u.signedUrl));
      setThumbs(map);
    }
  }, []);

  // Vom Android-Teilen-Menü übergebene Dateien erst nach Bestätigung hochladen
  // (so kann keine fremde Webseite unbemerkt Dateien in den Eingang schieben)
  useEffect(() => {
    if (!userId) return;
    pendingSharedFiles().then(setShared).catch(() => setShared([]));
    if (params.has('geteilt')) setParams({}, { replace: true });
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, load]);

  const acceptShared = async () => {
    if (!userId) return;
    setBusy(true);
    const n = await importSharedFiles(userId).catch(() => 0);
    setBusy(false);
    setShared(await pendingSharedFiles().catch(() => []));
    if (n) toast.success(n === 1 ? 'Geteilte Datei ist im Eingang' : `${n} geteilte Dateien sind im Eingang`);
    load();
  };

  const upload = async (files: FileList | null) => {
    if (!files?.length || !userId) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) await uploadToInbox(userId, f, 'app');
      load();
    } catch (e) {
      toast.error(`Upload fehlgeschlagen: ${(e as Error).message}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const discard = async (i: InboxItem) => {
    try {
      await discardInboxItem(i);
      setItems((p) => p.filter((x) => x.id !== i.id));
      setSelected((s) => {
        const n = new Set(s);
        n.delete(i.id);
        return n;
      });
    } catch {
      toast.error('Konnte nicht gelöscht werden.');
    }
  };

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  // Ausgewählte Fotos (z. B. per WhatsApp geschickte Seiten) zu einem sauberen PDF machen
  const chosen = items.filter((i) => selected.has(i.id) && isImage(i));
  const mergeToPdf = async () => {
    if (!userId || !chosen.length) return;
    setBusy(true);
    try {
      const ordered = [...chosen].sort((a, b) => a.created_at.localeCompare(b.created_at));
      const canvases = [];
      for (const i of ordered) {
        const source = await loadImage(await downloadStored(i.file_path));
        canvases.push(renderPage({ id: i.id, source, rotation: 0, crop: detectDocument(source), filter: 'scan' }));
      }
      const pdf = await pagesToPdf(canvases);
      await uploadToInbox(userId, new File([pdf], scanFileName('Zusammengefasst'), { type: 'application/pdf' }), 'scan');
      for (const i of ordered) await discardInboxItem(i);
      setSelected(new Set());
      toast.success(`${ordered.length} Fotos sind jetzt ein PDF`);
      load();
    } catch (e) {
      toast.error(`Zusammenfassen fehlgeschlagen: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Eingang"
        description="Gescannte und geteilte Dateien sammeln sich hier, bis du sie einem Kunden oder Vertrag zuordnest. Nur du siehst deinen Eingang."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button icon={Camera} onClick={() => setScanning(true)}>Scannen</Button>
            <Button variant="secondary" icon={Upload} loading={busy && !chosen.length} onClick={() => fileRef.current?.click()}>Hochladen</Button>
            <input ref={fileRef} type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={(e) => upload(e.target.files)} />
          </div>
        }
      />

      {shared.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm dark:border-amber-800 dark:bg-amber-900/20">
          <span className="min-w-0 text-amber-900 dark:text-amber-100">
            <b>{shared.length === 1 ? '1 geteilte Datei' : `${shared.length} geteilte Dateien`}</b> übernehmen? <span className="text-amber-800/80 dark:text-amber-200/80">{shared.slice(0, 3).join(', ')}{shared.length > 3 ? ' …' : ''}</span>
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={async () => { await discardSharedFiles(); setShared([]); }}>Verwerfen</Button>
            <Button size="sm" icon={Check} loading={busy} onClick={acceptShared}>Übernehmen</Button>
          </div>
        </div>
      )}

      {chosen.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm dark:border-brand-800 dark:bg-brand-900/30">
          <span className="font-medium text-brand-900 dark:text-brand-100">{chosen.length} {chosen.length === 1 ? 'Foto' : 'Fotos'} ausgewählt</span>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Auswahl aufheben</Button>
            <Button size="sm" icon={FileStack} loading={busy} onClick={mergeToPdf}>Als ein PDF zusammenfassen</Button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-500">Eingang wird geladen…</p>
      ) : items.length === 0 ? (
        <EmptyState icon={InboxIcon} title="Der Eingang ist leer" description="Scanne ein Dokument oder teile Fotos und PDFs vom Handy hierher." action={<Button icon={Camera} onClick={() => setScanning(true)}>Dokument scannen</Button>} />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((i) => (
            <li key={i.id}>
              <Card padded={false} className={cn('flex gap-3 p-3', selected.has(i.id) && 'ring-2 ring-brand-500')}>
                <button
                  type="button"
                  onClick={() => (isImage(i) ? toggle(i.id) : openStoredFile('production_docs', i.file_path))}
                  className="relative flex h-24 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100 dark:bg-gray-800"
                  aria-label={isImage(i) ? `${i.file_name} auswählen` : `${i.file_name} öffnen`}
                  aria-pressed={isImage(i) ? selected.has(i.id) : undefined}
                >
                  {isImage(i) && thumbs[i.id] ? (
                    <img src={thumbs[i.id]} alt="" className="h-full w-full object-cover" />
                  ) : isImage(i) ? (
                    <ImageIcon className="h-7 w-7 text-gray-400" />
                  ) : (
                    <FileText className="h-7 w-7 text-brand-600 dark:text-brand-300" />
                  )}
                  {selected.has(i.id) && (
                    <span className="absolute right-1 top-1 rounded-full bg-brand-600 p-0.5 text-white"><Check className="h-3.5 w-3.5" /></span>
                  )}
                </button>
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="truncate text-sm font-semibold text-gray-900 dark:text-white" title={i.file_name}>{i.file_name}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                    <Badge tone={i.source === 'scan' ? 'brand' : 'neutral'}>{SOURCE[i.source]}</Badge>
                    {format(new Date(i.created_at), 'dd.MM. HH:mm')}
                    {i.size_bytes ? ` · ${size(i.size_bytes)}` : ''}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-1.5 pt-2">
                    <Button size="sm" icon={FolderInput} onClick={() => setAssigning(i)}>Zuordnen</Button>
                    <Button size="sm" variant="secondary" onClick={() => openStoredFile('production_docs', i.file_path)}>Öffnen</Button>
                    <button type="button" className="btn-icon ml-auto p-1.5 hover:text-red-600" onClick={() => discard(i)} aria-label={`${i.file_name} löschen`} title="Löschen"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <WaysIn />

      <DocumentScanner open={scanning} onClose={() => setScanning(false)} target={null} onSaved={load} />
      <AssignModal item={assigning} userId={userId} onClose={() => setAssigning(null)} onDone={(id) => { setItems((p) => p.filter((x) => x.id !== id)); setAssigning(null); }} />
    </div>
  );
}

/** So kommen Dateien in den Eingang */
function WaysIn() {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      <Card className="text-sm">
        <p className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white"><Camera className="h-4 w-4 text-brand-600" /> Scannen</p>
        <p className="mt-1 text-gray-600 dark:text-gray-300">Blatt fotografieren, Rand und Schatten macht die App. Geht auch direkt in der Kundenakte und an jedem Vertrag.</p>
      </Card>
      <Card className="text-sm">
        <p className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white"><Smartphone className="h-4 w-4 text-brand-600" /> Android</p>
        <p className="mt-1 text-gray-600 dark:text-gray-300">App installieren, dann in WhatsApp, Mail oder Galerie auf <Share2 className="inline h-3.5 w-3.5" /> „Teilen“ und „Büro Manager“ wählen.</p>
      </Card>
      <Card className="text-sm">
        <p className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white"><Apple className="h-4 w-4 text-brand-600" /> iPhone</p>
        <p className="mt-1 text-gray-600 dark:text-gray-300">Einmal den Kurzbefehl einrichten, danach steht „Büro Manager“ im Teilen-Menü. <Link to="/profile#teilen" className="font-medium text-brand-700 hover:underline dark:text-brand-300">Anleitung im Profil</Link></p>
      </Card>
    </div>
  );
}

type EntryOption = { id: string; sub_category: string | null; policy_number: string | null; status: string };

function AssignModal({ item, userId, onClose, onDone }: { item: InboxItem | null; userId: string | undefined; onClose: () => void; onDone: (id: string) => void }) {
  const { customers } = useCustomerDirectory(!!item);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [entries, setEntries] = useState<EntryOption[]>([]);
  const [entryId, setEntryId] = useState('');
  const [kind, setKind] = useState<CustomerDocKind>('schriftverkehr');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setCustomerId(null);
    setEntryId('');
    setKind('schriftverkehr');
    setName(item.file_name);
  }, [item]);

  useEffect(() => {
    setEntryId('');
    if (!customerId) return setEntries([]);
    supabase
      .from('production_entries')
      .select('id, sub_category, policy_number, status')
      .eq('customer_id', customerId)
      .order('submission_date', { ascending: false })
      .then(({ data }) => setEntries((data as EntryOption[]) || []));
  }, [customerId]);

  const kinds = useMemo(() => (entryId ? DOC_KINDS : CUSTOMER_DOC_KINDS), [entryId]);
  useEffect(() => {
    if (entryId && !DOC_KINDS.some((k) => k.value === kind)) setKind('police');
  }, [entryId, kind]);

  const save = async () => {
    if (!item || !customerId || !userId) return;
    setSaving(true);
    try {
      await assignInboxItem(item, { customerId, entryId: entryId || null }, kind, name, userId);
      toast.success('Zugeordnet');
      onDone(item.id);
    } catch (e) {
      const msg = (e as Error).message;
      // Zugeordnet, nur das Entfernen aus dem Eingang schlug fehl: nicht als Fehlschlag melden
      toast.error(msg.startsWith('Zugeordnet') ? msg : `Zuordnen fehlgeschlagen: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={!!item} onClose={onClose} title="Datei zuordnen" description={item?.file_name} size="md">
      <div className="space-y-4">
        <Field label="Kunde" htmlFor="assign-customer">
          <CustomerPicker id="assign-customer" customers={customers} value={customerId} onChange={setCustomerId} />
        </Field>
        {customerId && (
          <Field label="Ablegen in" htmlFor="assign-where">
            <select id="assign-where" value={entryId} onChange={(e) => setEntryId(e.target.value)} className="input">
              <option value="">Kundenakte</option>
              {entries.map((e) => (
                <option key={e.id} value={e.id}>Vertrag: {e.sub_category || 'ohne Produkt'}{e.policy_number ? ` · ${e.policy_number}` : ''}{e.status === 'cancelled' ? ' (storniert)' : ''}</option>
              ))}
            </select>
          </Field>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Art" htmlFor="assign-kind">
            <select id="assign-kind" value={kind} onChange={(e) => setKind(e.target.value as CustomerDocKind)} className="input">
              {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </Field>
          <Field label="Name" htmlFor="assign-name">
            <input id="assign-name" value={name} onChange={(e) => setName(e.target.value)} className="input" />
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Abbrechen</Button>
          <Button onClick={save} loading={saving} disabled={!customerId} icon={FolderInput}>Zuordnen</Button>
        </div>
      </div>
    </Modal>
  );
}
