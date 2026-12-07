import { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { Button, Card, CardHeader, Field } from '@/components/ui';
import type { Profile } from '@/types';

type Recent = { id: string; kind: string; reference: string; email: string; mail_customer: boolean; mail_office: boolean; created_at: string };

// Gleiche Liste wie auf der Website (src/data/unternehmen.ts) und in der Edge Function
const BERATER = ['Zaamin Kaan', 'Jolie Zakel', 'Emma Mikula', 'Tim Wiesemann', 'Jannis Heitkamp'];

const KIND_LABEL: Record<string, string> = { nachricht: 'Nachricht', termin: 'Termin', angebot: 'Angebot', schaden: 'Schaden' };

/** Wer die Anfragen von der Website bekommt und welche Büro-Adresse eine Kopie erhält. Nur für Admins. */
export const WebsiteSettings = ({ users }: { users: Profile[] }) => {
  const [owner, setOwner] = useState('');
  const [officeEmail, setOfficeEmail] = useState('');
  const [berater, setBerater] = useState<Record<string, string>>({});
  const [recent, setRecent] = useState<Recent[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase
      .from('website_settings')
      .select('lead_owner, office_email, berater')
      .maybeSingle()
      .then(({ data }) => {
        setOwner(data?.lead_owner || '');
        setOfficeEmail(data?.office_email || '');
        setBerater((data?.berater as Record<string, string>) || {});
      });
    supabase
      .from('website_requests')
      .select('id, kind, reference, email, mail_customer, mail_office, created_at')
      .order('created_at', { ascending: false })
      .limit(5)
      .then(({ data }) => setRecent((data as Recent[]) || []));
  }, []);

  const save = async () => {
    const mail = officeEmail.trim();
    if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) return toast.error('Bitte eine gültige E-Mail-Adresse eingeben');
    setBusy(true);
    const { error } = await supabase
      .from('website_settings')
      .upsert({ id: true, lead_owner: owner || null, office_email: mail || null, berater: Object.fromEntries(Object.entries(berater).filter(([, v]) => v)), updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) toast.error('Speichern fehlgeschlagen');
    else toast.success('Gespeichert');
  };

  const people = users.filter((u) => u.is_approved !== false);

  return (
    <Card>
      <CardHeader
        icon={Globe}
        title="Anfragen von der Website"
        description="Nachrichten, Termine, Angebote und Schadenmeldungen landen als Lead bei dieser Person. Kunden bekommen eine Bestätigung per Mail, das Büro eine Kopie."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Leads gehen an">
          <select className="input" value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">Niemand (nur Mail)</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>{p.full_name || p.email}</option>
            ))}
          </select>
        </Field>
        <Field label="Kopie an Büro-Postfach">
          <input className="input" type="email" placeholder="buero@beispiel.de" value={officeEmail} onChange={(e) => setOfficeEmail(e.target.value)} />
        </Field>
      </div>
      <div className="mt-6">
        <p className="mb-1 text-sm font-medium text-gray-900 dark:text-white">Berater auf der Website</p>
        <p className="mb-3 text-xs text-gray-500">Wählt ein Kunde auf der Website einen Berater, geht der Termin an das zugeordnete Konto. Ohne Zuordnung landet er bei „Leads gehen an“.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {BERATER.map((name) => (
            <Field key={name} label={name}>
              <select className="input" value={berater[name] || ''} onChange={(e) => setBerater((b) => ({ ...b, [name]: e.target.value }))}>
                <option value="">Kein Konto</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.full_name || p.email}</option>
                ))}
              </select>
            </Field>
          ))}
        </div>
      </div>
      <div className="mt-4 flex justify-end">
        <Button onClick={save} loading={busy}>Speichern</Button>
      </div>

      {recent.length > 0 && (
        <div className="mt-6 border-t border-gray-100 pt-4 dark:border-gray-700">
          <p className="mb-2 text-xs font-medium text-gray-500">Letzte Anfragen</p>
          <ul className="space-y-1.5 text-sm">
            {recent.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="tabular text-gray-400">{format(new Date(r.created_at), 'dd.MM. HH:mm')}</span>
                <span className="font-medium text-gray-900 dark:text-white">{KIND_LABEL[r.kind] || r.kind}</span>
                <span className="text-gray-500">{r.email}</span>
                <span className="tabular text-xs text-gray-400">{r.reference}</span>
                <span className={r.mail_customer ? 'text-xs text-emerald-600' : 'text-xs text-amber-600'}>{r.mail_customer ? 'Bestätigung verschickt' : 'Keine Mail verschickt'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
};
