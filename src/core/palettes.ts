import type { PaletteSpec } from './types';

export const CURATED_PALETTES: PaletteSpec[] = [
  // Collectible Pastel Cel Palettes (hue-matched deep ink outlines + harmonious backdrops)
  { id: 'lavender',   name: 'Lavender',   c1: '#d8d5ff', c2: '#df85c4', c3: '#342254', bg: '#e8e4f8' },
  { id: 'ice-glass',  name: 'Ice Glass',  c1: '#eef8ff', c2: '#89c9e8', c3: '#164252', bg: '#e1f2fb' },
  { id: 'sage-clay',  name: 'Sage Clay',  c1: '#d3e5d0', c2: '#6b9470', c3: '#1e3925', bg: '#e2efe1' },
  { id: 'terracotta', name: 'Terracotta', c1: '#f6d8c8', c2: '#de8363', c3: '#4a2318', bg: '#f8ebe2' },
  { id: 'cream-ink',  name: 'Warm Cream', c1: '#e6e1d6', c2: '#9a9183', c3: '#2e271f', bg: '#f5f0e4' },
  // Bold Editorial & Hardware Palettes
  { id: 'te-orange',  name: 'Teenage',    c1: '#f5f4ef', c2: '#ff5500', c3: '#16181f', bg: '#f5ece6' },
  { id: 'mono',       name: 'Swiss Mono', c1: '#f4f5f8', c2: '#8a94a6', c3: '#14171f', bg: '#eceef2' },
  { id: 'indigo',     name: 'Indigo',     c1: '#e0e7ff', c2: '#6366f1', c3: '#181636', bg: '#e6e9fa' },
  { id: 'emerald',    name: 'Signal',     c1: '#d1fae5', c2: '#10b981', c3: '#07241c', bg: '#e2f5ec' },
  { id: 'cyan',       name: 'Blueprint',  c1: '#cffafe', c2: '#06b6d4', c3: '#0b222e', bg: '#e2f6f9' },
  { id: 'lime',       name: 'Acid Ink',   c1: '#ecfccb', c2: '#a3e635', c3: '#142008', bg: '#eff7e1' },
  { id: 'rose',       name: 'Solar',      c1: '#ffe4e6', c2: '#f43f5e', c3: '#2a0a14', bg: '#fbe8ea' }
];

export function hexToRgb01(hex: string): [number, number, number] {
  const clean = (hex || '#ffffff').replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16) / 255,
    parseInt(full.slice(2, 4), 16) / 255,
    parseInt(full.slice(4, 6), 16) / 255
  ];
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb01(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(1));
}

/** Accurate linear-sRGB -> OKLCH string for DESIGN.md & CSS exports */
export function hexToOklchCss(hex: string): string {
  const [sr, sg, sb] = hexToRgb01(hex);
  const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const r = toLin(sr), g = toLin(sg), b = toLin(sb);

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const okB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const C = Math.hypot(a, okB);
  const H = C < 1e-4 ? 0 : ((Math.atan2(okB, a) * 180) / Math.PI + 360) % 360;
  return `oklch(${(L * 100).toFixed(1)}% ${C.toFixed(3)} ${H.toFixed(1)})`;
}
