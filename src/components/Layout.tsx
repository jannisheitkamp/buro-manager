import { Suspense, useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Menu as MenuRoot, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { Bot, LogOut, Menu, Moon, Search, Sun, X, UserCircle, Shield } from 'lucide-react';
import { useStore } from '@/store/useStore';
import { useTheme } from '@/hooks/useTheme';
import { IS_DEMO, supabase } from '@/lib/supabase';
import { useTrainingAccess } from '@/hooks/useTrainingAccess';
import { ADMIN_ITEM, NAV_GROUPS, PROFILE_ITEM, findGroup, findNavItem, isActivePath, type NavGroup } from '@/lib/navigation';
import { useNotifications } from '@/hooks/useNotifications';
import { cn } from '@/utils/cn';
import { CommandPalette } from './CommandPalette';
import { AIAssistant } from './AIAssistant';
import { useAssistant, useCommandPalette } from '@/store/overlays';
import { NotificationCenter } from './NotificationCenter';
import { Avatar, PageLoading } from './ui';
import { PageTransition } from './PageTransition';


/* ------------------------------------------------------------------ */

const usePendingApprovals = (isAdmin: boolean) => {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!isAdmin) return;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      const { count } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('is_approved', false);
      setCount(count || 0);
    };
    check();
    const channel = supabase
      .channel('layout-pending-profiles')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
        clearTimeout(timer);
        timer = setTimeout(check, 500);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [isAdmin]);

  return count;
};

/** Dateien im eigenen Eingang, neu gezählt bei jedem Seitenwechsel */
const useInboxCount = (pathname: string) => {
  const userId = useStore((s) => s.user?.id);
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!userId) return;
    supabase
      .from('share_inbox')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .then(({ count }) => setCount(count || 0));
  }, [userId, pathname]);
  return count;
};

/* ------------------------------------------------------------------ */

/** Seiten eines Bereichs, die die Person sehen darf */
const useVisibleItems = () => {
  const showTraining = useTrainingAccess();
  return (group: NavGroup) => group.items.filter((item) => !item.training || showTraining);
};

const SidebarLink = ({ to, icon: Icon, label, active, badge, onNavigate }: { to: string; icon: NavGroup['icon']; label: string; active: boolean; badge?: number; onNavigate?: () => void }) => (
  <Link
    to={to}
    onClick={onNavigate}
    aria-current={active ? 'page' : undefined}
    className={cn(
      'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
      active ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-800 dark:text-white' : 'text-gray-600 hover:bg-black/[0.04] hover:text-gray-900 dark:text-gray-400 dark:hover:bg-white/[0.05] dark:hover:text-white',
    )}
  >
    <Icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-brand-600 dark:text-brand-400' : 'text-gray-400')} />
    <span className="truncate">{label}</span>
    {!!badge && <span className="tabular ml-auto rounded-full bg-brand-600 px-1.5 text-2xs font-semibold leading-5 text-white">{badge}</span>}
  </Link>
);

const Sidebar = ({ pendingCount, inboxCount, onNavigate }: { pendingCount: number; inboxCount: number; onNavigate?: () => void }) => {
  const isAdmin = useStore((s) => s.profile?.roles?.includes('admin'));
  const { pathname } = useLocation();
  const visible = useVisibleItems();
  const current = findGroup(pathname);
  const badgeFor = (g: NavGroup) => (g.label === 'Kunden' ? inboxCount : g.label === 'Team' && isAdmin ? pendingCount : 0);
  return (
    <div className="flex h-full flex-col border-r border-black/[0.06] bg-gray-100 text-gray-900 dark:border-white/[0.06] dark:bg-gray-950 dark:text-white">
      <Link to="/" onClick={onNavigate} className="flex items-center gap-2.5 px-5 pb-6 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <img src="/favicon.svg" alt="" className="h-8 w-8" />
        <span className="font-display text-[1.05rem] font-semibold tracking-tight">Büro Manager</span>
      </Link>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4" aria-label="Hauptnavigation">
        {NAV_GROUPS.map((group) => (
          <SidebarLink
            key={group.label}
            to={visible(group)[0].href}
            icon={group.icon}
            label={group.label}
            active={current === group}
            badge={badgeFor(group)}
            onNavigate={onNavigate}
          />
        ))}
      </nav>

      {isAdmin && (
        <div className="border-t border-black/[0.06] px-3 py-3 dark:border-white/[0.06]">
          <SidebarLink to={ADMIN_ITEM.href} icon={Shield} label={ADMIN_ITEM.name} active={isActivePath(pathname, ADMIN_ITEM.href)} onNavigate={onNavigate} />
        </div>
      )}
    </div>
  );
};

/** Tabs mit den Seiten des aktuellen Bereichs */
const SectionTabs = () => {
  const { pathname, search } = useLocation();
  const visible = useVisibleItems();
  const group = findGroup(pathname);
  const items = group ? visible(group) : [];
  if (items.length < 2) return null;
  return (
    <nav className="no-scrollbar mx-auto flex max-w-[1440px] gap-1 overflow-x-auto px-4 sm:px-6 lg:px-8" aria-label={`${group!.label}: Seiten`}>
      {items.map((item) => {
        const active = isActivePath(pathname, item.href, search);
        return (
          <Link
            key={item.href}
            to={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'relative shrink-0 whitespace-nowrap px-3 pb-3 pt-1 text-sm font-medium transition-colors',
              active ? 'text-gray-900 dark:text-white' : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white',
            )}
          >
            {item.name}
            {active && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-brand-600 dark:bg-brand-400" aria-hidden />}
          </Link>
        );
      })}
    </nav>
  );
};

/* ------------------------------------------------------------------ */

const UserMenu = () => {
  const profile = useStore((s) => s.profile);
  const signOut = useStore((s) => s.signOut);
  const isAdmin = !!profile?.roles?.includes('admin');
  const navigate = useNavigate();
  return (
    <MenuRoot as="div" className="relative">
      <MenuButton className="flex items-center gap-2 rounded-full p-0.5 transition-colors hover:bg-gray-100 dark:hover:bg-gray-800" aria-label="Konto">
        <Avatar name={profile?.full_name} src={profile?.avatar_url} size="sm" />
      </MenuButton>
      <MenuItems
        anchor={{ to: 'bottom end', gap: 8 }}
        className="z-50 w-56 animate-pop-in rounded-xl border border-gray-200 bg-white p-1.5 shadow-xl focus:outline-none dark:border-gray-700 dark:bg-gray-800"
      >
        <div className="px-2.5 py-2">
          <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{profile?.full_name || 'Ohne Namen'}</p>
          <p className="truncate text-xs text-gray-500">{profile?.email}</p>
        </div>
        <div className="my-1 h-px bg-gray-100 dark:bg-gray-700" />
        <MenuItem>
          <button
            type="button"
            onClick={() => navigate(PROFILE_ITEM.href)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-gray-700 data-[focus]:bg-gray-100 dark:text-gray-200 dark:data-[focus]:bg-gray-700"
          >
            <UserCircle className="h-4 w-4" /> Mein Profil
          </button>
        </MenuItem>
        {isAdmin && (
          <MenuItem>
            <button
              type="button"
              onClick={() => navigate(ADMIN_ITEM.href)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-gray-700 data-[focus]:bg-gray-100 dark:text-gray-200 dark:data-[focus]:bg-gray-700"
            >
              <Shield className="h-4 w-4" /> Verwaltung
            </button>
          </MenuItem>
        )}
        <MenuItem>
          <button
            type="button"
            onClick={() => signOut()}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-red-600 data-[focus]:bg-red-50 dark:text-red-400 dark:data-[focus]:bg-red-900/30"
          >
            <LogOut className="h-4 w-4" /> Abmelden
          </button>
        </MenuItem>
      </MenuItems>
    </MenuRoot>
  );
};

const Topbar = ({ onOpenMenu }: { onOpenMenu: () => void }) => {
  const location = useLocation();
  const { isDark, toggleTheme } = useTheme();
  const openSearch = useCommandPalette((s) => s.setOpen);
  const assistant = useAssistant();
  const current = findNavItem(location.pathname);
  const group = findGroup(location.pathname);

  return (
    <header className="sticky top-0 z-30 border-b border-black/[0.06] bg-gray-50/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150 dark:border-white/[0.06] dark:bg-gray-900/85">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-2 px-4 sm:px-6 lg:px-8">
        <button type="button" onClick={onOpenMenu} className="btn-icon -ml-2 lg:hidden" aria-label="Menü öffnen">
          <Menu className="h-5 w-5" />
        </button>

        <p className="min-w-0 flex-1 truncate font-display text-[1.0625rem] font-semibold text-gray-900 dark:text-white">{group?.label || current?.name || 'Konto'}</p>

        <button
          type="button"
          onClick={() => openSearch(true)}
          className="hidden h-9 w-64 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-400 transition-colors hover:border-gray-300 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-gray-600 md:flex"
        >
          <Search className="h-4 w-4" />
          <span className="flex-1 text-left">Suchen</span>
          <kbd className="rounded border border-gray-200 px-1.5 font-mono text-2xs dark:border-gray-600">⌘K</kbd>
        </button>
        <button type="button" onClick={() => openSearch(true)} className="btn-icon md:hidden" aria-label="Suchen">
          <Search className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={() => assistant.setOpen(!assistant.open)}
          className={cn('btn-icon', assistant.open && 'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-white')}
          aria-label="Assistent"
          title="Assistent"
        >
          <Bot className="h-[18px] w-[18px]" />
        </button>
        <NotificationCenter />
        <button type="button" onClick={toggleTheme} className="btn-icon" aria-label={isDark ? 'Hell' : 'Dunkel'} title={isDark ? 'Helles Design' : 'Dunkles Design'}>
          {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </button>
        <div className="ml-1">
          <UserMenu />
        </div>
      </div>
      <SectionTabs />
    </header>
  );
};

const MobileTabBar = () => {
  const { pathname } = useLocation();
  const visible = useVisibleItems();
  const current = findGroup(pathname);
  return (
    <nav
      className="safe-area-pb fixed inset-x-0 bottom-0 z-40 border-t border-black/[0.06] bg-white/90 px-2 pt-1.5 backdrop-blur-xl dark:border-white/[0.06] dark:bg-gray-900/90 lg:hidden"
      aria-label="Bereiche"
    >
      <div className="mx-auto flex max-w-md items-stretch justify-around">
        {NAV_GROUPS.map((group) => {
          const active = current === group;
          const Icon = group.icon;
          return (
            <Link
              key={group.label}
              to={visible(group)[0].href}
              className={cn(
                'flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium transition-colors',
                active ? 'text-brand-600 dark:text-brand-400' : 'text-gray-500 dark:text-gray-400',
              )}
            >
              <Icon className="h-5 w-5" strokeWidth={active ? 2.25 : 1.75} />
              {group.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
};

/* ------------------------------------------------------------------ */

export const Layout = () => {
  const profile = useStore((s) => s.profile);
  const loading = useStore((s) => s.loading);
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = !!profile?.roles?.includes('admin');
  const pendingCount = usePendingApprovals(isAdmin);
  const inboxCount = useInboxCount(location.pathname);

  useNotifications();

  // Nicht freigeschaltete Konten umleiten
  useEffect(() => {
    if (!loading && profile && !profile.is_approved && !isAdmin) {
      navigate('/pending-approval', { replace: true });
    }
  }, [profile, isAdmin, loading, navigate]);

  // Mobiles Menü bei Seitenwechsel schließen
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  // Nach Seitenwechsel nach oben scrollen
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="min-h-dvh lg:pl-56">
      <CommandPalette />
      <AIAssistant />

      {/* Seitenleiste Desktop */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-56 lg:block">
        <Sidebar pendingCount={pendingCount} inboxCount={inboxCount} />
      </aside>

      {/* Seitenleiste Mobil */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 animate-fade-in bg-gray-950/50" onClick={() => setMenuOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] animate-[pop-in_180ms_ease-out] shadow-2xl">
            <Sidebar pendingCount={pendingCount} inboxCount={inboxCount} onNavigate={() => setMenuOpen(false)} />
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className="absolute right-3 top-[max(1.1rem,env(safe-area-inset-top))] rounded-lg p-2 text-gray-500 hover:bg-black/5 dark:hover:bg-white/10"
              aria-label="Menü schließen"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {IS_DEMO && (
        <div className="border-b border-brand-100 bg-brand-50 px-4 py-1.5 text-center text-xs font-medium text-brand-700 dark:border-brand-900 dark:bg-brand-950 dark:text-brand-200">
          Demo mit erfundenen Daten. Klick dich frei durch, nach dem Neuladen ist alles wieder wie am Anfang.
        </div>
      )}
      <Topbar onOpenMenu={() => setMenuOpen(true)} />

      <main className="mx-auto w-full max-w-[1440px] px-4 pb-28 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
        <Suspense fallback={<PageLoading />}>
          <PageTransition key={location.pathname}>
            <Outlet />
          </PageTransition>
        </Suspense>
      </main>

      <MobileTabBar />
    </div>
  );
};
