// Anfragen von der Proximus-Website: speichert sie als Lead im Büro Manager,
// benachrichtigt die zuständige Person (Push) und verschickt zwei Mails über Resend:
// eine Bestätigung an den Kunden und eine Kopie ans Büro.
// Aufruf: POST /functions/v1/website-anfrage mit JSON { kind, data, website }  (website = Honigtopf, muss leer sein)
// Secrets: RESEND_API_KEY, MAIL_FROM (z. B. "Proximus <anfrage@eure-domain.de>"), optional WEBSITE_ORIGINS (Komma-Liste)
import { createClient } from 'npm:@supabase/supabase-js@2';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const RESEND_KEY = Deno.env.get('RESEND_API_KEY');
const MAIL_FROM = Deno.env.get('MAIL_FROM');
const ORIGINS = (Deno.env.get('WEBSITE_ORIGINS') || 'https://proximus-website.vercel.app,http://localhost:5173,http://localhost:4173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

type Kind = 'nachricht' | 'termin' | 'angebot' | 'schaden';
const KINDS: Record<Kind, { prefix: string; title: string; reply: string }> = {
  nachricht: { prefix: 'KT', title: 'Nachricht', reply: 'Unser Kundenservice beantwortet Ihre Nachricht in der Regel innerhalb eines Werktags.' },
  termin: { prefix: 'TE', title: 'Terminanfrage', reply: 'Wir bestätigen Ihren Wunschtermin oder melden uns mit einem Alternativvorschlag.' },
  angebot: { prefix: 'AN', title: 'Angebotsanfrage', reply: 'Wir erstellen Ihr individuelles Angebot und melden uns innerhalb von zwei Werktagen bei Ihnen.' },
  schaden: { prefix: 'SCH', title: 'Schadenmeldung', reply: 'Wir prüfen Ihre Angaben und melden uns innerhalb eines Werktags. Bitte bewahren Sie beschädigte Gegenstände und Belege bis zur Klärung auf.' },
};

// Lesbare Feldnamen für die Mails
const LABELS: Record<string, string> = {
  betreff: 'Anliegen', vsnr: 'Versicherungsscheinnummer', nachricht: 'Nachricht', art: 'Art', thema: 'Thema', plz: 'PLZ', datum: 'Datum',
  zeit: 'Uhrzeit', uhrzeit: 'Uhrzeit', hinweis: 'Hinweise', kunde: 'Kundenart', sparte: 'Versicherung', wohnflaeche: 'Wohnfläche (m²)',
  baujahr: 'Baujahr', hersteller: 'Fahrzeug', erstzulassung: 'Erstzulassung', sfKlasse: 'SF-Klasse', geburtsdatum: 'Geburtsdatum',
  beruf: 'Beruf', mitarbeiter: 'Mitarbeiter', branche: 'Branche', fahrzeuge: 'Fahrzeuge', umsatz: 'Umsatz', details: 'Details',
  schutz: 'Gewünschter Schutz', wohnsituation: 'Wohnsituation', anrede: 'Anrede', vorname: 'Vorname', nachname: 'Nachname', firma: 'Firma',
  strasse: 'Straße', ort: 'Ort', email: 'E-Mail', telefon: 'Telefon', kontaktweg: 'Kontakt per', erreichbar: 'Erreichbar',
  beschreibung: 'Hergang', hoehe: 'Geschätzte Höhe', polizei: 'Polizei', aktenzeichen: 'Aktenzeichen', personen: 'Personenschaden',
  kennzeichen: 'Kennzeichen', gegner: 'Beteiligte', dateien: 'Fotos/Belege', berater: 'Wunschberater',
};
const SKIP = new Set(['datenschutz', 'richtigkeit']);

// Berater, die auf der Website wählbar sind (gleiche Liste wie src/data/unternehmen.ts der Website).
// Welches Konto zu welchem Berater gehört, legen Admins in der Verwaltung fest (website_settings.berater).
const BERATER = new Set(['Zaamin Kaan', 'Jolie Zakel', 'Emma Mikula', 'Tim Wiesemann', 'Jannis Heitkamp']);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ORIGINS.includes(origin) ? origin : ORIGINS[0],
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
  Vary: 'Origin',
});
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors(origin) } });

const makeRef = (prefix: string) => `${prefix}-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

/** Erste vier Blöcke einer IPv6-Adresse, auch bei Kurzschreibweise mit "::" */
function v6Prefix(ip: string) {
  const [head, tail = ''] = ip.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const full = ip.includes('::') ? [...h, ...Array(Math.max(8 - h.length - t.length, 0)).fill('0'), ...t] : h;
  return full.slice(0, 4).map((b) => b.toLowerCase().replace(/^0+(?=.)/, '')).join(':');
}

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sendMail(to: string, subject: string, html: string, replyTo?: string) {
  if (!RESEND_KEY || !MAIL_FROM) return false;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!res.ok) console.error('Resend', res.status, await res.text());
  return res.ok;
}

const table = (data: Record<string, string>) =>
  `<table style="border-collapse:collapse;font-size:14px">${Object.entries(data)
    .map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#6e6e73;vertical-align:top">${esc(LABELS[k] || k)}</td><td style="padding:4px 0;white-space:pre-wrap">${esc(v)}</td></tr>`)
    .join('')}</table>`;

const layout = (body: string) =>
  `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#1d1d1f;max-width:560px;margin:0 auto;padding:24px">${body}</div>`;

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'Bitte per POST senden.' }, 405, origin);
  if (origin && !ORIGINS.includes(origin)) return json({ error: 'Nicht erlaubt.' }, 403, origin);

  let body: { kind?: string; data?: Record<string, unknown>; website?: string };
  try {
    const raw = await req.text();
    if (raw.length > 20_000) return json({ error: 'Anfrage ist zu groß.' }, 413, origin);
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Ungültige Anfrage.' }, 400, origin);
  }

  const kind = body.kind as Kind;
  if (!KINDS[kind]) return json({ error: 'Unbekannte Anfrage.' }, 400, origin);
  const meta = KINDS[kind];
  const reference = makeRef(meta.prefix);

  // Honigtopf ausgefüllt: so tun, als ob alles geklappt hat
  if (body.website) return json({ ok: true, reference }, 200, origin);

  // Nur Text, gekürzt, ohne leere Felder
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries(body.data || {})) {
    if (SKIP.has(k) || !/^[a-zA-Z]{1,30}$/.test(k)) continue;
    const s = typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
    if (s) data[k] = s.slice(0, k === 'nachricht' || k === 'beschreibung' || k === 'details' || k === 'hinweis' ? 4000 : 300);
  }
  const email = (data.email || '').toLowerCase();
  // eslint-disable-next-line no-control-regex
  const name = ([data.vorname, data.nachname].filter(Boolean).join(' ') || data.firma || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 120);
  // Nur bekannte Berater übernehmen, alles andere verwerfen
  const berater = kind === 'termin' && data.berater && BERATER.has(data.berater) ? data.berater : null;
  if (!berater) delete data.berater;
  if (!EMAIL.test(email) || !name) return json({ error: 'Bitte Name und gültige E-Mail-Adresse angeben.' }, 400, origin);

  // Spam-Bremse: Platz zuerst reservieren, dann zählen (gleichzeitige Anfragen können nicht durchrutschen).
  // IP setzt die Plattform selbst (Cloudflare vor Supabase überschreibt cf-connecting-ip;
  // ein vom Absender mitgeschickter cf-connecting-ip wird schon vorher mit 403 abgewiesen). X-Forwarded-For bewusst nicht.
  // Fehlt der Header, landen alle in einem gemeinsamen Topf (lieber zu streng als umgehbar).
  const ip = req.headers.get('cf-connecting-ip') || 'unbekannt';
  // IPv6: nach /64-Netz zählen, sonst könnte ein Anschluss mit vielen Adressen die Bremse umgehen
  const ipKey = ip.includes(':') ? `${v6Prefix(ip)}::/64` : ip;
  const ipHash = await sha256(`${ipKey}|website-anfrage`);
  const { data: slot, error: slotErr } = await supabase
    .from('website_requests')
    .insert({ kind, reference, email, ip_hash: ipHash, payload: data })
    .select('id')
    .single();
  if (slotErr || !slot) return json({ error: 'Ihre Anfrage konnte gerade nicht gespeichert werden. Bitte rufen Sie uns an.' }, 500, origin);
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const [{ count: byIp }, { count: byMail }, { count: total }] = await Promise.all([
    supabase.from('website_requests').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', hourAgo),
    supabase.from('website_requests').select('id', { count: 'exact', head: true }).ilike('email', email).gte('created_at', dayAgo),
    supabase.from('website_requests').select('id', { count: 'exact', head: true }).gte('created_at', hourAgo),
  ]);
  // Grenzen inklusive der eigenen Reservierung: 5 pro Stunde je Anschluss, 3 pro Tag je Adresse,
  // harte Obergrenze 500 pro Stunde insgesamt (Schutz der Datenbank, normale Kunden erreichen das nie)
  if ((byIp || 0) > 5 || (byMail || 0) > 3 || (total || 0) > 500) {
    await supabase.from('website_requests').delete().eq('id', slot.id);
    return json({ error: 'Zu viele Anfragen. Bitte versuchen Sie es später erneut oder rufen Sie uns an.' }, 429, origin);
  }
  // Ab 100 pro Stunde: Anfrage landet weiter als Lead, aber ohne Mails und Push,
  // damit weder fremde Postfächer noch Büro-Postfach und Handys geflutet werden
  const flood = (total || 0) > 100;

  const { data: settings } = await supabase.from('website_settings').select('lead_owner, office_email, berater').maybeSingle();

  // Beim Überschreiten der Grenze genau einmal warnen (Push und Büro-Postfach), statt still zu bleiben
  if ((total || 0) === 101) {
    const text = 'Über die Website kommen gerade ungewöhnlich viele Anfragen (über 100 in einer Stunde). Sie landen weiter als Leads, aber ohne Mails und Push. Bitte die Leads prüfen.';
    if (settings?.lead_owner) await supabase.from('notifications').insert({ user_id: settings.lead_owner, kind: 'info', title: 'Ungewöhnlich viele Website-Anfragen', body: text, link: '/leads' });
    if (settings?.office_email) await sendMail(settings.office_email, 'Ungewöhnlich viele Website-Anfragen', layout(`<p>${text}</p>`));
  }

  // Gewählter Berater mit zugeordnetem Konto bekommt den Termin selbst, sonst die eingestellte Person.
  // Zuordnung nur über die Admin-Einstellung, nie über den Anzeigenamen (den kann jeder selbst ändern).
  let owner = settings?.lead_owner ?? null;
  const mapped = berater ? (settings?.berater as Record<string, string> | null)?.[berater] : null;
  if (mapped) {
    const { data: person } = await supabase.from('profiles').select('id').eq('id', mapped).eq('is_approved', true).maybeSingle();
    if (person) owner = person.id;
  }

  // Lead für die zuständige Person anlegen
  const product = kind === 'angebot' ? data.sparte : kind === 'termin' ? data.thema : kind === 'schaden' ? `Schaden: ${data.art || ''}` : data.betreff;
  const notes = [`Über die Website: ${meta.title} ${reference}`, ...Object.entries(data).filter(([k]) => !['vorname', 'nachname', 'email', 'telefon'].includes(k)).map(([k, v]) => `${LABELS[k] || k}: ${v}`)].join('\n');
  let leadId: string | null = null;
  if (owner) {
    const { data: lead, error } = await supabase
      .from('leads')
      .insert({ user_id: owner, customer_name: name, email, phone: data.telefon || null, product: product?.slice(0, 120) || meta.title, availability: data.erreichbar || null, notes: notes.slice(0, 8000), status: 'new' })
      .select('id')
      .single();
    if (error) console.error('Lead', error.message);
    leadId = lead?.id ?? null;
    if (!flood) await supabase.from('notifications').insert({ user_id: owner, kind: 'info', title: berater ? `Neuer Termin für dich von der Website` : `Neue ${meta.title} von der Website`, body: `${name}${product ? ` · ${product}` : ''}`, link: '/leads' });
  }

  // Mails
  // Bestätigung an den Kunden: bewusst ohne eingegebene Texte (auch ohne Namen), damit sich das Formular
  // nicht missbrauchen lässt, um fremden Adressen beliebige Inhalte von unserer Domain zu schicken.
  // Einzige Ausnahme: der Beratername, und der stammt aus der festen Liste BERATER.
  const mailCustomer = !flood && await sendMail(
    email,
    `Ihre ${meta.title} ist eingegangen (${reference})`,
    layout(`<p>Guten Tag,</p><p>vielen Dank, wir haben Ihre ${esc(meta.title)} erhalten. ${esc(meta.reply)}${berater ? ` Ihr Berater ist ${esc(berater)}.` : ''}</p><p><strong>Ihre Vorgangsnummer: ${reference}</strong></p><p>Bei Rückfragen antworten Sie einfach auf diese E-Mail.</p><p style="margin-top:24px">Freundliche Grüße<br>Ihr Proximus-Team</p><p style="margin-top:24px;font-size:12px;color:#86868b">Sie haben diese Anfrage nicht gestellt? Dann können Sie diese E-Mail ignorieren.</p>`),
    settings?.office_email || undefined,
  );
  const mailOffice = settings?.office_email && !flood
    ? await sendMail(
        settings.office_email,
        `${meta.title} von der Website: ${name} (${reference})`,
        layout(`<p><strong>${esc(meta.title)}</strong> über die Website · ${reference}</p>${table(data)}<p style="margin-top:16px;color:#6e6e73">Liegt im Büro Manager unter Leads.</p>`),
        email,
      )
    : false;

  await supabase.from('website_requests').update({ lead_id: leadId, mail_customer: mailCustomer, mail_office: mailOffice }).eq('id', slot.id);

  return json({ ok: true, reference, mailed: mailCustomer }, 200, origin);
});
