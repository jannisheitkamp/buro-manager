import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Crop as CropIcon, ImagePlus, RotateCw, ScanLine, Trash2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Modal } from '@/components/Modal';
import { Button, Field, Segmented } from '@/components/ui';
import { useStore } from '@/store/useStore';
import { detectDocument, loadImage, pagesToPdf, renderPage, rotate, scanFileName, type Crop, type ScanFilter, type ScanPage } from '@/lib/scan';
import { CUSTOMER_DOC_KINDS, saveScan, type CustomerDocKind, type Target } from '@/lib/documentInbox';
import { DOC_KINDS } from '@/lib/contractDocuments';
import { CropEditor } from './CropEditor';

type Page = ScanPage & { thumb: HTMLCanvasElement };

const shrink = (src: HTMLCanvasElement, max = 500) => {
  const s = Math.min(1, max / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.round(src.width * s);
  c.height = Math.round(src.height * s);
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return c;
};

/** Ausschnitt mitdrehen, wenn die Seite um 90° im Uhrzeigersinn gedreht wird */
const rotateCrop = (c: Crop): Crop => ({ x: 1 - (c.y + c.h), y: c.x, w: c.h, h: c.w });

/** Dokument mit der Handykamera scannen und als PDF ablegen */
export function DocumentScanner({
  open,
  onClose,
  target,
  targetLabel,
  defaultKind = 'sonstiges',
  defaultName = '',
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  /** null: in den Eingang */
  target: Target | null;
  targetLabel?: string;
  defaultKind?: CustomerDocKind;
  defaultName?: string;
  onSaved?: () => void;
}) {
  const userId = useStore((s) => s.user?.id);
  const [pages, setPages] = useState<Page[]>([]);
  const [filter, setFilter] = useState<ScanFilter>('scan');
  const [name, setName] = useState(defaultName);
  const [kind, setKind] = useState<CustomerDocKind>(defaultKind);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cropping, setCropping] = useState<string | null>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setPages([]);
    setName(defaultName);
    setKind(defaultKind);
    setCropping(null);
  }, [open, defaultName, defaultKind]);

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setLoading(true);
    const added: Page[] = [];
    for (const f of Array.from(files)) {
      try {
        const source = await loadImage(f);
        added.push({ id: crypto.randomUUID(), source, thumb: shrink(source), rotation: 0, crop: detectDocument(source), filter });
      } catch {
        toast.error(`${f.name || 'Bild'} lässt sich nicht öffnen.`);
      }
    }
    setPages((p) => [...p, ...added]);
    setLoading(false);
    if (camRef.current) camRef.current.value = '';
    if (galleryRef.current) galleryRef.current.value = '';
  };

  const update = (id: string, fn: (p: Page) => Page) => setPages((ps) => ps.map((p) => (p.id === id ? fn(p) : p)));

  // Vorschauen nur neu rechnen, wenn sich etwas ändert
  const previews = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of pages) m.set(p.id, renderPage({ ...p, source: p.thumb, filter }).toDataURL('image/jpeg', 0.7));
    return m;
  }, [pages, filter]);

  const save = async () => {
    if (!userId || !pages.length) return;
    setBusy(true);
    try {
      // kurz warten, damit der Ladezustand sichtbar wird, bevor die Rechnerei startet
      await new Promise((r) => setTimeout(r, 30));
      const pdf = await pagesToPdf(pages.map((p) => renderPage({ ...p, filter })));
      await saveScan(pdf, scanFileName(name || (target ? CUSTOMER_DOC_KINDS.find((k) => k.value === kind)?.label || 'Scan' : 'Scan')), userId, target, kind);
      toast.success(target ? 'Scan gespeichert' : 'Scan liegt im Eingang');
      onSaved?.();
      onClose();
    } catch (e) {
      toast.error(`Speichern fehlgeschlagen: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const croppingPage = pages.find((p) => p.id === cropping) || null;
  const kinds = target?.entryId ? DOC_KINDS : CUSTOMER_DOC_KINDS;

  return (
    <Modal isOpen={open} onClose={busy ? () => {} : onClose} title="Dokument scannen" description={targetLabel ? `Wird abgelegt bei: ${targetLabel}` : 'Landet im Eingang und kann dort einem Kunden zugeordnet werden.'} size="2xl">
      {croppingPage ? (
        <CropEditor
          image={rotate(croppingPage.thumb, croppingPage.rotation)}
          crop={croppingPage.crop}
          onCancel={() => setCropping(null)}
          onDone={(crop) => {
            update(croppingPage.id, (p) => ({ ...p, crop }));
            setCropping(null);
          }}
          onAuto={() => detectDocument(rotate(croppingPage.thumb, croppingPage.rotation))}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button icon={Camera} onClick={() => camRef.current?.click()} loading={loading}>
              {pages.length ? 'Weitere Seite' : 'Seite fotografieren'}
            </Button>
            <Button variant="secondary" icon={ImagePlus} onClick={() => galleryRef.current?.click()} disabled={loading}>Aus Fotos wählen</Button>
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => addFiles(e.target.files)} />
            <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
          </div>

          {pages.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-gray-200 px-6 py-10 text-center dark:border-gray-700">
              <ScanLine className="h-8 w-8 text-brand-600 dark:text-brand-300" />
              <p className="text-sm font-medium text-gray-800 dark:text-gray-100">Blatt auf einen dunklen Untergrund legen und von oben fotografieren.</p>
              <p className="text-xs text-gray-500">Der Rand wird automatisch erkannt, Schatten werden aufgehellt. Mehrere Seiten werden ein PDF.</p>
            </div>
          ) : (
            <>
              <Segmented
                value={filter}
                onChange={(v) => setFilter(v as ScanFilter)}
                options={[
                  { value: 'scan', label: 'Schwarz-Weiß' },
                  { value: 'color', label: 'Farbe' },
                  { value: 'original', label: 'Original' },
                ]}
              />
              <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {pages.map((p, i) => (
                  <li key={p.id} className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
                    <div className="flex aspect-[3/4] items-center justify-center bg-gray-100 p-2 dark:bg-gray-900">
                      <img src={previews.get(p.id)} alt={`Seite ${i + 1}`} className="max-h-full max-w-full shadow-sm" />
                    </div>
                    <div className="flex items-center justify-between px-2 py-1.5">
                      <span className="text-xs font-medium text-gray-500">Seite {i + 1}</span>
                      <span className="flex">
                        <button type="button" className="btn-icon p-1.5" onClick={() => setCropping(p.id)} aria-label={`Seite ${i + 1} zuschneiden`} title="Zuschneiden"><CropIcon className="h-4 w-4" /></button>
                        <button type="button" className="btn-icon p-1.5" onClick={() => update(p.id, (x) => ({ ...x, rotation: ((x.rotation + 90) % 360) as Page['rotation'], crop: rotateCrop(x.crop) }))} aria-label={`Seite ${i + 1} drehen`} title="Drehen"><RotateCw className="h-4 w-4" /></button>
                        <button type="button" className="btn-icon p-1.5 hover:text-red-600" onClick={() => setPages((ps) => ps.filter((x) => x.id !== p.id))} aria-label={`Seite ${i + 1} entfernen`} title="Entfernen"><Trash2 className="h-4 w-4" /></button>
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Name" htmlFor="scan-name" hint="Datum wird automatisch angehängt">
                  <input id="scan-name" value={name} onChange={(e) => setName(e.target.value)} className="input" placeholder="z. B. Kündigung Kfz" />
                </Field>
                {target && (
                  <Field label="Art" htmlFor="scan-kind">
                    <select id="scan-kind" value={kind} onChange={(e) => setKind(e.target.value as CustomerDocKind)} className="input">
                      {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                    </select>
                  </Field>
                )}
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 border-t border-gray-100 pt-3 dark:border-gray-700">
            <Button variant="ghost" onClick={onClose} disabled={busy}>Abbrechen</Button>
            <Button onClick={save} disabled={!pages.length} loading={busy}>
              {pages.length > 1 ? `${pages.length} Seiten als PDF speichern` : 'Als PDF speichern'}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

