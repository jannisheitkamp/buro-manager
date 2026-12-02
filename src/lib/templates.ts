// Textvorlagen mit Platzhaltern wie {Vorname} für WhatsApp, E-Mail und Brief
import { format } from 'date-fns';

export type Template = { id: string; name: string; subject: string | null; body: string; updated_at?: string };
export type Channel = 'whatsapp' | 'email' | 'letter';

export const CHANNELS: { id: Channel; label: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'email', label: 'E-Mail' },
  { id: 'letter', label: 'Brief' },
];

/** Verfügbare Platzhalter; „nur bei“ sagt, woher der Wert kommt */
export const PLACEHOLDERS = [
  { key: 'Vorname', hint: 'Vorname des Kunden' },
  { key: 'Nachname', hint: 'Nachname bzw. Firmenname' },
  { key: 'Name', hint: 'Vor- und Nachname' },
  { key: 'Ansprechpartner', hint: 'Bei Firmen' },
  { key: 'Lücke', hint: 'Aus der Lückenliste' },
  { key: 'Vertrag', hint: 'Bei Fristen, z. B. KFZ' },
  { key: 'Versicherer', hint: 'Bei Fristen' },
  { key: 'Scheinnummer', hint: 'Bei Fristen' },
  { key: 'Ablauf', hint: 'Bei Fristen' },
  { key: 'Frist', hint: 'Letzter Tag zum Kündigen' },
  { key: 'Berater', hint: 'Dein Name' },
  { key: 'Datum', hint: 'Heutiges Datum' },
] as const;

export type Vars = Partial<Record<(typeof PLACEHOLDERS)[number]['key'], string | null | undefined>>;

const norm = (k: string) => k.trim().toLowerCase();
const PATTERN = /\{([^{}\n]{1,30})\}/g;

/** Platzhalter ersetzen; unbekannte bleiben stehen, damit Tippfehler auffallen */
export function renderTemplate(text: string, vars: Vars): string {
  const map = new Map(Object.entries(vars).map(([k, v]) => [norm(k), v]));
  return text.replace(PATTERN, (all, key: string) => {
    const k = norm(key);
    if (!PLACEHOLDERS.some((p) => norm(p.key) === k)) return all;
    return map.get(k)?.trim() || '';
  });
}

/** Platzhalter im Text, für die dieser Empfänger keinen Wert hat */
export function missingVars(text: string, vars: Vars): string[] {
  const map = new Map(Object.entries(vars).map(([k, v]) => [norm(k), v]));
  const out = new Set<string>();
  for (const [, key] of text.matchAll(PATTERN)) {
    const p = PLACEHOLDERS.find((x) => norm(x.key) === norm(key));
    if (p && !map.get(norm(key))?.trim()) out.add(p.key);
  }
  return [...out];
}

/** Platzhalter, die es nicht gibt (z. B. Tippfehler wie {Vornme}) */
export function unknownVars(text: string): string[] {
  const out = new Set<string>();
  for (const [, key] of text.matchAll(PATTERN)) if (!PLACEHOLDERS.some((p) => norm(p.key) === norm(key))) out.add(key);
  return [...out];
}

type CustomerLike = { first_name: string | null; last_name: string; customer_type?: string | null; contact_person?: string | null };

/** Grundwerte für einen Kunden; Fristen und Lücken kommen als extra dazu */
export function customerVars(c: CustomerLike, sender: string | null | undefined, extra: Vars = {}, today = new Date()): Vars {
  return {
    Vorname: c.first_name,
    Nachname: c.last_name,
    Name: [c.first_name, c.last_name].filter(Boolean).join(' '),
    Ansprechpartner: c.contact_person,
    Berater: sender,
    Datum: format(today, 'dd.MM.yyyy'),
    ...extra,
  };
}

const wa = (phone: string, text: string) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
const mail = (to: string, subject: string, text: string) => `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
export const messageLinks = { wa, mail };

/** Startvorlagen, die man mit einem Klick übernehmen kann */
export const STARTER_TEMPLATES: Omit<Template, 'id'>[] = [
  {
    name: 'Lücke ansprechen',
    subject: 'Ihre Absicherung: {Lücke}',
    body: 'Hallo {Vorname} {Nachname},\n\nbeim Blick in Ihre Unterlagen ist mir aufgefallen, dass {Lücke} bei Ihnen noch nicht abgesichert ist. Gerne zeige ich Ihnen in einem kurzen Gespräch, was das kostet und was es leistet.\n\nWann passt es Ihnen?\n\nViele Grüße\n{Berater}',
  },
  {
    name: 'Vertrag läuft ab',
    subject: 'Ihr Vertrag {Vertrag} läuft am {Ablauf} ab',
    body: 'Hallo {Vorname} {Nachname},\n\nIhr Vertrag {Vertrag} läuft am {Ablauf} ab. Bis zum {Frist} können Sie noch wechseln. Ich prüfe gerne kostenlos, ob es ein besseres Angebot für Sie gibt.\n\nViele Grüße\n{Berater}',
  },
  {
    name: 'Jahresgespräch',
    subject: 'Kurzer Check Ihrer Versicherungen',
    body: 'Hallo {Vorname} {Nachname},\n\nseit unserem letzten Gespräch ist einige Zeit vergangen. Hat sich bei Ihnen etwas verändert, etwa Umzug, Familie oder Beruf? Dann lohnt sich ein kurzer Check Ihrer Versicherungen.\n\nIch freue mich auf Ihre Rückmeldung.\n\nViele Grüße\n{Berater}',
  },
];
