import type {
  BaseOperator,
  FeelTokens,
  FinishSpec,
  PaletteSpec,
  PostOperator,
  RuntimeBudget,
  ScreenOperator
} from './types';
import { getContrastRatio } from './palettes';

export const BASE_OPERATORS: Array<{ id: BaseOperator; name: string; hint: string }> = [
  { id: 'iridescent', name: 'Iridescent',  hint: 'Pearlescent two-tone gradient + silver bevel + tinted ink' },
  { id: 'glass',      name: 'Glossy Cel',  hint: 'Translucent ice glass + diagonal specular bands + ink rim' },
  { id: 'clay',       name: 'Mottled Clay',hint: 'Tactile organic speckled cel bands + crisp edge glint' },
  { id: 'editorial',  name: 'Editorial',   hint: 'Flat 3-band cel fill + tinted ink edges' },
  { id: 'toon',       name: 'Poster 2T',   hint: 'Bold high-contrast 2-tone cutout' },
  { id: 'wire',       name: 'CAD Wire',    hint: 'Smoked body + glowing contour lines' },
  { id: 'aura',       name: 'Soft Aura',   hint: 'Velvety silk matte + outer glow' },
  { id: 'grain',      name: 'Silk Grain',  hint: 'Smooth tonal ramp + fine print tooth' },
  { id: 'mist',       name: 'Depth Mist',  hint: 'Atmospheric architectural depth fog' }
];

export const SCREEN_OPERATORS: Array<{ id: ScreenOperator; name: string; usesDensity: boolean }> = [
  { id: 'none',      name: 'Clean Vector', usesDensity: false },
  { id: 'led',       name: 'LED Matrix',   usesDensity: true },
  { id: 'bayer',     name: 'Bayer 4×4',    usesDensity: true },
  { id: 'bluenoise', name: 'Stipple',      usesDensity: true },
  { id: 'halftone',  name: '30° Halftone', usesDensity: true },
  { id: 'engrave',   name: 'Engraving',    usesDensity: true },
  { id: 'hatch',     name: 'Cross-Hatch',  usesDensity: true },
  { id: 'riso',      name: 'Riso 2-Plate', usesDensity: true }
];

export const POST_OPERATORS: Array<{ id: PostOperator; name: string }> = [
  { id: 'crisp',    name: 'Crisp' },
  { id: 'paper',    name: 'Paper Tooth' },
  { id: 'bleed',    name: 'Ink Bleed' },
  { id: 'scanline', name: 'Scanline' },
  { id: 'phosphor', name: 'Phosphor' },
  { id: 'register', name: 'Crop Marks' }
];

// 10 Curated Anti-Slop Finishes built on the 9 x 8 x 6 = 432 Composable Stack!
export const CURATED_FINISHES: FinishSpec[] = [
  {
    id: 'iridescent-cel',
    name: 'Iridescent Cel',
    desc: 'Pearlescent two-tone bevel + hue-matched ink outline',
    source: 'curated',
    base: 'iridescent',
    screen: 'none',
    post: 'crisp',
    params: { density: 54, edgeStrength: 0.82, contrast: 1.06, lightAngle: 38, grainAmount: 0.08 }
  },
  {
    id: 'glossy-glass',
    name: 'Glossy Glass',
    desc: 'Translucent cel glass + diagonal reflection streaks',
    source: 'curated',
    base: 'glass',
    screen: 'none',
    post: 'crisp',
    params: { density: 54, edgeStrength: 0.78, contrast: 1.08, lightAngle: 42, grainAmount: 0.05 }
  },
  {
    id: 'mottled-clay',
    name: 'Mottled Clay',
    desc: 'Organic cratered cel surface + rim glint + paper tooth',
    source: 'curated',
    base: 'clay',
    screen: 'none',
    post: 'paper',
    params: { density: 52, edgeStrength: 0.80, contrast: 1.10, lightAngle: 34, grainAmount: 0.42 }
  },
  {
    id: 'editorial-vector',
    name: 'Editorial Vector',
    desc: 'Flat 3-tone cel fill + crisp ink outlines',
    source: 'curated',
    base: 'editorial',
    screen: 'none',
    post: 'crisp',
    params: { density: 54, edgeStrength: 0.74, contrast: 1.08, lightAngle: 35, grainAmount: 0.0 }
  },
  {
    id: 'led-matrix',
    name: 'LED Matrix',
    desc: 'Nothing OS hardware dot-matrix display',
    source: 'curated',
    base: 'grain',
    screen: 'led',
    post: 'phosphor',
    params: { density: 54, edgeStrength: 0.72, contrast: 1.12, lightAngle: 35, grainAmount: 0.15 }
  },
  {
    id: 'cad-wire',
    name: 'CAD Blueprint',
    desc: 'Smoked technical shell + glowing hairline contours',
    source: 'curated',
    base: 'wire',
    screen: 'none',
    post: 'register',
    params: { density: 54, edgeStrength: 0.78, contrast: 1.10, lightAngle: 40, grainAmount: 0.12 }
  },
  {
    id: 'soft-aura',
    name: 'Soft Aura',
    desc: 'Velvety matte silk + feathered rim halo',
    source: 'curated',
    base: 'aura',
    screen: 'none',
    post: 'bleed',
    params: { density: 50, edgeStrength: 0.75, contrast: 1.0, lightAngle: 28, grainAmount: 0.18 }
  },
  {
    id: 'bayer-dither',
    name: 'Bayer Dither',
    desc: 'Crisp 1-bit / duo-tone ordered pixel screen',
    source: 'curated',
    base: 'toon',
    screen: 'bayer',
    post: 'crisp',
    params: { density: 52, edgeStrength: 0.65, contrast: 1.15, lightAngle: 32, grainAmount: 0.0 }
  },
  {
    id: 'risograph',
    name: 'Risograph 30°',
    desc: 'Offset 2-plate halftone print + paper tooth',
    source: 'curated',
    base: 'grain',
    screen: 'riso',
    post: 'paper',
    params: { density: 52, edgeStrength: 0.68, contrast: 1.08, lightAngle: 42, grainAmount: 0.35 }
  },
  {
    id: 'copper-engrave',
    name: 'Copper Plate',
    desc: 'Fine bank-note line engraving + ink edges',
    source: 'curated',
    base: 'editorial',
    screen: 'engrave',
    post: 'paper',
    params: { density: 58, edgeStrength: 0.76, contrast: 1.18, lightAngle: 25, grainAmount: 0.25 }
  }
];

export function finishUsesDensity(finish: FinishSpec): boolean {
  return finish.screen !== 'none';
}

/**
 * Dual-Target UI Compiler (0 WebGL contexts on DOM!):
 * Compiles ANY of the 288 Base x Screen x Post FinishSpecs + Palette into pure CSS custom properties
 * and razor-sharp inline SVG data-URI textures for Studio 2 (Detent Kit).
 */
export function compileFinishToCssVars(
  finish: FinishSpec,
  palette: PaletteSpec,
  feel: FeelTokens
): Record<string, string> {
  const c1 = encodeURIComponent(palette.c1);
  const c2 = encodeURIComponent(palette.c2);
  const c3 = encodeURIComponent(palette.c3);

  // Build exact screen pattern SVG for the DOM UI target!
  let screenBg = 'none';
  let screenSize = `${Math.max(8, Math.round(18 - finish.params.density * 0.12))}px`;

  if (finish.screen === 'bayer') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8' viewBox='0 0 8 8'><rect x='0' y='0' width='2' height='2' fill='${c2}'/><rect x='4' y='2' width='2' height='2' fill='${c2}'/><rect x='2' y='4' width='2' height='2' fill='${c2}'/><rect x='6' y='6' width='2' height='2' fill='${c2}'/><rect x='4' y='6' width='2' height='2' fill='${c3}' opacity='0.35'/></svg>`;
    screenBg = `url("data:image/svg+xml,${svg}")`;
    screenSize = '10px 10px';
  } else if (finish.screen === 'bluenoise') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'><circle cx='2' cy='3' r='1.1' fill='${c2}'/><circle cx='8' cy='2' r='1.0' fill='${c1}' opacity='0.7'/><circle cx='5' cy='7' r='1.2' fill='${c2}'/><circle cx='10' cy='9' r='1.1' fill='${c2}'/><circle cx='2' cy='10' r='0.9' fill='${c1}' opacity='0.6'/></svg>`;
    screenBg = `url("data:image/svg+xml,${svg}")`;
    screenSize = '12px 12px';
  } else if (finish.screen === 'halftone' || finish.screen === 'riso') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'><circle cx='3' cy='3' r='2.3' fill='${c2}'/><circle cx='9' cy='9' r='2.3' fill='${c2}'/>${
      finish.screen === 'riso'
        ? `<circle cx='4.4' cy='3.8' r='1.4' fill='${c3}' opacity='0.55'/><circle cx='10.4' cy='9.8' r='1.4' fill='${c3}' opacity='0.55'/>`
        : `<circle cx='9' cy='3' r='1.1' fill='${c3}' opacity='0.4'/>`
    }</svg>`;
    screenBg = `url("data:image/svg+xml,${svg}")`;
    screenSize = '14px 14px';
  } else if (finish.screen === 'engrave') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8' viewBox='0 0 8 8'><line x1='0' y1='2' x2='8' y2='2' stroke='${c2}' stroke-width='1.2'/><line x1='0' y1='6' x2='8' y2='6' stroke='${c3}' stroke-width='0.9' opacity='0.55'/></svg>`;
    screenBg = `url("data:image/svg+xml,${svg}")`;
    screenSize = '8px 8px';
  } else if (finish.screen === 'hatch') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 10 10'><path d='M0 10L10 0M-2 2L2 -2M8 12L12 8' stroke='${c2}' stroke-width='1' opacity='0.75'/><path d='M0 0L10 10' stroke='${c3}' stroke-width='0.8' opacity='0.4'/></svg>`;
    screenBg = `url("data:image/svg+xml,${svg}")`;
    screenSize = '10px 10px';
  } else if (finish.screen === 'led') {
    const p = Math.max(4, feel.ledPitch);
    screenBg = `radial-gradient(circle, rgba(255,255,255,0.13) 1.3px, transparent 1.6px)`;
    screenSize = `${p}px ${p}px`;
  }

  return {
    '--g-c1': palette.c1,
    '--g-c2': palette.c2,
    '--g-c3': palette.c3,
    '--g-radius': `${feel.radius}px`,
    '--g-border': `${feel.border}px`,
    '--g-depth': `${feel.depth}px`,
    '--g-pitch': `${feel.ledPitch}px`,
    '--g-spring': `${feel.springMs}ms cubic-bezier(0.22, 1.4, 0.36, 1)`,
    '--g-screen-bg': screenBg,
    '--g-screen-size': screenSize,
    '--g-edge': String(finish.params.edgeStrength)
  };
}

/** Honest live engineering budget readout for Step 4 Export & Bottom Dock */
export function computeRuntimeBudget(finish: FinishSpec, palette: PaletteSpec): RuntimeBudget {
  const isDarkUi = finish.base === 'wire' || finish.base === 'aura' || finish.base === 'mist' || finish.screen === 'led';
  const fg = isDarkUi ? palette.c1 : palette.c3;
  const bg = isDarkUi ? palette.c3 : palette.c1;
  const contrastRatio = getContrastRatio(fg, bg);
  const contrastGrade: RuntimeBudget['contrastGrade'] =
    contrastRatio >= 7.0 ? 'AAA' : contrastRatio >= 4.5 ? 'AA' : 'LOW';

  const baseKb = finish.screen === 'none' ? 1.4 : 1.9;
  const postKb = finish.post === 'crisp' ? 0.0 : 0.4;
  return {
    kbGz: Number((baseKb + postKb).toFixed(1)),
    webglContextsDom: 0,
    contrastRatio,
    contrastGrade,
    rendererTag: finish.screen === 'none' ? 'CSS + SVG' : 'CSS + Pattern'
  };
}

/**
 * Offline deterministic semantic Finish Synthesizer (instant fallback when running standalone HTML
 * without local API server — AND used to validate/sanitize live Gemini responses!).
 */
export function synthesizeFinishOffline(prompt: string): { finish: FinishSpec; palette: PaletteSpec } {
  const q = prompt.toLowerCase();
  let base: BaseOperator = 'editorial';
  let screen: ScreenOperator = 'none';
  let post: PostOperator = 'crisp';
  let c1 = '#f5f4ef', c2 = '#ff5500', c3 = '#16181f';

  if (q.includes('trinitron') || q.includes('crt') || q.includes('sony') || q.includes('retro') || q.includes('terminal') || q.includes('phosphor')) {
    base = 'mist'; screen = 'led'; post = 'scanline';
    c1 = '#d9f99d'; c2 = '#22c55e'; c3 = '#08180d';
  } else if (q.includes('metro') || q.includes('punch') || q.includes('ticket') || q.includes('japanese') || q.includes('tokyo') || q.includes('riso') || q.includes('zine')) {
    base = 'grain'; screen = 'riso'; post = 'paper';
    c1 = '#faf6eb'; c2 = '#ef4444'; c3 = '#171923';
  } else if (q.includes('blueprint') || q.includes('cad') || q.includes('wire') || q.includes('schematic') || q.includes('cyber') || q.includes('laser')) {
    base = 'wire'; screen = 'hatch'; post = 'register';
    c1 = '#cffafe'; c2 = '#06b6d4'; c3 = '#071b26';
  } else if (q.includes('bank') || q.includes('dollar') || q.includes('engrav') || q.includes('copper') || q.includes('etch') || q.includes('coin')) {
    base = 'editorial'; screen = 'engrave'; post = 'paper';
    c1 = '#f6f2e6'; c2 = '#b45309'; c3 = '#1c1917';
  } else if (q.includes('dither') || q.includes('mac') || q.includes('playdate') || q.includes('1-bit') || q.includes('gameboy') || q.includes('pixel')) {
    base = 'toon'; screen = 'bayer'; post = 'crisp';
    c1 = '#ecfccb'; c2 = '#84cc16'; c3 = '#142008';
  } else if (q.includes('aura') || q.includes('silk') || q.includes('dream') || q.includes('vapor') || q.includes('siri') || q.includes('nebula')) {
    base = 'aura'; screen = 'none'; post = 'bleed';
    c1 = '#ede9fe'; c2 = '#8b5cf6'; c3 = '#17102e';
  } else if (q.includes('led') || q.includes('nothing') || q.includes('matrix') || q.includes('dot')) {
    base = 'grain'; screen = 'led'; post = 'phosphor';
    c1 = '#f4f5f8'; c2 = '#ff3b30'; c3 = '#101218';
  } else if (q.includes('iridesc') || q.includes('pearl') || q.includes('opal') || q.includes('holo') || q.includes('lavender')) {
    base = 'iridescent'; screen = 'none'; post = 'crisp';
    c1 = '#d8d5ff'; c2 = '#df85c4'; c3 = '#342254';
  } else if (q.includes('glass') || q.includes('ice') || q.includes('acrylic') || q.includes('gloss') || q.includes('crystal')) {
    base = 'glass'; screen = 'none'; post = 'crisp';
    c1 = '#eef8ff'; c2 = '#89c9e8'; c3 = '#164252';
  } else if (q.includes('clay') || q.includes('ceramic') || q.includes('mottle') || q.includes('terracotta') || q.includes('stone') || q.includes('matcha')) {
    base = 'clay'; screen = 'none'; post = 'paper';
    c1 = '#f6d8c8'; c2 = '#de8363'; c3 = '#4a2318';
  } else if (q.includes('newspaper') || q.includes('comic') || q.includes('halftone') || q.includes('print')) {
    base = 'editorial'; screen = 'halftone'; post = 'paper';
    c1 = '#f7f4ea'; c2 = '#2563eb'; c3 = '#111827';
  } else {
    // Deterministic hash pick from prompt so any creative prompt gives a unique, tasteful recipe
    let h = 0;
    for (let i = 0; i < q.length; i++) h = (h * 31 + q.charCodeAt(i)) >>> 0;
    base = BASE_OPERATORS[h % BASE_OPERATORS.length].id;
    screen = SCREEN_OPERATORS[(h >>> 3) % SCREEN_OPERATORS.length].id;
    post = POST_OPERATORS[(h >>> 6) % POST_OPERATORS.length].id;
    const accents = ['#ff5500', '#06b6d4', '#8b5cf6', '#10b981', '#f43f5e', '#eab308'];
    c2 = accents[h % accents.length];
  }

  // Color keyword overrides
  if (q.includes('cyan') || q.includes('ice')) c2 = '#06b6d4';
  if (q.includes('orange') || q.includes('amber')) c2 = '#ff5500';
  if (q.includes('pink') || q.includes('magenta') || q.includes('rose')) c2 = '#f43f5e';
  if (q.includes('purple') || q.includes('violet') || q.includes('indigo')) c2 = '#7c3aed';
  if (q.includes('green') || q.includes('emerald') || q.includes('acid')) c2 = '#10b981';
  if (q.includes('gold') || q.includes('yellow')) c2 = '#eab308';

  const cleanTitle = prompt
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ') || 'Forged Finish';

  const id = `ai-${Date.now().toString(36)}`;
  return {
    finish: {
      id,
      name: cleanTitle,
      desc: `${base} · ${screen} · ${post}`,
      source: 'ai',
      base,
      screen,
      post,
      params: { density: 54, edgeStrength: 0.78, contrast: 1.1, lightAngle: 36, grainAmount: 0.24 }
    },
    palette: { id: `pal-${id}`, name: cleanTitle, c1, c2, c3 }
  };
}

export function sanitizeFinishFromAi(raw: Record<string, unknown>, fallbackPrompt: string): { finish: FinishSpec; palette: PaletteSpec } {
  const fb = synthesizeFinishOffline(fallbackPrompt);
  const validBase = new Set<BaseOperator>(['editorial', 'toon', 'wire', 'aura', 'grain', 'mist', 'iridescent', 'glass', 'clay']);
  const validScreen = new Set<ScreenOperator>(['none', 'halftone', 'bayer', 'bluenoise', 'led', 'engrave', 'hatch', 'riso']);
  const validPost = new Set<PostOperator>(['crisp', 'paper', 'bleed', 'scanline', 'phosphor', 'register']);
  const hexOk = (v: unknown, def: string) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : def);

  const base = validBase.has(raw.base as BaseOperator) ? (raw.base as BaseOperator) : fb.finish.base;
  const screen = validScreen.has(raw.screen as ScreenOperator) ? (raw.screen as ScreenOperator) : fb.finish.screen;
  const post = validPost.has(raw.post as PostOperator) ? (raw.post as PostOperator) : fb.finish.post;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 24) : fb.finish.name;

  const id = `ai-${Date.now().toString(36)}`;
  return {
    finish: {
      id,
      name,
      desc: `${base} · ${screen} · ${post}`,
      source: 'ai',
      base,
      screen,
      post,
      params: {
        density: Math.max(24, Math.min(88, Math.round(Number(raw.density) || 54))),
        edgeStrength: Math.max(0.15, Math.min(1.0, Number(raw.edgeStrength) || 0.74)),
        contrast: Math.max(0.65, Math.min(1.65, Number(raw.contrast) || 1.1)),
        lightAngle: 36,
        grainAmount: Math.max(0, Math.min(1, Number(raw.grainAmount) || 0.22))
      }
    },
    palette: {
      id: `pal-${id}`,
      name,
      c1: hexOk(raw.c1, fb.palette.c1),
      c2: hexOk(raw.c2, fb.palette.c2),
      c3: hexOk(raw.c3, fb.palette.c3)
    }
  };
}
