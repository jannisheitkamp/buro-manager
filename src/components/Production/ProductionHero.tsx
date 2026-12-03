import React, { useState } from 'react';
import { cn } from '@/utils/cn';
import { useMounted } from '@/lib/useCountUp';

const eur = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur0 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

export type HeroMonth = { key: string; label: string; commission: number; lifeValues: number; current: boolean; future: boolean };

type Props = {
  periodLabel: string;
  totalCommission: number;
  totalLifeValues: number;
  lifeValuesGoal: number;
  /** Wo man laut Kalender heute stehen müsste (0–1), sonst null */
  goalExpected: number | null;
  lifeValuesNote?: string;
  months: HeroMonth[];
  contractCount: number;
  cancelledCount: number;
  /** Hochrechnung bis Jahresende, nur im laufenden Jahr */
  forecast?: { commission: number; lifeValues: number; remainingMonths: number } | null;
};

/** Kopf der Produktionsseite: Jahresprovision, Lebenswerte gegen Ziel und der Verlauf über die Monate. */
export const ProductionHero = ({
  periodLabel, totalCommission, totalLifeValues, lifeValuesGoal, goalExpected, lifeValuesNote, months,
  contractCount, cancelledCount, forecast,
}: Props) => {
  const [mode, setMode] = useState<'commission' | 'lifeValues'>('commission');
  const mounted = useMounted();
  const values = months.map((m) => (mode === 'commission' ? m.commission : m.lifeValues));
  const max = Math.max(...values, 1);
  const goalPct = lifeValuesGoal ? Math.round((totalLifeValues / lifeValuesGoal) * 100) : null;
  const behind = goalPct !== null && goalExpected !== null && goalPct < goalExpected * 100;

  return (
    <section className="card overflow-hidden" aria-label={`Produktion ${periodLabel}`}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4 sm:flex sm:flex-wrap sm:gap-x-10 sm:px-6">
        <Stat label={`Provision ${periodLabel}`} value={`${eur.format(totalCommission)} €`} hint={`${contractCount} ${contractCount === 1 ? 'Vertrag' : 'Verträge'}${cancelledCount > 0 ? `, ${cancelledCount} storniert` : ''}`} />
        <Stat
          label="Lebenswerte"
          value={num.format(totalLifeValues)}
          hint={goalPct !== null ? `von ${num.format(lifeValuesGoal)} LW` : lifeValuesNote || 'Kein Jahresziel'}
        />
        {goalPct !== null && (
          <Stat
            label="Jahresziel"
            value={`${goalPct} %`}
            tone={goalPct >= 100 ? 'text-emerald-600 dark:text-emerald-400' : behind ? 'text-amber-600 dark:text-amber-400' : 'text-brand-600 dark:text-brand-400'}
            hint={goalExpected !== null && goalPct < 100 ? `${behind ? 'Soll' : 'Vor dem Plan, Soll'} heute ${Math.round(goalExpected * 100)} %` : undefined}
          />
        )}
        {forecast && (
          <Stat
            label="Hochrechnung 31.12."
            value={eur0.format(forecast.commission)}
            hint={`${num.format(forecast.lifeValues)} LW${lifeValuesGoal ? ` · ${Math.round((forecast.lifeValues / lifeValuesGoal) * 100)} % vom Ziel` : ''}${lifeValuesGoal > totalLifeValues && forecast.remainingMonths > 0 ? ` · noch ${num.format((lifeValuesGoal - totalLifeValues) / forecast.remainingMonths)} LW/Monat` : ''}`}
          />
        )}
      </dl>

      {/* Monatsverlauf */}
      <div className="border-t border-gray-200 dark:border-white/10 px-6 pb-5 pt-4 sm:px-8">
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-xs text-gray-500 dark:text-gray-400">Verlauf nach Einreichung</p>
          <div className="flex gap-0.5 rounded-lg bg-gray-100 dark:bg-white/5 p-0.5" role="group" aria-label="Wert im Verlauf">
            {([['commission', 'Provision'], ['lifeValues', 'Lebenswerte']] as const).map(([v, label]) => (
              <button
                key={v}
                type="button"
                aria-pressed={mode === v}
                onClick={() => setMode(v)}
                className={cn('rounded-md px-2.5 py-1 text-xs font-medium transition-colors', mode === v ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white' : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white')}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <ol className="grid h-24 items-end gap-1.5 pt-6 sm:gap-2" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
          {months.map((m, i) => {
            const v = values[i];
            const label = mode === 'commission' ? eur0.format(v) : `${num.format(v)} LW`;
            const height = v > 0 ? `${Math.max((v / max) * 100, 4)}%` : '2px';
            return (
              <li key={m.key} className="group relative flex h-full flex-col justify-end" title={`${m.label}: ${label}`}>
                <span className="relative flex flex-1 items-end">
                  <span
                    className={cn(
                      'relative block w-full rounded-t-[4px] motion-safe:transition-[height] motion-safe:duration-700 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]',
                      m.current
                        ? 'bg-brand-600 '
                        : m.future ? 'bg-gray-100 dark:bg-white/5' : 'bg-gray-300 group-hover:bg-gray-400 dark:bg-gray-600',
                    )}
                    style={{ height: mounted ? height : '2px', transitionDelay: `${i * 45}ms` }}
                  >
                    <span
                      className={cn(
                        'tabular pointer-events-none absolute -top-1.5 left-1/2 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md px-1.5 py-0.5 text-2xs font-semibold shadow',
                        m.current && v > 0 ? 'block text-brand-600 dark:text-brand-400' : 'hidden bg-gray-900 text-white group-hover:block',
                      )}
                    >
                      {label}
                    </span>
                  </span>
                </span>
                <span className={cn('mt-1.5 text-center text-2xs', m.current ? 'font-semibold text-brand-600 dark:text-brand-400' : 'text-gray-400')}>{m.label}</span>
                <span className="sr-only">{label}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
};

const Stat = ({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: string }) => (
  <div>
    <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</dt>
    <dd className={cn('tabular mt-0.5 font-display text-xl font-semibold leading-tight', tone || 'text-gray-900 dark:text-white')}>{value}</dd>
    {hint && <dd className="mt-0.5 text-xs text-gray-400">{hint}</dd>}
  </div>
);
