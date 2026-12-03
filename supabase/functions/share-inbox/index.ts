// Teilen vom iPhone: Ein Apple-Kurzbefehl schickt Fotos und PDFs hierher, sie landen im persönlichen Eingang.
// Aufruf: POST /functions/v1/share-inbox?token=<persönlicher Schlüssel>
// Body: multipart/form-data (beliebige Datei-Felder) oder die Datei direkt (dann ?name=<Dateiname>).
import { createClient } from 'npm:@supabase/supabase-js@2';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FILE = 25 * 1024 * 1024;
const MAX_FILES = 10;
const ALLOWED = /^(image\/|application\/pdf$)/;
const EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/heif': 'heif', 'image/webp': 'webp', 'image/gif': 'gif' };

const text = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

// Dateinamen kurz und ohne Steuerzeichen speichern
const cleanName = (name: string) =>
  // eslint-disable-next-line no-control-regex
  name.replace(/[\u0000-\u001f\u007f/\\]/g, '').trim().slice(0, 120) || 'Datei';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return text('Bitte per POST senden.', 405);
  const url = new URL(req.url);
  const token = req.headers.get('x-share-token') || url.searchParams.get('token') || '';
  if (!UUID.test(token)) return text('Schlüssel fehlt oder ist ungültig.', 401);

  const { data: owner } = await supabase.from('share_tokens').select('user_id, profiles!inner(is_approved)').eq('token', token).maybeSingle();
  const approved = (owner?.profiles as { is_approved?: boolean | null } | null)?.is_approved;
  if (!owner || approved !== true) return text('Schlüssel ist ungültig. Bitte im Profil einen neuen erstellen.', 401);

  // Dateien einsammeln
  const files: { name: string; type: string; data: Blob }[] = [];
  const type = req.headers.get('content-type') || '';
  if (type.startsWith('multipart/form-data')) {
    const form = await req.formData();
    for (const value of form.values()) {
      if (value instanceof File && value.size > 0) files.push({ name: value.name, type: value.type || 'application/octet-stream', data: value });
    }
  } else {
    const data = await req.blob();
    if (data.size > 0) files.push({ name: url.searchParams.get('name') || 'Geteilt', type: type.split(';')[0] || 'application/octet-stream', data });
  }
  if (!files.length) return text('Keine Datei empfangen.', 400);
  if (files.length > MAX_FILES) return text(`Höchstens ${MAX_FILES} Dateien auf einmal.`, 413);

  let saved = 0;
  const skipped: string[] = [];
  for (const f of files) {
    const mime = f.type.toLowerCase();
    if (!ALLOWED.test(mime) || f.data.size > MAX_FILE) {
      skipped.push(f.name);
      continue;
    }
    const name = cleanName(f.name);
    const ext = EXT[mime] || name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
    const fileName = /\.[a-z0-9]{2,5}$/i.test(name) ? name : `${name}.${ext}`;
    const path = `${owner.user_id}/eingang/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabase.storage.from('production_docs').upload(path, f.data, { contentType: mime });
    if (upErr) {
      skipped.push(f.name);
      continue;
    }
    const { error } = await supabase.from('share_inbox').insert({ user_id: owner.user_id, file_path: path, file_name: fileName, mime_type: mime, size_bytes: f.data.size, source: 'iphone' });
    if (error) {
      await supabase.storage.from('production_docs').remove([path]);
      skipped.push(f.name);
      continue;
    }
    saved++;
  }

  if (!saved) return text('Nichts gespeichert. Erlaubt sind Fotos und PDFs bis 25 MB.', 415);
  const msg = saved === 1 ? '1 Datei liegt im Büro-Manager-Eingang.' : `${saved} Dateien liegen im Büro-Manager-Eingang.`;
  return text(skipped.length ? `${msg} Übersprungen: ${skipped.length}.` : msg);
});
