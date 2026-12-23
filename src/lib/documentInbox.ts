// Kundendokumente und Eingang (geteilte oder gescannte Dateien, noch ohne Kunde)
import { supabase } from '@/lib/supabase';
import { uploadContractDocument, type DocKind } from '@/lib/contractDocuments';

const BUCKET = 'production_docs';

export type CustomerDocKind = DocKind | 'ausweis' | 'schriftverkehr';
export const CUSTOMER_DOC_KINDS: { value: CustomerDocKind; label: string }[] = [
  { value: 'schriftverkehr', label: 'Schriftverkehr' },
  { value: 'police', label: 'Police' },
  { value: 'antrag', label: 'Antrag' },
  { value: 'beratung', label: 'Beratungsprotokoll' },
  { value: 'ausweis', label: 'Ausweis' },
  { value: 'sonstiges', label: 'Sonstiges' },
];
export const customerKindLabel = (k: string) => CUSTOMER_DOC_KINDS.find((d) => d.value === k)?.label || k;
/** Verträge kennen nur einen Teil der Arten */
export const isContractKind = (k: CustomerDocKind): k is DocKind => ['police', 'antrag', 'beratung', 'sonstiges'].includes(k);

export type CustomerDocument = { id: string; customer_id: string; file_path: string; file_name: string; kind: CustomerDocKind; uploaded_by: string; created_at: string };
export type InboxItem = { id: string; user_id: string; file_path: string; file_name: string; mime_type: string | null; size_bytes: number | null; source: 'app' | 'android' | 'iphone' | 'scan'; created_at: string };

const extOf = (f: { name: string; type: string }) => {
  const fromName = f.name.includes('.') ? f.name.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) : '';
  return fromName || (f.type === 'application/pdf' ? 'pdf' : f.type.startsWith('image/') ? f.type.slice(6).replace('jpeg', 'jpg') : 'bin');
};

async function put(userId: string, file: Blob & { name: string }, folder = '') {
  const path = `${userId}/${folder}${crypto.randomUUID()}.${extOf(file)}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined });
  if (error) throw error;
  return path;
}

export async function uploadCustomerDocument(customerId: string, userId: string, file: Blob & { name: string }, kind: CustomerDocKind) {
  const path = await put(userId, file);
  const { error } = await supabase.from('customer_documents').insert({ customer_id: customerId, file_path: path, file_name: file.name, kind, uploaded_by: userId });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw error;
  }
}

export async function deleteCustomerDocument(d: CustomerDocument) {
  const { error } = await supabase.from('customer_documents').delete().eq('id', d.id);
  if (error) throw error;
  await supabase.storage.from(BUCKET).remove([d.file_path]);
}

export async function uploadToInbox(userId: string, file: Blob & { name: string }, source: InboxItem['source']) {
  const path = await put(userId, file, 'eingang/');
  const { error } = await supabase.from('share_inbox').insert({ user_id: userId, file_path: path, file_name: file.name, mime_type: file.type || null, size_bytes: file.size, source });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw error;
  }
}

export type Target = { customerId: string; entryId?: string | null };

/** Datei aus dem Eingang einem Kunden oder Vertrag zuordnen. Die Datei bleibt, wo sie ist. */
export async function assignInboxItem(item: InboxItem, target: Target, kind: CustomerDocKind, fileName: string, userId: string) {
  const name = fileName.trim() || item.file_name;
  const table = target.entryId ? 'contract_documents' : 'customer_documents';
  const { data, error } = target.entryId
    ? await supabase.from('contract_documents').insert({ entry_id: target.entryId, file_path: item.file_path, file_name: name, kind: isContractKind(kind) ? kind : 'sonstiges', uploaded_by: userId }).select('id').single()
    : await supabase.from('customer_documents').insert({ customer_id: target.customerId, file_path: item.file_path, file_name: name, kind, uploaded_by: userId }).select('id').single();
  if (error) throw error;
  const { error: delError } = await supabase.from('share_inbox').delete().eq('id', item.id);
  if (delError) {
    // Zuordnung zurücknehmen: sonst zeigten Eingang und Dokument auf dieselbe Datei,
    // und „Verwerfen“ im Eingang würde die Datei des Dokuments löschen
    const { error: undoError } = await supabase.from(table).delete().eq('id', data.id);
    throw new Error(undoError
      ? 'Zugeordnet, aber nicht aus dem Eingang entfernt. Den Eintrag im Eingang bitte nicht verwerfen, sondern melden.'
      : 'Konnte nicht aus dem Eingang entfernt werden, die Zuordnung wurde zurückgenommen. Bitte erneut versuchen.');
  }
}

export async function discardInboxItem(item: InboxItem) {
  const { error } = await supabase.from('share_inbox').delete().eq('id', item.id);
  if (error) throw error;
  await supabase.storage.from(BUCKET).remove([item.file_path]);
}

/** Scan direkt ablegen: beim Kunden, am Vertrag oder im Eingang */
export async function saveScan(pdf: Blob, fileName: string, userId: string, target: Target | null, kind: CustomerDocKind) {
  const file = new File([pdf], fileName, { type: 'application/pdf' });
  if (!target) return uploadToInbox(userId, file, 'scan');
  if (target.entryId) return uploadContractDocument(target.entryId, userId, file, isContractKind(kind) ? kind : 'sonstiges');
  return uploadCustomerDocument(target.customerId, userId, file, kind);
}

export async function downloadStored(path: string): Promise<Blob> {
  const { data, error } = await supabase.storage.from(BUCKET).download(path);
  if (error || !data) throw error || new Error('Datei nicht gefunden');
  return data;
}

export const SHARE_CACHE = 'share-target';

/** Wartende geteilte Dateien (nur Namen), zum Bestätigen vor dem Hochladen */
export async function pendingSharedFiles(): Promise<string[]> {
  if (typeof caches === 'undefined') return [];
  const cache = await caches.open(SHARE_CACHE);
  const names: string[] = [];
  for (const req of await cache.keys()) {
    const res = await cache.match(req);
    if (res) names.push(decodeURIComponent(res.headers.get('x-file-name') || 'Geteilt'));
  }
  return names;
}

export async function discardSharedFiles() {
  if (typeof caches !== 'undefined') await caches.delete(SHARE_CACHE);
}

/** Über das Android-Teilen-Menü empfangene Dateien (vom Service Worker zwischengelegt) in den Eingang laden */
export async function importSharedFiles(userId: string): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  const cache = await caches.open(SHARE_CACHE);
  const keys = await cache.keys();
  let n = 0;
  for (const req of keys) {
    const res = await cache.match(req);
    if (!res) continue;
    const blob = await res.blob();
    const name = decodeURIComponent(res.headers.get('x-file-name') || 'Geteilt');
    try {
      await uploadToInbox(userId, new File([blob], name, { type: blob.type || res.headers.get('content-type') || '' }), 'android');
      await cache.delete(req);
      n++;
    } catch {
      // bleibt im Zwischenspeicher und wird beim nächsten Öffnen erneut versucht
    }
  }
  return n;
}
