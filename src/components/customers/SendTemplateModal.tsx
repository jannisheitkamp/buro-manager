import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, format } from 'date-fns';
import { Check, FileDown, Mail, MessageCircle, PenLine, Sparkles } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Modal } from '@/components/Modal';
import { Button, Field, Segmented } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { CHANNELS, customerVars, messageLinks, missingVars, renderTemplate, type Channel, type Vars } from '@/lib/templates';
import { exportLettersPdf, type Sender } from '@/lib/letters';
import { cn } from '@/utils/cn';
import { seedStarterTemplates, useTemplates } from './useTemplates';
import { fullName, waNumber, type Customer } from './shared';

export type SendTarget = { customer: Customer; extra?: Vars };

/** Passende Vorlage vorwählen: die erste, die einen der Platzhalter dieses Anlasses nutzt */
const preferredTemplate = (templates: { id: string; subject: string | null; body: string }[], extra?: Vars) => {
  const keys = Object.keys(extra || {}).filter((k) => !['Scheinnummer'].includes(k));
  const fits = (t: { subject: string | null; body: string }) => keys.some((k) => `${t.subject || ''} ${t.body}`.toLowerCase().includes(`{${k.toLowerCase()}}`));
  return (keys.length && templates.find(fits)) || templates[0];
};

const SENDER_KEY = 'templates.sender';
const readSender = (fallback: string, address: string): Sender => {
  try {
    const s = JSON.parse(localStorage.getItem(SENDER_KEY) || 'null');
    if (s && typeof s.name === 'string') return { name: s.name, address: s.address || address, place: s.place || placeOf(address) };
  } catch {
    /* ohne gespeicherten Absender weiter */
  }
  return { name: fallback, address, place: placeOf(address) };
};

/** Ort aus einer Adresse wie „Lindenweg 56, 44135 Dortmund“ */
const placeOf = (address: string) => address.match(/\d{5}\s+([^,\n]+)/)?.[1]?.trim() || '';

/** Nachricht aus einer Vorlage an einen oder mehrere Kunden: WhatsApp, E-Mail oder Brief */
export function SendTemplateModal({ targets, onClose, onDone, onManage }: { targets: SendTarget[] | null; onClose: () => void; onDone?: () => void; /** Zur Vorlagen-Verwaltung wechseln */ onManage?: () => void }) {
  const n = targets?.length || 0;
  return (
    <Modal
      isOpen={n > 0}
      onClose={onClose}
      title={n > 1 ? `Nachricht an ${n} Kunden` : 'Nachricht senden'}
      description={n === 1 && targets ? fullName(targets[0].customer) : 'Pro Kunde ein Klick: WhatsApp oder Mail öffnet sich mit fertigem Text.'}
      size="2xl"
    >
      {targets && n > 0 && <SendForm targets={targets} onClose={onClose} onDone={onDone} onManage={onManage} />}
    </Modal>
  );
}

function SendForm({ targets, onClose, onDone, onManage }: { targets: SendTarget[]; onClose: () => void; onDone?: () => void; onManage?: () => void }) {
  const { user, profile } = useStore();
  const { templates, loading, reload } = useTemplates();
  const [seeding, setSeeding] = useState(false);
  const seed = async () => {
    if (!user) return;
    setSeeding(true);
    const ok = await seedStarterTemplates(user.id);
    setSeeding(false);
    if (!ok) toast.error('Beispielvorlagen konnten nicht angelegt werden.');
    else reload();
  };
  const [templateId, setTemplateId] = useState('');
  const [channel, setChannel] = useState<Channel>('whatsapp');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sender, setSender] = useState<Sender>(() => readSender(profile?.full_name || '', profile?.address || ''));
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // Nachhaken: Wiedervorlage, falls der Kunde nicht reagiert (erscheint wie andere Wiedervorlagen im Dashboard)
  const [followUp, setFollowUp] = useState(true);
  const [followDays, setFollowDays] = useState(7);
  const followed = useRef(new Set<string>());
  const series = targets.length > 1;
  const senderName = profile?.full_name || sender.name;

  // Erste Vorlage vorwählen, sobald geladen
  useEffect(() => {
    if (!templateId && templates.length) pick(preferredTemplate(templates, targets[0]?.extra).id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates]);

  const pick = (id: string) => {
    setTemplateId(id);
    const t = templates.find((x) => x.id === id);
    setSubject(t?.subject || '');
    setBody(t?.body || '');
  };
  const templateName = templates.find((t) => t.id === templateId)?.name || 'eigener Text';

  const rows = useMemo(
    () =>
      targets.map(({ customer: c, extra }) => {
        const vars = customerVars(c, senderName, extra, new Date(), profile?.booking_url);
        return {
          c,
          subject: renderTemplate(subject, vars),
          text: renderTemplate(body, vars),
          missing: missingVars(`${subject} ${body}`, vars),
          phone: waNumber(c.phone),
        };
      }),
    [targets, subject, body, senderName, profile?.booking_url],
  );

  /** Versand in der Kundenhistorie vermerken */
  const log = async (customers: Customer[], how: string) => {
    if (!user) return;
    const firstLine = (r: (typeof rows)[number]) => r.subject || r.text.split('\n').find((l) => l.trim())?.slice(0, 80) || '';
    const notes = customers.map((c) => {
      const r = rows.find((x) => x.c.id === c.id)!;
      return { customer_id: c.id, created_by: user.id, body: `${how} (Vorlage „${templateName}“): ${firstLine(r)}` };
    });
    const { error } = await supabase.from('customer_notes').insert(notes);
    if (error) toast.error('Versand konnte nicht in der Historie vermerkt werden.');
    // Pro Kunde höchstens eine Wiedervorlage, auch wenn per WhatsApp und Brief geschickt wird
    const fresh = followUp ? customers.filter((c) => !followed.current.has(c.id)) : [];
    if (fresh.length) {
      const due = format(addDays(new Date(), followDays), 'yyyy-MM-dd');
      const { error: fuError } = await supabase.from('call_logs').insert(
        fresh.map((c) => ({
          user_id: user.id,
          // Kundenbezug: nur sichtbar für mich und wer den Kunden sehen darf (RLS)
          customer_id: c.id,
          customer_name: [c.first_name, c.last_name].filter(Boolean).join(' '),
          phone_number: c.phone,
          call_time: new Date().toISOString(),
          reachability: 'nachricht',
          status: 'wiedervorlage',
          notes: `Nachhaken: ${how} am ${format(new Date(), 'dd.MM.')} (Vorlage „${templateName}“)`,
          follow_up_date: due,
          follow_up_time: '10:00',
        })),
      );
      if (fuError) toast.error('Wiedervorlage zum Nachhaken konnte nicht angelegt werden.');
      else fresh.forEach((c) => followed.current.add(c.id));
    }
    setSent((s) => new Set([...s, ...customers.map((c) => c.id)]));
    onDone?.();
  };

  const letters = async (list: typeof rows) => {
    const ok = list.filter((r) => r.c.address?.trim());
    if (!ok.length) return toast.error('Keiner der Kunden hat eine Adresse.');
    if (!sender.name.trim()) return toast.error('Bitte einen Absender eintragen.');
    setBusy(true);
    try {
      try {
        localStorage.setItem(SENDER_KEY, JSON.stringify(sender));
      } catch {
        /* Absender wird dann nur nicht gemerkt */
      }
      await exportLettersPdf(
        ok.map((r) => ({ recipientName: [r.c.first_name, r.c.last_name].filter(Boolean).join(' '), recipientAddress: r.c.address!, subject: r.subject, body: r.text })),
        sender,
        ok.length === 1 ? `Brief_${fullName(ok[0].c)}` : `Briefe_${templateName}`,
      );
      await log(ok.map((r) => r.c), 'Brief erstellt');
      if (ok.length < list.length) toast(`${list.length - ok.length} ohne Adresse übersprungen.`);
      else toast.success(ok.length === 1 ? 'Brief erstellt' : `${ok.length} Briefe erstellt`);
    } finally {
      setBusy(false);
    }
  };

  const noText = !body.trim();
  const reachable = rows.filter((r) => (channel === 'whatsapp' ? r.phone : channel === 'email' ? r.c.email : r.c.address?.trim()));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Vorlage" htmlFor="st-template">
          {loading ? (
            <div className="input text-gray-400">Lädt …</div>
          ) : templates.length ? (
            <select id="st-template" value={templateId} onChange={(e) => pick(e.target.value)} className="input">
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          ) : (
            <div className="rounded-xl border border-dashed border-gray-300 p-3 dark:border-gray-600">
              <p className="text-sm text-gray-600 dark:text-gray-300">Du hast noch keine Vorlagen. Übernimm die Beispiele oder schreib unten einfach einen eigenen Text.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" icon={Sparkles} loading={seeding} onClick={seed}>Beispielvorlagen übernehmen</Button>
                {onManage && <Button size="sm" variant="secondary" icon={PenLine} onClick={onManage}>Eigene Vorlage anlegen</Button>}
              </div>
            </div>
          )}
        </Field>
        <Segmented value={channel} onChange={setChannel} options={CHANNELS.map((c) => ({ value: c.id, label: c.label }))} />
      </div>

      {channel !== 'whatsapp' && <Field label="Betreff" htmlFor="st-subject"><input id="st-subject" type="text" value={subject} onChange={(e) => setSubject(e.target.value)} className="input" /></Field>}
      <Field label="Text" htmlFor="st-body" hint={series ? 'Änderungen gelten für alle. Platzhalter wie {Vorname} werden pro Kunde ersetzt.' : 'Platzhalter wie {Vorname} werden ersetzt.'}>
        <textarea id="st-body" rows={series ? 6 : 5} value={body} onChange={(e) => setBody(e.target.value)} className="input resize-y" />
      </Field>

      {channel === 'letter' && (
        <fieldset className="grid gap-3 rounded-xl bg-gray-50 p-3 dark:bg-gray-900/40 sm:grid-cols-3">
          <legend className="sr-only">Absender</legend>
          <Field label="Absender" htmlFor="st-sname"><input id="st-sname" type="text" value={sender.name} onChange={(e) => setSender({ ...sender, name: e.target.value })} className="input" /></Field>
          <Field label="Absender-Adresse" htmlFor="st-saddr"><input id="st-saddr" type="text" value={sender.address} onChange={(e) => setSender({ ...sender, address: e.target.value })} className="input" placeholder="Straße Nr., PLZ Ort" /></Field>
          <Field label="Ort für das Datum" htmlFor="st-splace"><input id="st-splace" type="text" value={sender.place} onChange={(e) => setSender({ ...sender, place: e.target.value })} className="input" /></Field>
        </fieldset>
      )}

      <label className="flex flex-wrap items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
        <input type="checkbox" checked={followUp} onChange={(e) => setFollowUp(e.target.checked)} className="rounded" />
        Nachhaken, falls keine Antwort kommt: Wiedervorlage in
        <select aria-label="Tage bis zur Wiedervorlage" value={followDays} onChange={(e) => setFollowDays(Number(e.target.value))} disabled={!followUp} className="input w-auto py-1 text-sm">
          {[3, 5, 7, 14].map((d) => <option key={d} value={d}>{d} Tagen</option>)}
        </select>
      </label>

      {!series ? (
        <SinglePreview row={rows[0]} channel={channel} disabled={noText} busy={busy} onLog={(how) => log([rows[0].c], how)} onLetter={() => letters(rows)} />
      ) : (
        <div className="rounded-xl border border-gray-100 dark:border-gray-700">
          <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-2.5 text-xs text-gray-500 dark:border-gray-700">
            <span>{reachable.length} von {rows.length} erreichbar per {CHANNELS.find((c) => c.id === channel)?.label} · {sent.size} erledigt</span>
            {channel === 'letter' && <Button size="sm" icon={FileDown} loading={busy} disabled={noText || !reachable.length} onClick={() => letters(rows)}>Alle Briefe als PDF</Button>}
          </div>
          <ul className="max-h-72 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-700/70">
            {rows.map((r) => (
              <li key={r.c.id} className={cn('flex items-center gap-3 px-4 py-2.5', sent.has(r.c.id) && 'bg-emerald-50/60 dark:bg-emerald-900/10')}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{fullName(r.c)}</p>
                  {r.missing.length > 0 && <p className="text-2xs text-amber-700 dark:text-amber-300">Ohne Wert: {r.missing.join(', ')}</p>}
                </div>
                {sent.has(r.c.id) ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"><Check className="h-3.5 w-3.5" /> erledigt</span>
                ) : channel === 'letter' ? (
                  <span className="text-xs text-gray-400">{r.c.address?.trim() ? 'im PDF' : 'keine Adresse'}</span>
                ) : (
                  <OpenButton row={r} channel={channel} disabled={noText} onOpen={(how) => log([r.c], how)} />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex justify-end">
        <Button variant="ghost" onClick={onClose}>{sent.size ? 'Fertig' : 'Schließen'}</Button>
      </div>
    </div>
  );
}

type Row = { c: Customer; subject: string; text: string; missing: string[]; phone: string | null };

/** WhatsApp- oder Mail-Link mit fertigem Text; Klick vermerkt den Versand */
function OpenButton({ row: r, channel, disabled, onOpen }: { row: Row; channel: 'whatsapp' | 'email'; disabled: boolean; onOpen: (how: string) => void }) {
  if (channel === 'whatsapp') {
    if (!r.phone) return <span className="text-xs text-gray-400">keine Nummer</span>;
    return (
      <a href={disabled ? undefined : messageLinks.wa(r.phone, r.text)} target="_blank" rel="noreferrer" aria-disabled={disabled} onClick={() => !disabled && onOpen('Per WhatsApp angeschrieben')} className={cn('btn-secondary btn-sm', disabled && 'pointer-events-none opacity-50')}>
        <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
      </a>
    );
  }
  if (!r.c.email) return <span className="text-xs text-gray-400">keine E-Mail</span>;
  return (
    <a href={disabled ? undefined : messageLinks.mail(r.c.email, r.subject, r.text)} aria-disabled={disabled} onClick={() => !disabled && onOpen('Per E-Mail angeschrieben')} className={cn('btn-secondary btn-sm', disabled && 'pointer-events-none opacity-50')}>
      <Mail className="h-3.5 w-3.5" /> E-Mail
    </a>
  );
}

function SinglePreview({ row: r, channel, disabled, busy, onLog, onLetter }: { row: Row; channel: Channel; disabled: boolean; busy: boolean; onLog: (how: string) => void; onLetter: () => void }) {
  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-gray-50 p-4 dark:bg-gray-900/40">
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">Vorschau</p>
        {channel !== 'whatsapp' && r.subject && <p className="mb-2 text-sm font-semibold text-gray-900 dark:text-white">{r.subject}</p>}
        <p className="whitespace-pre-line text-sm text-gray-700 dark:text-gray-200">{r.text || '–'}</p>
        {r.missing.length > 0 && <p className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">Für diesen Kunden ohne Wert: {r.missing.join(', ')}</p>}
      </div>
      <div className="flex justify-end">
        {channel === 'letter' ? (
          r.c.address?.trim() ? <Button icon={FileDown} loading={busy} disabled={disabled} onClick={onLetter}>Brief als PDF</Button> : <span className="text-sm text-gray-500">Für einen Brief fehlt die Adresse des Kunden.</span>
        ) : (
          <OpenButton row={r} channel={channel} disabled={disabled} onOpen={onLog} />
        )}
      </div>
    </div>
  );
}
