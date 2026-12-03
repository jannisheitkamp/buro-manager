import { useRef, useState } from 'react';
import { format } from 'date-fns';
import { AlertTriangle, Check, IdCard, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Button } from '@/components/ui';
import { parseIdText, type IdData } from '@/lib/idCard';
import { detectDocument, loadImage, renderPage } from '@/lib/scan';

export type IdFields = { last_name?: string; first_name?: string; birth_date?: string; address?: string };
type Key = keyof IdFields;

const LABEL: Record<Key, string> = { last_name: 'Nachname', first_name: 'Vorname', birth_date: 'Geburtstag', address: 'Adresse' };

/** Ausweis fotografieren und Name, Geburtstag und Adresse ins Formular übernehmen. Läuft komplett auf dem Gerät. */
export function IdScan({ current, onApply }: { current: Record<Key, string>; onApply: (f: IdFields) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [result, setResult] = useState<{ data: IdData; values: IdFields } | null>(null);
  const [chosen, setChosen] = useState<Set<Key>>(new Set());

  const read = async (file: File | undefined) => {
    if (!file) return;
    setResult(null);
    setStatus('Bild wird vorbereitet…');
    try {
      const source = await loadImage(file);
      const page = renderPage({ id: 'id', source, rotation: 0, crop: detectDocument(source), filter: 'scan' });
      setStatus('Texterkennung wird geladen (beim ersten Mal einige Sekunden)…');
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('deu', 1, {
        logger: (m) => {
          if (m.status === 'recognizing text') setStatus(`Ausweis wird gelesen… ${Math.round(m.progress * 100)} %`);
        },
      });
      try {
        const full = await worker.recognize(page);
        // Maschinenlesbare Zeilen stehen unten: dort nur MRZ-Zeichen zulassen, das ist deutlich genauer
        await worker.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<' });
        const top = Math.round(page.height * 0.55);
        const mrz = await worker.recognize(page, { rectangle: { left: 0, top, width: page.width, height: page.height - top } });
        const data = parseIdText(mrz.data.text, full.data.text);
        const values: IdFields = {};
        if (data.lastName) values.last_name = data.lastName;
        if (data.firstName) values.first_name = data.firstName;
        if (data.birthDate) values.birth_date = data.birthDate;
        if (data.address) values.address = data.address;
        if (!Object.keys(values).length) {
          toast.error('Nichts erkannt. Bitte die Rückseite gerade und ohne Spiegelung fotografieren.');
        } else {
          setResult({ data, values });
          // Vorauswahl: alles, was neu ist oder ein leeres Feld füllt
          setChosen(new Set((Object.keys(values) as Key[]).filter((k) => values[k] !== current[k])));
        }
      } finally {
        await worker.terminate();
      }
    } catch (e) {
      toast.error(`Ausweis konnte nicht gelesen werden: ${(e as Error).message}`);
    } finally {
      setStatus(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const toggle = (k: Key) =>
    setChosen((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const apply = () => {
    if (!result) return;
    const f: IdFields = {};
    for (const k of chosen) f[k] = result.values[k];
    onApply(f);
    setResult(null);
    toast.success('Vom Ausweis übernommen');
  };

  const show = (k: Key, v: string) => (k === 'birth_date' ? format(new Date(`${v}T00:00:00`), 'dd.MM.yyyy') : v);
  const expired = result?.data.expiry && result.data.expiry < new Date().toISOString().slice(0, 10);
  const umlaut = result && /ae|oe|ue/i.test(`${result.values.last_name || ''} ${result.values.first_name || ''}`);

  return (
    <div className="sm:col-span-2">
      {!result && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-brand-200 bg-brand-50/50 px-3 py-2.5 dark:border-brand-800 dark:bg-brand-900/20">
          <Button type="button" size="sm" variant="secondary" icon={IdCard} loading={!!status} onClick={() => inputRef.current?.click()}>
            Ausweis scannen
          </Button>
          <span className="text-xs text-gray-600 dark:text-gray-300">{status || 'Rückseite des Personalausweises oder Passseite fotografieren. Das Foto wird nicht gespeichert.'}</span>
          <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => read(e.target.files?.[0])} />
        </div>
      )}
      {result && (
        <div className="rounded-xl border border-brand-200 bg-white p-3 dark:border-brand-800 dark:bg-gray-800">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-gray-900 dark:text-white">Vom Ausweis erkannt</p>
            <button type="button" className="btn-icon p-1" onClick={() => setResult(null)} aria-label="Verwerfen"><X className="h-4 w-4" /></button>
          </div>
          <ul className="space-y-1.5">
            {(Object.keys(result.values) as Key[]).map((k) => (
              <li key={k}>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-0.5 rounded" checked={chosen.has(k)} onChange={() => toggle(k)} />
                  <span className="w-24 shrink-0 text-gray-500">{LABEL[k]}</span>
                  <span className="font-medium text-gray-900 dark:text-white">
                    {show(k, result.values[k]!)}
                    {current[k] && current[k] !== result.values[k] && <span className="block text-xs font-normal text-gray-400">bisher: {show(k, current[k])}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {(!result.data.verified || umlaut || expired) && (
            <div className="mt-2 space-y-0.5 text-xs text-amber-700 dark:text-amber-300">
              {!result.data.verified && result.values.birth_date && <p className="flex gap-1.5"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />Prüfziffer passt nicht. Bitte Geburtstag kontrollieren.</p>}
              {umlaut && <p className="flex gap-1.5"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />Im Ausweis stehen Umlaute als AE, OE, UE. Bitte Schreibweise prüfen.</p>}
              {expired && <p className="flex gap-1.5"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />Der Ausweis ist abgelaufen ({format(new Date(`${result.data.expiry}T00:00:00`), 'dd.MM.yyyy')}).</p>}
            </div>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => inputRef.current?.click()}>Neu scannen</Button>
            <Button type="button" size="sm" icon={Check} disabled={!chosen.size} onClick={apply}>Übernehmen</Button>
          </div>
          <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => read(e.target.files?.[0])} />
        </div>
      )}
    </div>
  );
}
