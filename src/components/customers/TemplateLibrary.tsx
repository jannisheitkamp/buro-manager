import { useRef, useState } from 'react';
import { useTemplates } from './useTemplates';
import { FileText, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Modal } from '@/components/Modal';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Button, EmptyState, Field, Spinner } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { customerVars, PLACEHOLDERS, renderTemplate, STARTER_TEMPLATES, unknownVars, type Template } from '@/lib/templates';

const EXAMPLE = { first_name: 'Greta', last_name: 'Roth', contact_person: null };
const EXAMPLE_EXTRA = { Lücke: 'Hausratversicherung und Unfallversicherung', Vertrag: 'Kfz-Versicherung', Versicherer: 'Nürnberger Versicherung', Scheinnummer: 'KF-4711', Ablauf: '01.01.2027', Frist: '30.11.2026' };

/** Vorlagen-Bibliothek: eigene Vorlagen anlegen, bearbeiten, löschen */
export function TemplateLibrary() {
  const { user, profile } = useStore();
  const { templates, loading, reload } = useTemplates();
  const [editing, setEditing] = useState<Template | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Template | null>(null);
  const [seeding, setSeeding] = useState(false);

  const seed = async () => {
    if (!user) return;
    setSeeding(true);
    const { error } = await supabase.from('message_templates').insert(STARTER_TEMPLATES.map((t) => ({ ...t, owner: user.id })));
    setSeeding(false);
    if (error) toast.error('Startvorlagen konnten nicht angelegt werden.');
    else reload();
  };

  const remove = async () => {
    if (!deleting) return;
    const { error } = await supabase.from('message_templates').delete().eq('id', deleting.id);
    setDeleting(null);
    if (error) toast.error('Vorlage konnte nicht gelöscht werden.');
    else reload();
  };

  if (loading) return <div className="flex justify-center py-12"><Spinner /></div>;

  return (
    <div>
      <div className="flex flex-col gap-2 border-b border-gray-100 px-4 py-3 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="text-sm text-gray-500">Deine persönlichen Texte für WhatsApp, E-Mail und Briefe. Nur du siehst sie.</p>
        <Button size="sm" icon={Plus} onClick={() => setEditing('new')}>Neue Vorlage</Button>
      </div>

      {templates.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Noch keine Vorlagen"
          description="Lege eigene Texte an oder starte mit drei Beispielen: Lücke ansprechen, Vertrag läuft ab und Jahresgespräch."
          action={<Button icon={Sparkles} loading={seeding} onClick={seed}>Beispielvorlagen übernehmen</Button>}
        />
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-700/70">
          {templates.map((t) => (
            <li key={t.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-6">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-gray-900 dark:text-white">{t.name}</p>
                {t.subject && <p className="truncate text-xs font-medium text-gray-600 dark:text-gray-300">Betreff: {t.subject}</p>}
                <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-xs text-gray-500">{t.body}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button type="button" className="btn-icon p-1.5" onClick={() => setEditing(t)} aria-label={`${t.name} bearbeiten`} title="Bearbeiten"><Pencil className="h-4 w-4" /></button>
                <button type="button" className="btn-icon p-1.5" onClick={() => setDeleting(t)} aria-label={`${t.name} löschen`} title="Löschen"><Trash2 className="h-4 w-4" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <TemplateFormModal
        editing={editing}
        sender={profile?.full_name || null}
        bookingUrl={profile?.booking_url || null}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          reload();
        }}
      />
      <ConfirmModal
        isOpen={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        title="Vorlage löschen?"
        message={deleting ? `„${deleting.name}“ wird endgültig gelöscht.` : ''}
        confirmText="Löschen"
        isDestructive
      />
    </div>
  );
}

function TemplateFormModal({ editing, sender, bookingUrl, onClose, onSaved }: { editing: Template | 'new' | null; sender: string | null; bookingUrl: string | null; onClose: () => void; onSaved: () => void }) {
  return (
    <Modal isOpen={!!editing} onClose={onClose} title={editing === 'new' ? 'Neue Vorlage' : 'Vorlage bearbeiten'} size="2xl">
      {editing && <TemplateForm key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? null : editing} sender={sender} bookingUrl={bookingUrl} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function TemplateForm({ initial, sender, bookingUrl, onClose, onSaved }: { initial: Template | null; sender: string | null; bookingUrl: string | null; onClose: () => void; onSaved: () => void }) {
  const { user } = useStore();
  const [name, setName] = useState(initial?.name || '');
  const [subject, setSubject] = useState(initial?.subject || '');
  const [body, setBody] = useState(initial?.body || '');
  const [saving, setSaving] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // Platzhalter an der Cursorposition einfügen
  const insert = (key: string) => {
    const el = bodyRef.current;
    const token = `{${key}}`;
    if (!el) return setBody((b) => b + token);
    const { selectionStart: s, selectionEnd: e } = el;
    const next = body.slice(0, s) + token + body.slice(e);
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + token.length, s + token.length);
    });
  };

  const unknown = unknownVars(`${subject} ${body}`);
  const vars = customerVars(EXAMPLE, sender || 'Dein Name', EXAMPLE_EXTRA, new Date(), bookingUrl);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!name.trim() || !body.trim()) return toast.error('Bitte Name und Text eintragen.');
    setSaving(true);
    const row = { name: name.trim(), subject: subject.trim() || null, body: body.trim(), updated_at: new Date().toISOString() };
    const { error } = initial
      ? await supabase.from('message_templates').update(row).eq('id', initial.id)
      : await supabase.from('message_templates').insert({ ...row, owner: user.id });
    setSaving(false);
    if (error) toast.error('Vorlage konnte nicht gespeichert werden.');
    else {
      toast.success('Vorlage gespeichert');
      onSaved();
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name der Vorlage" htmlFor="tp-name"><input id="tp-name" type="text" value={name} onChange={(e) => setName(e.target.value)} className="input" placeholder="z. B. Lücke ansprechen" /></Field>
        <Field label="Betreff" htmlFor="tp-subject" hint="Für E-Mail und Brief, WhatsApp nutzt ihn nicht"><input id="tp-subject" type="text" value={subject} onChange={(e) => setSubject(e.target.value)} className="input" /></Field>
      </div>
      <Field label="Text" htmlFor="tp-body">
        <textarea id="tp-body" ref={bodyRef} rows={9} value={body} onChange={(e) => setBody(e.target.value)} className="input resize-y" placeholder={'Hallo {Vorname} {Nachname},\n\n…'} />
      </Field>
      <div>
        <p className="field-label">Platzhalter einfügen</p>
        <div className="flex flex-wrap gap-1.5">
          {PLACEHOLDERS.map((p) => (
            <button key={p.key} type="button" onClick={() => insert(p.key)} title={p.hint} className="rounded-md border border-gray-200 px-2 py-0.5 font-mono text-xs text-gray-700 hover:border-brand-400 hover:bg-brand-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-brand-900/30">
              {`{${p.key}}`}
            </button>
          ))}
        </div>
        {unknown.length > 0 && <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">Unbekannter Platzhalter: {unknown.map((u) => `{${u}}`).join(', ')}</p>}
      </div>
      {body.trim() && (
        <div className="rounded-xl bg-gray-50 p-4 dark:bg-gray-900/40">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">Vorschau mit Beispielkundin</p>
          {subject.trim() && <p className="mb-2 text-sm font-semibold text-gray-900 dark:text-white">{renderTemplate(subject, vars)}</p>}
          <p className="whitespace-pre-line text-sm text-gray-700 dark:text-gray-200">{renderTemplate(body, vars)}</p>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>Abbrechen</Button>
        <Button type="submit" loading={saving}>Speichern</Button>
      </div>
    </form>
  );
}
