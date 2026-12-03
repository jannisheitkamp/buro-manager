import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Loader2, ScanLine, Trash2, Upload } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { openStoredFile } from '@/lib/storage';
import { CUSTOMER_DOC_KINDS, customerKindLabel, deleteCustomerDocument, uploadCustomerDocument, type CustomerDocKind, type CustomerDocument } from '@/lib/documentInbox';
import { DocumentScanner } from '@/components/scan/DocumentScanner';

/** Dokumente direkt in der Kundenakte (ohne Vertrag): ansehen, hochladen, scannen */
export function CustomerDocuments({ customerId, customerName, canEdit }: { customerId: string; customerName: string; canEdit: boolean }) {
  const { user, profile } = useStore();
  const isAdmin = profile?.roles?.includes('admin');
  const [docs, setDocs] = useState<CustomerDocument[]>([]);
  const [kind, setKind] = useState<CustomerDocKind>('schriftverkehr');
  const [uploading, setUploading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('customer_documents').select('*').eq('customer_id', customerId).order('created_at', { ascending: false });
    setDocs((data as CustomerDocument[]) || []);
  }, [customerId]);

  useEffect(() => {
    load();
  }, [load]);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length || !user) return;
    setUploading(true);
    try {
      for (const f of Array.from(files)) await uploadCustomerDocument(customerId, user.id, f, kind);
      toast.success(files.length === 1 ? 'Dokument hochgeladen' : `${files.length} Dokumente hochgeladen`);
      load();
    } catch (e) {
      toast.error(`Upload fehlgeschlagen: ${(e as Error).message}`);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const remove = async (d: CustomerDocument) => {
    try {
      await deleteCustomerDocument(d);
      setDocs((prev) => prev.filter((x) => x.id !== d.id));
    } catch {
      toast.error('Dokument konnte nicht gelöscht werden.');
    }
  };

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-gray-500">Dokumente in der Akte</p>
        {canEdit && (
          <div className="flex items-center gap-2">
            <select value={kind} onChange={(e) => setKind(e.target.value as CustomerDocKind)} className="input h-8 w-auto py-0 text-xs" aria-label="Art des Dokuments">
              {CUSTOMER_DOC_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
            <button type="button" onClick={() => setScanning(true)} className="btn-secondary btn-sm"><ScanLine className="h-3.5 w-3.5" />Scannen</button>
            <button type="button" onClick={() => inputRef.current?.click()} disabled={uploading} className="btn-secondary btn-sm">
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              Hochladen
            </button>
            <input ref={inputRef} type="file" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
          </div>
        )}
      </div>
      {docs.length === 0 ? (
        <p className="text-xs text-gray-400">Noch keine Dokumente. Verträge haben ihre eigenen Unterlagen beim Symbol in der Vertragsliste.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {docs.map((d) => (
            <li key={d.id} className="inline-flex items-center rounded-lg border border-gray-200 bg-white text-xs dark:border-gray-700 dark:bg-gray-800">
              <button type="button" onClick={() => openStoredFile('production_docs', d.file_path)} className="inline-flex items-center gap-1.5 py-1 pl-2 pr-1.5 hover:text-brand-700 dark:hover:text-brand-300" title={d.file_name}>
                <FileText className="h-3.5 w-3.5 text-brand-600 dark:text-brand-300" />
                <span className="font-semibold">{customerKindLabel(d.kind)}</span>
                <span className="max-w-[12rem] truncate text-gray-500">{d.file_name}</span>
              </button>
              {(d.uploaded_by === user?.id || isAdmin) && (
                <button type="button" onClick={() => remove(d)} className="rounded-r-lg px-1.5 py-1 text-gray-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30" aria-label={`${d.file_name} löschen`}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <DocumentScanner open={scanning} onClose={() => setScanning(false)} target={{ customerId }} targetLabel={customerName} defaultKind={kind} onSaved={load} />
    </div>
  );
}
