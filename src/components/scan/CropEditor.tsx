import { useMemo, useRef, useState } from 'react';
import { Maximize, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui';
import { FULL, type Crop } from '@/lib/scan';

type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'move';
const MIN = 0.08;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

/** Ausschnitt mit Ecken zum Ziehen festlegen (Maus und Finger) */
export function CropEditor({ image, crop, onDone, onCancel, onAuto }: { image: HTMLCanvasElement; crop: Crop; onDone: (c: Crop) => void; onCancel: () => void; onAuto: () => Crop }) {
  const [c, setC] = useState<Crop>(crop);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ handle: Handle; x: number; y: number; start: Crop } | null>(null);
  const src = useMemo(() => image.toDataURL('image/jpeg', 0.8), [image]);

  const down = (handle: Handle) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { handle, x: e.clientX, y: e.clientY, start: c };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const r = box.current?.getBoundingClientRect();
    if (!d || !r) return;
    const dx = (e.clientX - d.x) / r.width;
    const dy = (e.clientY - d.y) / r.height;
    const s = d.start;
    let { x, y, w, h } = s;
    if (d.handle === 'move') {
      x = clamp(s.x + dx, 0, 1 - s.w);
      y = clamp(s.y + dy, 0, 1 - s.h);
    } else {
      const right = s.x + s.w, bottom = s.y + s.h;
      if (d.handle.includes('w')) { x = clamp(s.x + dx, 0, right - MIN); w = right - x; }
      if (d.handle.includes('e')) { w = clamp(s.w + dx, MIN, 1 - s.x); }
      if (d.handle.includes('n')) { y = clamp(s.y + dy, 0, bottom - MIN); h = bottom - y; }
      if (d.handle.includes('s')) { h = clamp(s.h + dy, MIN, 1 - s.y); }
    }
    setC({ x, y, w, h });
  };
  const up = () => (drag.current = null);

  const pct = (v: number) => `${v * 100}%`;
  const corner = (handle: Handle, left: number, top: number, label: string) => (
    <button
      type="button"
      aria-label={label}
      onPointerDown={down(handle)}
      className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-white bg-brand-600 shadow-md"
      style={{ left: pct(left), top: pct(top) }}
    />
  );

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600 dark:text-gray-300">Ecken auf die Blattkanten ziehen. Der Bereich außerhalb wird abgeschnitten.</p>
      <div className="flex justify-center rounded-xl bg-gray-900 p-4">
        <div ref={box} className="relative touch-none select-none" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <img src={src} alt="Seite zum Zuschneiden" className="block max-h-[60vh] max-w-full" draggable={false} />
          {/* abgedunkelter Rand */}
          <div className="pointer-events-none absolute inset-0" style={{ boxShadow: 'none' }}>
            <div className="absolute bg-black/55" style={{ left: 0, top: 0, right: 0, height: pct(c.y) }} />
            <div className="absolute bg-black/55" style={{ left: 0, top: pct(c.y + c.h), right: 0, bottom: 0 }} />
            <div className="absolute bg-black/55" style={{ left: 0, top: pct(c.y), width: pct(c.x), height: pct(c.h) }} />
            <div className="absolute bg-black/55" style={{ left: pct(c.x + c.w), top: pct(c.y), right: 0, height: pct(c.h) }} />
          </div>
          <div
            role="presentation"
            onPointerDown={down('move')}
            className="absolute cursor-move touch-none border-2 border-white/90"
            style={{ left: pct(c.x), top: pct(c.y), width: pct(c.w), height: pct(c.h) }}
          />
          {corner('nw', c.x, c.y, 'Ecke oben links')}
          {corner('ne', c.x + c.w, c.y, 'Ecke oben rechts')}
          {corner('sw', c.x, c.y + c.h, 'Ecke unten links')}
          {corner('se', c.x + c.w, c.y + c.h, 'Ecke unten rechts')}
        </div>
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" icon={Wand2} onClick={() => setC(onAuto())}>Automatisch</Button>
          <Button size="sm" variant="secondary" icon={Maximize} onClick={() => setC(FULL)}>Ganzes Bild</Button>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={onCancel}>Abbrechen</Button>
          <Button size="sm" onClick={() => onDone(c)}>Übernehmen</Button>
        </div>
      </div>
    </div>
  );
}
