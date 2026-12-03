import { AREAS } from '@/lib/products';

// Gemeinsame Farben für alle Diagramme
export const CHART = {
  primary: '#007AFF',
  primaryLight: '#4D9BFF',
  accent: '#FF9500',
  grid: 'rgba(134, 134, 139, 0.18)',
  tick: '#A1A1A6',
};

// Bereichs-Farben: ruhig, gut unterscheidbar, hell wie dunkel lesbar
export const CATEGORY_COLORS: Record<string, string> = Object.fromEntries(AREAS.map((a) => [a.id, a.color]));

export const tooltipStyle = {
  borderRadius: 10,
  border: '1px solid rgba(0, 0, 0, 0.06)',
  boxShadow: '0 8px 24px -12px rgba(0, 0, 0, 0.2)',
  fontSize: 12,
  padding: '6px 10px',
};
