// Dokument-Scan im Browser: Foto laden, Dokument finden, aufhellen wie ein Scanner und als PDF ausgeben.
// Alles läuft auf dem Gerät, kein Bild verlässt den Browser vor dem Speichern.

export type ScanFilter = 'scan' | 'color' | 'original';
/** Ausschnitt als Anteile 0…1 des gedrehten Bildes */
export type Crop = { x: number; y: number; w: number; h: number };
export type ScanPage = { id: string; source: HTMLCanvasElement; rotation: 0 | 90 | 180 | 270; crop: Crop; filter: ScanFilter };

const MAX_SIDE = 2000;
export const FULL: Crop = { x: 0, y: 0, w: 1, h: 1 };

/** Foto (auch vom Handy, Ausrichtung nach EXIF) als Canvas, längste Seite höchstens 2000 px */
export async function loadImage(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * scale);
  c.height = Math.round(bitmap.height * scale);
  c.getContext('2d')!.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close?.();
  return c;
}

export function rotate(src: HTMLCanvasElement, deg: ScanPage['rotation']): HTMLCanvasElement {
  if (!deg) return src;
  const c = document.createElement('canvas');
  const swap = deg === 90 || deg === 270;
  c.width = swap ? src.height : src.width;
  c.height = swap ? src.width : src.height;
  const ctx = c.getContext('2d')!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

const lum = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

/** Schwelle nach Otsu: trennt helles Papier vom dunkleren Hintergrund */
export function otsu(hist: number[], total: number): number {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  return threshold;
}

/**
 * Helles Rechteck im Bild finden (Papier auf Tisch). Liefert den ganzen Bereich,
 * wenn nichts Eindeutiges zu sehen ist, z. B. weißes Blatt auf weißem Tisch.
 */
export function detectDocument(src: HTMLCanvasElement): Crop {
  const w = 160;
  const h = Math.max(1, Math.round((src.height / src.width) * w));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  const hist = new Array(256).fill(0);
  for (let p = 0; p < w * h; p++) {
    gray[p] = lum(d, p * 4);
    hist[Math.round(gray[p])]++;
  }
  const t = otsu(hist, w * h);
  const rows = new Array(h).fill(0);
  const cols = new Array(w).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (gray[y * w + x] > t) { rows[y]++; cols[x]++; }
  const span = (arr: number[], len: number) => {
    const hit = arr.map((v) => v / len > 0.35);
    const a = hit.indexOf(true);
    const b = hit.lastIndexOf(true);
    return a < 0 ? null : [a, b + 1] as const;
  };
  const ys = span(rows, w);
  const xs = span(cols, h);
  if (!ys || !xs) return FULL;
  const crop = { x: xs[0] / w, y: ys[0] / h, w: (xs[1] - xs[0]) / w, h: (ys[1] - ys[0]) / h };
  const area = crop.w * crop.h;
  if (area < 0.2 || area > 0.95) return FULL;
  // knapp nach innen setzen: die Kante im verkleinerten Bild enthält noch etwas Tisch
  const inset = 1.5 / w;
  return { x: crop.x + inset, y: crop.y + inset, w: crop.w - 2 * inset, h: crop.h - 2 * inset };
}

/** Wie ein Scanner: ungleichmäßige Beleuchtung ausgleichen, Hintergrund weiß, Schrift dunkel */
function scanFilter(img: ImageData, color: boolean) {
  const { width: w, height: h, data: d } = img;
  // Hintergrund-Helligkeit je Block (hellster Wert), dann weich interpolieren
  const B = 32;
  const bw = Math.ceil(w / B), bh = Math.ceil(h / B);
  const bg = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++)
    for (let bx = 0; bx < bw; bx++) {
      const vals: number[] = [];
      for (let y = by * B; y < Math.min(h, (by + 1) * B); y += 4)
        for (let x = bx * B; x < Math.min(w, (bx + 1) * B); x += 4) vals.push(lum(d, (y * w + x) * 4));
      vals.sort((a, b) => a - b);
      bg[by * bw + bx] = Math.max(60, vals[Math.floor(vals.length * 0.9)] || 255);
    }
  const at = (bx: number, by: number) => bg[Math.min(bh - 1, Math.max(0, by)) * bw + Math.min(bw - 1, Math.max(0, bx))];
  for (let y = 0; y < h; y++) {
    const fy = y / B - 0.5;
    const y0 = Math.floor(fy), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = x / B - 0.5;
      const x0 = Math.floor(fx), tx = fx - x0;
      const b = (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
      const i = (y * w + x) * 4;
      if (color) {
        for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, (d[i + k] / b) * 255 * 1.02);
      } else {
        // Kontrast: leicht gekrümmt, damit Schrift satt schwarz und Papier weiß wird
        const v = Math.min(1, (lum(d, i) / b) * 1.05);
        const out = v > 0.92 ? 255 : Math.round(255 * Math.pow(v, 2.2));
        d[i] = d[i + 1] = d[i + 2] = out;
      }
    }
  }
}

/** Fertige Seite: gedreht, zugeschnitten, gefiltert */
export function renderPage(p: ScanPage): HTMLCanvasElement {
  const r = rotate(p.source, p.rotation);
  const sx = Math.round(p.crop.x * r.width), sy = Math.round(p.crop.y * r.height);
  const sw = Math.max(1, Math.round(p.crop.w * r.width)), sh = Math.max(1, Math.round(p.crop.h * r.height));
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(r, sx, sy, sw, sh, 0, 0, sw, sh);
  if (p.filter !== 'original') {
    const img = ctx.getImageData(0, 0, sw, sh);
    scanFilter(img, p.filter === 'color');
    ctx.putImageData(img, 0, 0);
  }
  return c;
}

/** Seiten als PDF im A4-Format (Hoch- oder Querformat je Seite) */
export async function pagesToPdf(pages: HTMLCanvasElement[]): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  let doc: InstanceType<typeof jsPDF> | null = null;
  for (const c of pages) {
    const landscape = c.width > c.height;
    const [pw, ph] = landscape ? [297, 210] : [210, 297];
    if (!doc) doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
    else doc.addPage('a4', landscape ? 'landscape' : 'portrait');
    const m = 6;
    const scale = Math.min((pw - 2 * m) / c.width, (ph - 2 * m) / c.height);
    const w = c.width * scale, h = c.height * scale;
    doc.addImage(c.toDataURL('image/jpeg', 0.8), 'JPEG', (pw - w) / 2, (ph - h) / 2, w, h, undefined, 'FAST');
  }
  if (!doc) throw new Error('Keine Seiten');
  return doc.output('blob');
}

export const scanFileName = (label: string) => {
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const clean = label.trim().replace(/[\\/:*?"<>|]+/g, '').slice(0, 80) || 'Scan';
  return /\.pdf$/i.test(clean) ? clean : `${clean} ${stamp}.pdf`;
};
