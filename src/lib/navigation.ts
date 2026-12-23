import {
  LayoutDashboard,
  CalendarDays,
  CalendarOff,
  DoorOpen,
  ClipboardList,
  BarChart2,
  Users,
  Package,
  Phone,
  TrendingUp,
  Shield,
  Kanban,
  FileText,
  Palmtree,
  Headset,
  UserCircle,
  Contact,
  BookOpen,
  Inbox,
  Sun,
  Trophy,
  Percent,
  Scale,
  Building2,
  type LucideIcon,
} from 'lucide-react';

export type NavItem = {
  name: string;
  href: string;
  icon: LucideIcon;
  keywords?: string;
  /** Nur für Azubis, ihre Chefs und Admins */
  training?: boolean;
};

/** Ein Bereich in der Seitenleiste; seine Seiten erscheinen oben als Tabs. */
export type NavGroup = {
  label: string;
  icon: LucideIcon;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Heute',
    icon: Sun,
    items: [{ name: 'Übersicht', href: '/', icon: LayoutDashboard, keywords: 'dashboard start home heute' }],
  },
  {
    label: 'Produktion',
    icon: TrendingUp,
    items: [
      { name: 'Meine Produktion', href: '/production', icon: TrendingUp, keywords: 'umsatz provision verträge lebenswerte courtage' },
      { name: 'Rangliste', href: '/production?tab=leaderboard', icon: Trophy, keywords: 'ranking team bestenliste' },
      { name: 'Provisionssätze', href: '/production?tab=rates', icon: Percent, keywords: 'courtage sätze promille' },
      { name: 'Abrechnungsabgleich', href: '/production?tab=abgleich', icon: Scale, keywords: 'vermittlerabrechnung abrechnung abgleich kontoauszug stornoreserve' },
    ],
  },
  {
    label: 'Kunden',
    icon: Contact,
    items: [
      { name: 'Kunden', href: '/customers', icon: Contact, keywords: 'kundenakte fristen wiedervorlage kündigung wechselstichtag lücken' },
      { name: 'Leads', href: '/leads', icon: Kanban, keywords: 'pipeline interessenten' },
      { name: 'Eingang', href: '/eingang', icon: Inbox, keywords: 'scannen scan teilen dokumente fotos whatsapp pdf ausweis' },
    ],
  },
  {
    label: 'Büro',
    icon: Building2,
    items: [
      { name: 'Anrufe', href: '/calls', icon: Phone, keywords: 'telefon rückruf wiedervorlage callback' },
      { name: 'Empfang', href: '/reception', icon: Headset, keywords: 'rezeption plan' },
      { name: 'Pakete', href: '/parcels', icon: Package, keywords: 'post lieferung' },
      { name: 'Räume', href: '/bookings', icon: DoorOpen, keywords: 'buchungen besprechung' },
    ],
  },
  {
    label: 'Planung',
    icon: CalendarDays,
    items: [
      { name: 'Kalender', href: '/general-calendar', icon: CalendarDays, keywords: 'termine' },
      { name: 'Abwesenheiten', href: '/calendar', icon: CalendarOff, keywords: 'urlaub krank seminar schule' },
      { name: 'Urlaubskonto', href: '/vacation', icon: Palmtree, keywords: 'resturlaub tage' },
    ],
  },
  {
    label: 'Team',
    icon: Users,
    items: [
      { name: 'Schwarzes Brett', href: '/board', icon: ClipboardList, keywords: 'pinnwand news' },
      { name: 'Umfragen', href: '/polls', icon: BarChart2, keywords: 'abstimmung' },
      { name: 'Dokumente', href: '/documents', icon: FileText, keywords: 'dateien' },
      { name: 'Verzeichnis', href: '/directory', icon: Users, keywords: 'kollegen mitarbeiter' },
      { name: 'Berichtsheft', href: '/training', icon: BookOpen, keywords: 'ausbildungsnachweis azubi ihk wochenbericht', training: true },
    ],
  },
];

export const ADMIN_ITEM: NavItem = { name: 'Verwaltung', href: '/admin', icon: Shield, keywords: 'admin' };
export const PROFILE_ITEM: NavItem = { name: 'Mein Profil', href: '/profile', icon: UserCircle, keywords: 'einstellungen konto' };


export const ALL_NAV_ITEMS: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), PROFILE_ITEM, ADMIN_ITEM];

export const findNavItem = (pathname: string) =>
  ALL_NAV_ITEMS.find((i) => { const path = i.href.split('?')[0]; return path === '/' ? pathname === '/' : pathname.startsWith(path); });

/** Aktiv-Prüfung; Einträge mit ?tab=… gelten nur bei genau diesem Tab, der Eintrag ohne Tab bei allen anderen. */
export const isActivePath = (pathname: string, href: string, search = '') => {
  const [path, query] = href.split('?');
  if (!(path === '/' ? pathname === '/' : pathname.startsWith(path))) return false;
  const tab = new URLSearchParams(search).get('tab');
  if (query) return new URLSearchParams(query).get('tab') === tab;
  const siblings = NAV_GROUPS.flatMap((g) => g.items).filter((i) => i.href.startsWith(`${path}?`));
  return !siblings.some((i) => new URLSearchParams(i.href.split('?')[1]).get('tab') === tab);
};

/** Bereich, zu dem die aktuelle Seite gehört */
export const findGroup = (pathname: string) =>
  NAV_GROUPS.find((g) => g.items.some((i) => { const path = i.href.split('?')[0]; return path === '/' ? pathname === '/' : pathname.startsWith(path); }));
