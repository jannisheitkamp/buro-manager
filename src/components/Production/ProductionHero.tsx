import { useState } from 'react';
import { cn } from '@/utils/cn';
import { useCountUp, useMounted } from '@/lib/useCountUp';
import { GoalGauge, HeroPanel } from '@/components/ui/hero';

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
  /** Aufteilung in ausgezahlt und Stornoreserve */
  split?: { paid: number; reserve: number; estimated: boolean };
};

/** Kopf der Produktionsseite: Jahresprovision, Lebenswerte gegen Ziel und der Verlauf über die Monate. */
export const ProductionHero = ({
  periodLabel, totalCommission, totalLifeValues, lifeValuesGoal, goalExpected, lifeValuesNote, months,
  contractCount, cancelledCount, forecast, split,
}: Props) => {
  const [mode, setMode] = useState<'commission' | 'lifeValues'>('commission');
  const mounted = useMounted();
  const shownCommission = useCountUp(totalCommission);
  const shownLv = useCountUp(totalLifeValues);
  const values = months.map((m) => (mode === 'commission' ? m.commission : m.lifeValues));
  const max = Math.max(...values, 1);
  const goalPct = lifeValuesGoal ? Math.round((totalLifeValues / lifeValuesGoal) * 100) : null;
  const [euros, cents] = eur.format(shownCommission).split(',');
  const behind = goalPct !== null && goalExpected !== null && goalPct < goalExpected * 100;

  return (
    <HeroPanel aria-label={`Produktion ${periodLabel}`}>
      <div className="grid items-center gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_18rem]">
        <div>
          <p className="text-sm text-gray-500 dark:text-gray-400">Provision {periodLabel}</p>
          <p className="tabular mt-2 font-display font-semibold leading-[0.9] tracking-tight" aria-label={`${eur.format(totalCommission)} Euro`}>
            <span className="text-5xl sm:text-6xl">{euros}</span>
            <span className="text-3xl text-gray-500 dark:text-gray-400 sm:text-4xl">,{cents} €</span>
          </p>
          {split && split.reserve !== 0 && (
            <p className="tabular mt-3 text-sm text-gray-500 dark:text-gray-400" title={split.estimated ? 'Ohne importierte Abrechnung geschätzt: 10 % bei Leben/BU' : 'Laut Vermittlerabrechnung'}>
              davon ausgezahlt {eur.format(split.paid)} €, Stornoreserve {eur.format(split.reserve)} €{split.estimated && <span className="text-gray-400"> (teils geschätzt)</span>}
            </p>
          )}
          <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">
            {contractCount} {contractCount === 1 ? 'Vertrag' : 'Verträge'}
            {cancelledCount > 0 && <span className="text-gray-400">, dazu {cancelledCount} storniert</span>}
          </p>
        </div>

        <div className="text-center">
          {goalPct !== null ? (
            <>
              <GoalGauge pct={goalPct} expected={goalExpected} caption="vom Jahresziel" />
              <p className="tabular mt-4 font-display text-2xl font-semibold text-brand-600 dark:text-brand-400">
                {num.format(shownLv)} <span className="font-sans text-sm font-normal text-gray-500 dark:text-gray-400">von {num.format(lifeValuesGoal)} LW</span>
              </p>
              {goalExpected !== null && goalPct < 100 && (
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {behind
                    ? <>Für heute wären {Math.round(goalExpected * 100)} % fällig</>
                    : <>Vor dem Plan, Soll heute {Math.round(goalExpected * 100)} %</>}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-sm text-gray-500 dark:text-gray-400">Lebenswerte</p>
              <p className="tabular mt-1 font-display text-5xl font-semibold text-brand-600 dark:text-brand-400">{num.format(shownLv)}</p>
              <p className="mt-2 text-xs text-gray-400">Kein Jahresziel für diese Auswahl</p>
            </>
          )}
          {lifeValuesNote && <p className="mt-1 text-xs text-gray-400">{lifeValuesNote}</p>}
        </div>
      </div>

      {forecast && <Forecast forecast={forecast} lifeValues={totalLifeValues} goal={lifeValuesGoal} />}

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
        <ol className="grid h-32 items-end gap-1.5 pt-6 sm:gap-2" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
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
    </HeroPanel>
  );
};

/** Hochrechnung: Wo landet das Jahr, wenn es so weiterläuft? */
const Forecast = ({ forecast, lifeValues, goal }: { forecast: NonNullable<Props['forecast']>; lifeValues: number; goal: number }) => {
  const pct = goal ? Math.round((forecast.lifeValues / goal) * 100) : null;
  const missing = Math.max(goal - lifeValues, 0);
  const perMonth = forecast.remainingMonths > 0 ? missing / forecast.remainingMonths : missing;
  const reached = goal > 0 && missing === 0;
  const onTrack = pct !== null && pct >= 100;
  return (
    <div className="border-t border-gray-200 dark:border-white/10 px-6 py-4 sm:px-8">
      <p className="text-xs text-gray-500 dark:text-gray-400">Hochrechnung bis 31.12., wenn es so weiterläuft</p>
      <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        <div>
          <dt className="text-2xs uppercase tracking-wide text-gray-400">Provision</dt>
          <dd className="tabular font-display text-xl font-semibold text-gray-900 dark:text-white">{eur0.format(forecast.commission)}</dd>
        </div>
        <div>
          <dt className="text-2xs uppercase tracking-wide text-gray-400">Lebenswerte</dt>
          <dd className="tabular font-display text-xl font-semibold text-gray-900 dark:text-white">{num.format(forecast.lifeValues)}</dd>
        </div>
        {pct !== null && (
          <>
            <div>
              <dt className="text-2xs uppercase tracking-wide text-gray-400">Jahresziel</dt>
              <dd className={cn('tabular font-display text-xl font-semibold', onTrack ? 'text-emerald-600 dark:text-emerald-400' : 'text-brand-600 dark:text-brand-400')}>{pct} %</dd>
            </div>
            <div>
              <dt className="text-2xs uppercase tracking-wide text-gray-400">{reached ? 'Ziel' : 'Noch nötig'}</dt>
              <dd className="tabular font-display text-xl font-semibold text-gray-900 dark:text-white">
                {reached ? 'erreicht' : <>{num.format(perMonth)} <span className="font-sans text-xs font-normal text-gray-500 dark:text-gray-400">LW / Monat</span></>}
              </dd>
              {!reached && (
                <dd className="text-2xs text-gray-400">
                  {num.format(missing)} LW in {forecast.remainingMonths} {forecast.remainingMonths === 1 ? 'Monat' : 'Monaten'}
                </dd>
              )}
            </div>
          </>
        )}
      </dl>
    </div>
  );
};
