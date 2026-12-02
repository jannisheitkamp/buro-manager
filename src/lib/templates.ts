// Textvorlagen mit Platzhaltern wie {Vorname} für WhatsApp, E-Mail und Brief
import { format } from 'date-fns';

export type Template = { id: string; name: string; subject: string | null; body: string; updated_at?: string };
export type Channel = 'whatsapp' | 'email' | 'letter';

export const CHANNELS: { id: Channel; label: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'email', label: 'E-Mail' },
  { id: 'letter', label: 'Brief' },
];

/** Eigene Verträge aus der Produktion laufen immer hier */
export const OWN_INSURER = 'Nürnberger Versicherung';

/** Verfügbare Platzhalter; der Hinweis sagt, woher der Wert kommt */
export const PLACEHOLDERS = [
  { key: 'Vorname', hint: 'Vorname des Kunden' },
  { key: 'Nachname', hint: 'Nachname bzw. Firmenname' },
  { key: 'Name', hint: 'Vor- und Nachname' },
  { key: 'Ansprechpartner', hint: 'Bei Firmen' },
  { key: 'Lücke', hint: 'Aus der Lückenliste' },
  { key: 'Vertrag', hint: 'Bei Fristen, z. B. Kfz-Versicherung' },
  { key: 'Versicherer', hint: 'Bei Fristen; eigene Verträge: Nürnberger Versicherung' },
  { key: 'Scheinnummer', hint: 'Bei Fristen' },
  { key: 'Ablauf', hint: 'Bei Fristen' },
  { key: 'Frist', hint: 'Letzter Tag zum Kündigen' },
  { key: 'Termin', hint: 'Satz mit deinem Buchungslink, ohne Link die Bitte um einen Wunschtermin' },
  { key: 'Terminlink', hint: 'Nur der Buchungslink aus deinem Profil' },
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

// Kürzel aus Lückenliste und Produktkatalog als ausgeschriebene Namen für Kundentexte
const NICE: Record<string, string> = {
  phv: 'Privathaftpflichtversicherung',
  privathaftpflicht: 'Privathaftpflichtversicherung',
  hr: 'Hausratversicherung',
  hausrat: 'Hausratversicherung',
  rs: 'Rechtsschutzversicherung',
  unf: 'Unfallversicherung',
  unfall: 'Unfallversicherung',
  bu: 'Berufsunfähigkeitsversicherung',
  krankenvoll: 'private Krankenversicherung',
  pkv: 'private Krankenversicherung',
  pflege: 'Pflegezusatzversicherung',
  wg: 'Wohngebäudeversicherung',
  'risiko-lv': 'Risikolebensversicherung',
  rlv: 'Risikolebensversicherung',
  kinderinvalidität: 'Kinderinvaliditätsversicherung',
  kfz: 'Kfz-Versicherung',
  motorrad: 'Motorradversicherung',
  hundehaftpflicht: 'Hundehalter-Haftpflichtversicherung',
  pferdehaftpflicht: 'Pferdehalter-Haftpflichtversicherung',
  'tier-op': 'Tier-OP-Versicherung',
  inhalt: 'Inhaltsversicherung',
  betriebsunterbrechung: 'Betriebsunterbrechungsversicherung',
  cyber: 'Cyberversicherung',
  bav: 'betriebliche Altersvorsorge',
  bkv: 'betriebliche Krankenversicherung',
  av: 'Altersvorsorge',
};

/** „PHV“ → „Privathaftpflichtversicherung“, „Glas“ → „Glasversicherung“; Unbekanntes bleibt, wie es ist */
export function niceName(label: string): string {
  const t = label.trim();
  const hit = NICE[t.toLowerCase()];
  if (hit) return hit;
  // Einzelnes Wort ohne Endung wie „Rechtsschutz“ oder „Betriebshaftpflicht“ → „…versicherung“
  if (/^[A-ZÄÖÜ][a-zäöüß]+$/.test(t) && !/(versicherung|vorsorge|rente|police)$/i.test(t)) return `${t}versicherung`;
  return t;
}

/** Liste lesbar verbinden: „A“, „A und B“, „A, B und C“ */
export function niceList(labels: string[]): string {
  const names = [...new Set(labels.map(niceName).filter(Boolean))];
  return names.length <= 1 ? names[0] || '' : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`;
}

/** Satz zur Terminvereinbarung, mit oder ohne Buchungslink */
export const appointmentSentence = (bookingUrl?: string | null) =>
  bookingUrl?.trim()
    ? `Suchen Sie sich hier einfach einen passenden Termin aus: ${bookingUrl.trim()}`
    : 'Wann passt es Ihnen am besten? Antworten Sie mir einfach kurz mit einem Wunschtermin, gerne auch für ein Telefonat oder ein Videogespräch.';

/** Grundwerte für einen Kunden; Fristen und Lücken kommen als extra dazu */
export function customerVars(c: CustomerLike, sender: string | null | undefined, extra: Vars = {}, today = new Date(), bookingUrl?: string | null): Vars {
  return {
    Termin: appointmentSentence(bookingUrl),
    Terminlink: bookingUrl?.trim() || null,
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

/** Startvorlagen mit dem Ziel, einen Termin zu bekommen */
export const STARTER_TEMPLATES: Omit<Template, 'id'>[] = [
  {
    name: 'Lücke ansprechen',
    subject: 'Kurzer Termin zu Ihrer Absicherung?',
    body: 'Hallo {Vorname} {Nachname},\n\nbeim Durchsehen Ihrer Unterlagen ist mir aufgefallen, dass in Ihrer jetzigen Lebenssituation noch etwas fehlen könnte: {Lücke}.\n\nIn einem kurzen Gespräch von etwa 20 Minuten zeige ich Ihnen, was davon für Sie wirklich sinnvoll ist und was es kostet. Ganz unverbindlich.\n\n{Termin}\n\nViele Grüße\n{Berater}',
  },
  {
    name: 'Vertrag prüfen (Jahrestermin)',
    subject: 'Ihre {Vertrag}: jetzt ist ein guter Zeitpunkt für einen Check',
    body: 'Hallo {Vorname} {Nachname},\n\nIhre {Vertrag} bei der {Versicherer} steht am {Ablauf} zur Verlängerung an. Das ist der richtige Moment, Beitrag und Leistungen einmal zu prüfen, denn bis zum {Frist} lässt sich noch etwas ändern.\n\nIch schaue mir das gerne mit Ihnen gemeinsam an. Das dauert nicht lange und ist für Sie kostenlos.\n\n{Termin}\n\nViele Grüße\n{Berater}',
  },
  {
    name: 'Jahresgespräch',
    subject: 'Ihr jährlicher Versicherungs-Check',
    body: 'Hallo {Vorname} {Nachname},\n\nseit unserem letzten Gespräch ist einige Zeit vergangen. Oft ändert sich in einem Jahr mehr, als man denkt: Umzug, Familie, Beruf oder ein neues Auto. Damit Ihr Schutz weiterhin zu Ihrem Leben passt, lade ich Sie zu einem kurzen Check ein.\n\n{Termin}\n\nIch freue mich auf unser Gespräch.\n\nViele Grüße\n{Berater}',
  },
];
