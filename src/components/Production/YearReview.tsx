import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { areaLabel } from '@/lib/products';
import { CountUp } from '@/components/ui/hero';
import { changePct, type YearReview as Review } from '@/lib/yearReview';
import { cn } from '@/utils/cn';

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const eur0 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const int = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

type Slide = { key: string; bg: string; body: React.ReactNode };

const Kicker = ({ children }: { children: React.ReactNode }) => (
  <p className="text-sm font-semibold uppercase tracking-[0.18em] text-white/70">{children}</p>
);
const Big = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn('font-display text-6xl font-bold leading-none tracking-tight text-white sm:text-7xl', className)}>{children}</div>
);
const Line = ({ children }: { children: React.ReactNode }) => <p className="text-lg leading-snug text-white/85 sm:text-xl">{children}</p>;

function buildSlides(r: Review, name: string): Slide[] {
  const first = name.split(' ')[0] || name;
  const slides: Slide[] = [];
  const contractsDelta = changePct(r.contracts, r.previous?.contracts);
  const commissionDelta = changePct(r.commission, r.previous?.commission);

  slides.push({
    key: 'intro',
    bg: 'from-brand-700 via-brand-600 to-sky-400',
    body: (
      <>
        <Kicker>Jahresrückblick</Kicker>
        <Big className="text-7xl sm:text-8xl">{r.year}</Big>
        <Line>{first}, das war dein Jahr im Antragsbuch. Tippe, um weiterzublättern.</Line>
      </>
    ),
  });

  if (r.contracts === 0) {
    slides.push({
      key: 'empty',
      bg: 'from-gray-800 to-gray-600',
      body: (
        <>
          <Kicker>Anträge</Kicker>
          <Big>0</Big>
          <Line>Für {r.year} sind noch keine eigenen Verträge erfasst. Nächstes Jahr wird hier mehr stehen.</Line>
        </>
      ),
    });
    return slides;
  }

  slides.push({
    key: 'contracts',
    bg: 'from-emerald-700 via-emerald-600 to-teal-400',
    body: (
      <>
        <Kicker>Anträge eingereicht</Kicker>
        <Big><CountUp value={r.contracts} /></Big>
        <Line>
          Davon sind <strong>{r.policed}</strong> schon policiert.
          {contractsDelta !== null && <> Das sind <strong>{contractsDelta >= 0 ? `+${contractsDelta}` : contractsDelta} %</strong> gegenüber {r.year - 1}.</>}
        </Line>
      </>
    ),
  });

  slides.push({
    key: 'lv',
    bg: 'from-indigo-800 via-brand-600 to-cyan-400',
    body: (
      <>
        <Kicker>Lebenswerte</Kicker>
        <Big><CountUp value={r.lifeValues} /></Big>
        {r.goalPct !== null ? (
          <>
            <div className="h-3 w-full overflow-hidden rounded-full bg-white/20">
              <motion.div
                className="h-full rounded-full bg-white"
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(r.goalPct, 100)}%` }}
                transition={{ duration: 1.2, ease: 'easeOut', delay: 0.3 }}
              />
            </div>
            <Line>
              <strong>{r.goalPct} %</strong> von deinem Jahresziel ({int.format(r.goal)}).
              {r.goalPct >= 100 ? ' Ziel geknackt!' : ''}
            </Line>
          </>
        ) : (
          <Line>Stand laut Antragsbuch, mit den Korrekturen aus der Monatsliste.</Line>
        )}
      </>
    ),
  });

  slides.push({
    key: 'commission',
    bg: 'from-amber-600 via-orange-500 to-yellow-400',
    body: (
      <>
        <Kicker>Provision</Kicker>
        <Big><CountUp value={r.commission} format="eur" /></Big>
        <Line>
          Ohne Stornos gerechnet.
          {commissionDelta !== null && <> Im Vergleich zu {r.year - 1}: <strong>{commissionDelta >= 0 ? `+${commissionDelta}` : commissionDelta} %</strong>.</>}
        </Line>
      </>
    ),
  });

  if (r.bestMonth) {
    const max = Math.max(...r.monthlyLv, 1);
    slides.push({
      key: 'best-month',
      bg: 'from-fuchsia-700 via-pink-600 to-rose-400',
      body: (
        <>
          <Kicker>Dein stärkster Monat</Kicker>
          <Big>{MONTHS[r.bestMonth.month]}</Big>
          <Line>
            <strong>{int.format(r.bestMonth.lifeValues)}</strong> Lebenswerte aus {r.bestMonth.contracts} {r.bestMonth.contracts === 1 ? 'Antrag' : 'Anträgen'}.
          </Line>
          <div className="flex h-28 items-end gap-1.5" aria-hidden>
            {r.monthlyLv.map((v, i) => (
              <motion.div
                key={i}
                className={cn('flex-1 rounded-t-md', i === r.bestMonth!.month ? 'bg-white' : 'bg-white/30')}
                initial={{ height: 0 }}
                animate={{ height: `${Math.max((Math.max(v, 0) / max) * 100, 3)}%` }}
                transition={{ duration: 0.7, delay: 0.2 + i * 0.04 }}
              />
            ))}
          </div>
        </>
      ),
    });
  }

  if (r.topCategory) {
    slides.push({
      key: 'top',
      bg: 'from-teal-800 via-teal-600 to-emerald-400',
      body: (
        <>
          <Kicker>Deine Top-Sparte</Kicker>
          <Big className="text-5xl sm:text-6xl">{areaLabel(r.topCategory.id)}</Big>
          <Line>
            {r.topCategory.count} {r.topCategory.count === 1 ? 'Vertrag' : 'Verträge'} mit {eur0.format(r.topCategory.commission)} Provision.
            {r.topProduct && <> Am häufigsten: <strong>{r.topProduct.name}</strong> ({r.topProduct.count}×).</>}
          </Line>
        </>
      ),
    });
  }

  if (r.biggest) {
    slides.push({
      key: 'biggest',
      bg: 'from-violet-800 via-brand-700 to-indigo-400',
      body: (
        <>
          <Kicker>Dein größter Vertrag</Kicker>
          <Big><CountUp value={r.biggest.commission} format="eur" /></Big>
          <Line><strong>{r.biggest.product}</strong> im {MONTHS[r.biggest.month]}.</Line>
        </>
      ),
    });
  }

  if (r.favoriteWeekday || r.longestWeekStreak > 1) {
    slides.push({
      key: 'habits',
      bg: 'from-sky-700 via-sky-500 to-cyan-300',
      body: (
        <>
          <Kicker>Dein Rhythmus</Kicker>
          {r.favoriteWeekday && (
            <>
              <Big className="text-5xl sm:text-6xl">{WEEKDAYS[r.favoriteWeekday.day]}</Big>
              <Line>war dein Antragstag: {r.favoriteWeekday.count} Einreichungen.</Line>
            </>
          )}
          {r.longestWeekStreak > 1 && (
            <Line>
              Längste Serie: <strong>{r.longestWeekStreak} Wochen am Stück</strong> mit mindestens einem Antrag.
            </Line>
          )}
        </>
      ),
    });
  }

  slides.push({
    key: 'storno',
    bg: r.stornoRate <= 10 ? 'from-emerald-800 via-green-600 to-lime-400' : 'from-gray-800 via-gray-700 to-gray-500',
    body: (
      <>
        <Kicker>Stornoquote</Kicker>
        <Big>{int.format(r.stornoRate)} %</Big>
        <Line>
          {r.cancelled === 0
            ? 'Kein einziger Storno. Stark!'
            : `${r.cancelled} ${r.cancelled === 1 ? 'Vertrag wurde' : 'Verträge wurden'} storniert. ${r.stornoRate <= 10 ? 'Sehr solide.' : 'Da geht nächstes Jahr noch was.'}`}
        </Line>
      </>
    ),
  });

  if (r.team.members > 1) {
    slides.push({
      key: 'team',
      bg: 'from-brand-900 via-brand-700 to-brand-500',
      body: (
        <>
          <Kicker>Zusammen als Team</Kicker>
          <Big><CountUp value={r.team.contracts} /></Big>
          <Line>
            Anträge von {r.team.members} Kolleginnen und Kollegen, {int.format(r.team.lifeValues)} Lebenswerte und {eur0.format(r.team.commission)} Provision.
            {r.team.rank !== null && r.team.rank <= 3 && <> Du bist auf <strong>Platz {r.team.rank}</strong> der Rangliste{r.team.rank === 1 ? ' – ganz vorn!' : '.'}</>}
          </Line>
        </>
      ),
    });
  }

  slides.push({
    key: 'summary',
    bg: 'from-gray-900 via-gray-800 to-brand-800',
    body: (
      <>
        <Kicker>Dein Jahr {r.year}</Kicker>
        <div className="grid grid-cols-2 gap-3">
          {[
            ['Anträge', int.format(r.contracts)],
            ['Lebenswerte', int.format(r.lifeValues)],
            ['Provision', eur0.format(r.commission)],
            ['Zielerreichung', r.goalPct !== null ? `${r.goalPct} %` : '–'],
            ['Top-Monat', r.bestMonth ? MONTHS[r.bestMonth.month] : '–'],
            ['Top-Sparte', r.topCategory ? areaLabel(r.topCategory.id) : '–'],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-white/10 p-4 backdrop-blur">
              <p className="text-xs font-medium uppercase tracking-wider text-white/60">{label}</p>
              <p className="mt-1 font-display text-lg font-semibold leading-tight text-white">{value}</p>
            </div>
          ))}
        </div>
        <Line>Danke für deinen Einsatz. Auf ein starkes {r.year + 1}!</Line>
      </>
    ),
  });

  return slides;
}

export function YearReview({ open, onClose, review, name }: { open: boolean; onClose: () => void; review: Review; name: string }) {
  const slides = useMemo(() => buildSlides(review, name), [review, name]);
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);

  useEffect(() => {
    if (open) setIndex(0);
  }, [open, review.year]);

  const go = useCallback(
    (step: number) => {
      setDir(step);
      setIndex((i) => {
        const next = i + step;
        if (next >= slides.length) {
          onClose();
          return i;
        }
        return Math.max(0, next);
      });
    },
    [slides.length, onClose],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, go, onClose]);

  if (!open) return null;
  const slide = slides[Math.min(index, slides.length - 1)];

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Jahresrückblick ${review.year}`} className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className={cn('relative flex h-full w-full flex-col overflow-hidden bg-gradient-to-br transition-colors duration-500 sm:h-[44rem] sm:max-h-[92vh] sm:w-[26rem] sm:rounded-3xl sm:shadow-2xl', slide.bg)}>
        {/* Fortschritt */}
        <div className="absolute inset-x-0 top-0 z-20 flex gap-1 px-3 pt-3">
          {slides.map((s, i) => (
            <div key={s.key} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
              <div className={cn('h-full bg-white transition-all duration-300', i <= index ? 'w-full' : 'w-0')} />
            </div>
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label="Schließen" className="absolute right-3 top-6 z-30 rounded-full p-2 text-white/80 hover:bg-white/15 hover:text-white">
          <X className="h-5 w-5" />
        </button>

        {/* Tippen links/rechts zum Blättern */}
        <button type="button" aria-label="Zurück" onClick={() => go(-1)} className="absolute inset-y-0 left-0 z-10 w-1/3 cursor-w-resize focus:outline-none" />
        <button type="button" aria-label="Weiter" onClick={() => go(1)} className="absolute inset-y-0 right-0 z-10 w-2/3 cursor-e-resize focus:outline-none" />

        <AnimatePresence mode="wait" custom={dir}>
          <motion.div
            key={slide.key}
            custom={dir}
            initial={{ opacity: 0, x: dir * 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -40 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="pointer-events-none relative flex flex-1 flex-col justify-center gap-5 px-8 pb-16 pt-14"
          >
            {slide.body}
          </motion.div>
        </AnimatePresence>

        <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between px-4 pb-4 text-white/70">
          <button type="button" onClick={() => go(-1)} disabled={index === 0} aria-label="Vorherige Seite" className="rounded-full p-2 hover:bg-white/15 disabled:opacity-0">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="text-xs tabular-nums">{index + 1} / {slides.length}</span>
          <button type="button" onClick={() => go(1)} aria-label={index === slides.length - 1 ? 'Schließen' : 'Nächste Seite'} className="rounded-full p-2 hover:bg-white/15">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
