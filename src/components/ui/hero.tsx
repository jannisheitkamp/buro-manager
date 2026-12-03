import React from 'react';
import { cn } from '@/utils/cn';
import { useCountUp, useMounted } from '@/lib/useCountUp';

/* ------------------------------------------------------------------ */
/* Kopffeld: ruhige weiße Fläche im Apple-Stil                         */
/* ------------------------------------------------------------------ */

export const HeroPanel = ({
  className,
  children,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  glow,
  ...props
}: React.HTMLAttributes<HTMLElement> & { glow?: 'right' | 'left' | 'none' }) => (
  <section
    className={cn(
      'relative overflow-hidden rounded-3xl border border-black/[0.04] bg-white text-gray-900 shadow-sm dark:border-white/[0.06] dark:bg-gray-800 dark:text-white',
      className,
    )}
    {...props}
  >
    {children}
  </section>
);

/** Trennlinie innerhalb eines HeroPanel */
export const HeroDivider = ({ className }: { className?: string }) => <div className={cn('border-t border-gray-100 dark:border-gray-700', className)} />;

/* ------------------------------------------------------------------ */
/* Kennzahlen                                                          */
/* ------------------------------------------------------------------ */

const int = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const dec = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const CountUp = ({ value, format = 'int', className }: { value: number; format?: 'int' | 'eur' | 'dec'; className?: string }) => {
  const v = useCountUp(value);
  const text = format === 'int' ? int.format(Math.round(v)) : dec.format(v) + (format === 'eur' ? ' €' : '');
  return <span className={cn('tabular', className)}>{text}</span>;
};

/** Große Zahl im Kopffeld; bei Euro werden die Cent kleiner gesetzt. */
export const HeroNumber = ({
  value,
  format = 'int',
  label,
  unit,
  size = 'xl',
  accent,
  className,
}: {
  value: number;
  format?: 'int' | 'eur';
  label?: React.ReactNode;
  unit?: React.ReactNode;
  size?: 'lg' | 'xl';
  accent?: boolean;
  className?: string;
}) => {
  const v = useCountUp(value);
  const big = size === 'xl' ? 'text-5xl sm:text-6xl' : 'text-4xl sm:text-5xl';
  const small = size === 'xl' ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl';
  let main: string;
  let rest: React.ReactNode = null;
  if (format === 'eur') {
    const [e, c] = dec.format(v).split(',');
    main = e;
    rest = <span className={cn(small, 'text-gray-400')}>,{c} €</span>;
  } else {
    main = int.format(Math.round(v));
  }
  return (
    <div className={className}>
      {label && <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{label}</p>}
      <p
        className={cn('tabular mt-1 font-display font-semibold leading-none tracking-tight', accent ? 'text-brand-600 dark:text-brand-400' : 'text-gray-900 dark:text-white')}
        aria-label={format === 'eur' ? `${dec.format(value)} Euro` : int.format(value)}
      >
        <span className={big}>{main}</span>
        {rest}
        {unit && <span className={cn(small, 'ml-1.5 text-gray-400')}>{unit}</span>}
      </p>
    </div>
  );
};

/** Kleine Kennzahl für Reihen im Kopffeld */
export const HeroStat = ({ label, value, hint, accent, className }: { label: React.ReactNode; value: React.ReactNode; hint?: React.ReactNode; accent?: boolean; className?: string }) => (
  <div className={className}>
    <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</dt>
    <dd className={cn('tabular mt-1 font-display text-2xl font-semibold leading-tight', accent ? 'text-brand-600 dark:text-brand-400' : 'text-gray-900 dark:text-white')}>{value}</dd>
    {hint && <dd className="mt-0.5 text-xs text-gray-400">{hint}</dd>}
  </div>
);

/** Kleiner Umschalter im Kopffeld */
export function HeroToggle<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <div className="flex gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-900/60" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn(
            'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
            value === v ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white' : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Zielerreichung als schlichte Leiste                                 */
/* ------------------------------------------------------------------ */

export const GoalGauge = ({
  pct,
  expected,
  caption = 'vom Ziel',
  className,
}: {
  pct: number;
  /** Soll laut Kalender (0–1) als feiner Strich */
  expected?: number | null;
  caption?: string;
  className?: string;
}) => {
  const mounted = useMounted();
  const reached = pct >= 100;
  const fill = Math.min(Math.max(pct, 0), 100);
  return (
    <div className={cn('w-full min-w-[14rem]', className)} role="img" aria-label={`${pct} % ${caption}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{caption}</p>
        <p className={cn('tabular font-display text-3xl font-semibold tracking-tight', reached ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-900 dark:text-white')}>
          {pct}<span className="text-lg text-gray-400"> %</span>
        </p>
      </div>
      <div className="relative mt-2 h-2 rounded-full bg-gray-100 dark:bg-gray-700">
        <div
          className={cn('h-full rounded-full motion-safe:transition-[width] motion-safe:duration-700 motion-safe:ease-out', reached ? 'bg-emerald-500' : 'bg-brand-600')}
          style={{ width: mounted ? `${fill}%` : '0%' }}
        />
        {expected != null && (
          <span
            className="absolute -inset-y-1 w-0.5 rounded bg-gray-900/60 dark:bg-white/70"
            style={{ left: `${Math.min(expected, 1) * 100}%` }}
            title="Soll laut Kalender heute"
          />
        )}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Balken                                                              */
/* ------------------------------------------------------------------ */

export type HeroBar = { key: string; label: string; value: number; display: string; current?: boolean; muted?: boolean };

export const HeroBars = ({ bars, className, height = 'h-32' }: { bars: HeroBar[]; className?: string; height?: string }) => {
  const mounted = useMounted();
  const max = Math.max(...bars.map((b) => b.value), 1);
  return (
    <ol className={cn('grid items-end gap-1.5 pt-6 sm:gap-2', height, className)} style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
      {bars.map((b, i) => {
        const h = b.value > 0 ? `${Math.max((b.value / max) * 100, 4)}%` : '2px';
        return (
          <li key={b.key} className="group relative flex h-full flex-col justify-end" title={`${b.label}: ${b.display}`}>
            <span className="relative flex flex-1 items-end">
              <span
                className={cn(
                  'relative block w-full rounded-t-[4px] motion-safe:transition-[height] motion-safe:duration-500 motion-safe:ease-out',
                  b.current ? 'bg-brand-600' : b.muted ? 'bg-gray-100 dark:bg-gray-700' : 'bg-gray-300 group-hover:bg-gray-400 dark:bg-gray-600',
                )}
                style={{ height: mounted ? h : '2px', transitionDelay: `${i * 25}ms` }}
              >
                <span
                  className={cn(
                    'tabular pointer-events-none absolute -top-1.5 left-1/2 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md px-1.5 py-0.5 text-2xs font-semibold',
                    b.current && b.value > 0 ? 'block text-brand-600 dark:text-brand-400' : 'hidden bg-gray-900 text-white group-hover:block',
                  )}
                >
                  {b.display}
                </span>
              </span>
            </span>
            <span className={cn('mt-1.5 truncate text-center text-2xs', b.current ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-400')}>{b.label}</span>
            <span className="sr-only">{b.display}</span>
          </li>
        );
      })}
    </ol>
  );
};

/* ------------------------------------------------------------------ */
/* Pillen, Etiketten, Gruppenkopf                                      */
/* ------------------------------------------------------------------ */

export type PillTone = 'sky' | 'emerald' | 'red' | 'amber' | 'gray' | 'brand' | 'violet';

const pillTone: Record<PillTone, string> = {
  sky: 'bg-sky-50 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  red: 'bg-red-50 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  amber: 'bg-amber-50 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  gray: 'bg-gray-100 text-gray-700 dark:bg-gray-700/60 dark:text-gray-200',
  brand: 'bg-brand-50 text-brand-700 dark:bg-brand-900/60 dark:text-brand-200',
  violet: 'bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-900/30 dark:text-fuchsia-300',
};

/** Status als runde Pille mit Punkt */
export const StatusPill = ({ tone = 'gray', children, className, pulse }: { tone?: PillTone; children: React.ReactNode; className?: string; pulse?: boolean }) => (
  <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium', pillTone[tone], className)}>
    <span className="relative flex h-1.5 w-1.5">
      {pulse && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60 motion-reduce:hidden" />}
      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
    </span>
    {children}
  </span>
);

/** Farbiges Etikett (z. B. Sparte, Kategorie) */
export const Tag = ({ color, children, className }: { color: string; children: React.ReactNode; className?: string }) => (
  <span className={cn('inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium text-gray-800 dark:text-gray-100', className)} style={{ background: `${color}26` }}>
    <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
    {children}
  </span>
);

/** Kopf einer Gruppe in einer Liste; bleibt beim Scrollen unter der Kopfleiste stehen. */
export const GroupHeader = ({ title, meta, aside, className }: { title: React.ReactNode; meta?: React.ReactNode; aside?: React.ReactNode; className?: string }) => (
  <div
    className={cn(
      'sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 flex items-baseline justify-between gap-3 border-b border-gray-200 bg-gray-50 px-4 py-2.5 dark:border-gray-700 dark:bg-gray-900 sm:px-6',
      className,
    )}
  >
    <span className="min-w-0 truncate">
      <span className="font-display text-base font-semibold text-gray-900 dark:text-white">{title}</span>
      {meta && <span className="tabular ml-2 text-xs text-gray-500">{meta}</span>}
    </span>
    {aside && <span className="tabular shrink-0 text-sm font-semibold text-gray-900 dark:text-white">{aside}</span>}
  </div>
);

/** Farbstreifen links an einer Listenzeile (Elternelement braucht `relative group`). */
export const RowStripe = ({ color, className }: { color: string; className?: string }) => (
  <span aria-hidden className={cn('absolute inset-y-2.5 left-0 w-1 rounded-r transition-all group-hover:inset-y-1.5 group-hover:w-1.5', className)} style={{ background: color }} />
);

/* ------------------------------------------------------------------ */
/* Schmale Kennzahlen-Zeile oben auf einer Seite                       */
/* ------------------------------------------------------------------ */

export type Stat = {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: 'default' | 'accent' | 'good' | 'warn' | 'bad';
  onClick?: () => void;
};

const statTone = {
  default: 'text-gray-900 dark:text-white',
  accent: 'text-brand-600 dark:text-brand-400',
  good: 'text-emerald-600 dark:text-emerald-400',
  warn: 'text-amber-600 dark:text-amber-400',
  bad: 'text-red-600 dark:text-red-400',
};

/** Drei bis fünf Kennzahlen in einer Zeile, optional mit Aktion rechts. */
export const StatStrip = ({ stats, aside, className }: { stats: Stat[]; aside?: React.ReactNode; className?: string }) => (
  <section className={cn('card flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6', className)}>
    <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-10">
      {stats.map((s, i) => {
        const body = (
          <>
            <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">{s.label}</dt>
            <dd className={cn('tabular mt-0.5 font-display text-xl font-semibold leading-tight', statTone[s.tone || 'default'])}>{s.value}</dd>
            {s.hint && <dd className="mt-0.5 text-xs text-gray-400">{s.hint}</dd>}
          </>
        );
        return s.onClick ? (
          <button key={i} type="button" onClick={s.onClick} className="-m-1.5 rounded-lg p-1.5 text-left transition-colors hover:bg-gray-50 dark:hover:bg-gray-700/40">
            {body}
          </button>
        ) : (
          <div key={i}>{body}</div>
        );
      })}
    </dl>
    {aside && <div className="flex shrink-0 flex-wrap items-center gap-2">{aside}</div>}
  </section>
);
