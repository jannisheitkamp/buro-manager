import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Copy, KeyRound, RefreshCw, Share2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { supabase, supabaseUrl } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { Button, Card, CardHeader } from '@/components/ui';

const BASE = `${supabaseUrl}/functions/v1/share-inbox`;

/** Profil: „Teilen mit Büro Manager“ auf iPhone (Kurzbefehl) und Android */
export function ShareSettings() {
  const userId = useStore((s) => s.user?.id);
  const { hash } = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    supabase.from('share_tokens').select('token').eq('user_id', userId).maybeSingle().then(({ data }) => setToken(data?.token || null));
  }, [userId]);

  // Aus dem Eingang verlinkt: direkt hierher scrollen
  useEffect(() => {
    if (hash === '#teilen') setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
  }, [hash]);

  const create = async (renew = false) => {
    if (!userId) return;
    setBusy(true);
    if (renew) {
      // Ohne erfolgreiches Löschen würde die alte Adresse weiter funktionieren
      const { error: delError } = await supabase.from('share_tokens').delete().eq('user_id', userId);
      if (delError) {
        setBusy(false);
        return toast.error('Alte Adresse konnte nicht ungültig gemacht werden. Bitte erneut versuchen.');
      }
    }
    const { data, error } = await supabase.from('share_tokens').insert({ user_id: userId }).select('token').single();
    setBusy(false);
    if (error) return toast.error('Schlüssel konnte nicht erstellt werden.');
    setToken(data.token);
    toast.success(renew ? 'Neue Adresse erstellt. Bitte im Kurzbefehl austauschen.' : 'Persönliche Adresse erstellt');
  };

  const url = token ? `${BASE}?token=${token}` : null;
  const copy = () => {
    if (!url) return;
    navigator.clipboard.writeText(url);
    toast.success('Adresse kopiert');
  };

  return (
    <div ref={ref} id="teilen" className="scroll-mt-24 lg:col-span-3">
      <Card>
        <CardHeader title="Teilen mit Büro Manager" icon={Share2} description="Fotos und PDFs aus WhatsApp, Mail oder Fotos direkt in deinen Eingang schicken und dort einem Kunden zuordnen." />
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="text-sm text-gray-700 dark:text-gray-200">
            <p className="font-semibold text-gray-900 dark:text-white">Android</p>
            <p className="mt-1">Nichts einzurichten: App installieren (siehe oben), dann beim Teilen „Büro Manager“ wählen. Die Dateien landen im <Link to="/eingang" className="font-medium text-brand-700 hover:underline dark:text-brand-300">Eingang</Link>.</p>
          </div>
          <div className="text-sm text-gray-700 dark:text-gray-200">
            <p className="font-semibold text-gray-900 dark:text-white">iPhone (einmal einrichten, ca. 3 Minuten)</p>
            {!url ? (
              <div className="mt-2">
                <Button size="sm" icon={KeyRound} loading={busy} onClick={() => create()}>Persönliche Adresse erstellen</Button>
              </div>
            ) : (
              <>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="btn-primary btn-sm" onClick={copy}><Copy className="h-3.5 w-3.5" /> Adresse kopieren</button>
                  <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => create(true)} title="Alte Adresse ungültig machen"><RefreshCw className="h-3.5 w-3.5" /> Neue Adresse</button>
                </div>
                <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-gray-600 dark:text-gray-300">
                  <li>App <b>Kurzbefehle</b> öffnen, unten rechts auf <b>+</b>. Oben als Namen <b>Büro Manager</b> eingeben.</li>
                  <li>Unten auf <b>ⓘ</b> und <b>Im Share-Sheet anzeigen</b> einschalten. Bei „Empfängt“ nur <b>Bilder</b>, <b>PDFs</b> und <b>Dateien</b> anhaken.</li>
                  <li>Aktion <b>Wiederholen mit jedem Objekt</b> hinzufügen, Eingabe: <b>Kurzbefehleingabe</b>.</li>
                  <li>Darin die Aktion <b>Inhalte von URL abrufen</b>. Als URL die kopierte Adresse einfügen. Auf den Pfeil: Methode <b>POST</b>, Hauptteil <b>Formular</b>, Feld hinzufügen <b>Datei</b>, Schlüssel <b>datei</b>, Wert <b>Wiederholungsobjekt</b>.</li>
                  <li>Nach dem Wiederholen: <b>Mitteilung anzeigen</b> mit dem Text „Im Eingang“. Fertig.</li>
                </ol>
                <p className="mt-3 text-xs text-gray-500">Die Adresse ist persönlich und geheim: Wer sie hat, kann Dateien in deinen Eingang legen, aber nichts lesen. Bei Verlust einfach „Neue Adresse“.</p>
              </>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
