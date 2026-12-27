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
  { id: 'grain',      name: 'Silk Grain',   hint: 'Smooth tonal ramp + fine print tooth' },
  { id: 'editorial',  name: 'Solid Matte',  hint: 'Crisp 3-band hardware surface + ink edges' },
  { id: 'toon',       name: 'Poster 2T',    hint: 'Bold high-contrast 2-tone cutout' },
  { id: 'wire',       name: 'CAD Wire',     hint: 'Smoked body + glowing contour lines' },
  { id: 'mist',       name: 'Depth Mist',   hint: 'Atmospheric architectural depth fog' },
  { id: 'aura',       name: 'Soft Aura',    hint: 'Velvety silk matte + outer glow' },
  { id: 'glass',      name: 'Glossy Cel',   hint: 'Translucent glass + diagonal reflection bands' },
  { id: 'clay',       name: 'Mottled Clay', hint: 'Organic speckled matte surface' },
  { id: 'iridescent', name: 'Iridescent',   hint: 'Pearlescent two-tone bevel + ink edge' }
];

export const SCREEN_OPERATORS: Array<{ id: ScreenOperator; name: string; usesDensity: boolean }> = [
  { id: 'led',       name: 'LED Matrix',   usesDensity: true },
  { id: 'sqled',     name: 'Pixel OLED',   usesDensity: true },
  { id: 'subpixel',  name: 'RGB Subpixel', usesDensity: true },
  { id: 'perf',      name: 'Perf Solid',   usesDensity: true },
  { id: 'blocks',    name: 'Block Shade',  usesDensity: true },
  { id: 'braille',   name: 'Braille 2×4',  usesDensity: true },
  { id: 'hexgrid',   name: 'Hex Matrix',   usesDensity: true },
  { id: 'louvers',   name: 'VFD Bars',     usesDensity: true },
  { id: 'cross',     name: 'Plus Reticle', usesDensity: true },
  { id: 'bayer',     name: 'Bayer 4×4',    usesDensity: true },
  { id: 'segments',  name: 'Tile Grid',    usesDensity: true },
  { id: 'bluenoise', name: 'Stipple',      usesDensity: true },
  { id: 'halftone',  name: '30° Halftone', usesDensity: true },
  { id: 'none',      name: 'Clean Solid',  usesDensity: false },
  { id: 'engrave',   name: 'Engraving',    usesDensity: true },
  { id: 'hatch',     name: 'Cross-Hatch',  usesDensity: true },
  { id: 'riso',      name: 'Riso 2-Plate', usesDensity: true }
];

export const POST_OPERATORS: Array<{ id: PostOperator; name: string }> = [
  { id: 'crisp',    name: 'Crisp' },
  { id: 'phosphor', name: 'Phosphor' },
  { id: 'scanline', name: 'Scanline' },
  { id: 'register', name: 'Crop Marks' },
  { id: 'paper',    name: 'Paper Tooth' },
  { id: 'bleed',    name: 'Ink Bleed' }
];

// 12 Curated DETENT Matrix & Solid-Matrix Hardware Materials (9 x 17 x 6 = 918 stack!)
export const CURATED_FINISHES: FinishSpec[] = [
  {
    id: 'led-matrix',
    name: 'LED Matrix',
    desc: 'Circular OLED dot-matrix diodes + phosphor glow',
    source: 'curated',
    base: 'grain',
    screen: 'led',
    post: 'phosphor',
    params: { density: 58, edgeStrength: 0.68, contrast: 1.24, lightAngle: 35, grainAmount: 0.10 }
  },
  {
    id: 'pixel-oled',
    name: 'Pixel OLED',
    desc: 'Dense rounded-square micro-OLED display tiles',
    source: 'curated',
    base: 'grain',
    screen: 'sqled',
    post: 'phosphor',
    params: { density: 56, edgeStrength: 0.70, contrast: 1.22, lightAngle: 38, grainAmount: 0.08 }
  },
  {
    id: 'perf-solid',
    name: 'Perf Solid',
    desc: 'Solid machined body with fine Braun acoustic micro-perforation',
    source: 'curated',
    base: 'editorial',
    screen: 'perf',
    post: 'crisp',
    params: { density: 58, edgeStrength: 0.72, contrast: 1.12, lightAngle: 36, grainAmount: 0.0 }
  },
  {
    id: 'rgb-subpixel',
    name: 'RGB Subpixel',
    desc: 'Macro OLED glowing R·G·B tri-stripe subpixel aperture grille',
    source: 'curated',
    base: 'grain',
    screen: 'subpixel',
    post: 'phosphor',
    params: { density: 50, edgeStrength: 0.72, contrast: 1.24, lightAngle: 36, grainAmount: 0.06 }
  },
  {
    id: 'block-shade',
    name: 'Block Shade',
    desc: 'OpenCode-inspired 4-tier stepped terminal density blocks',
    source: 'curated',
    base: 'toon',
    screen: 'blocks',
    post: 'crisp',
    params: { density: 54, edgeStrength: 0.66, contrast: 1.24, lightAngle: 34, grainAmount: 0.0 }
  },
  {
    id: 'braille-dots',
    name: 'Braille Dots',
    desc: '2×4 sub-dot Braille pin matrix with phosphor bloom',
    source: 'curated',
    base: 'grain',
    screen: 'braille',
    post: 'phosphor',
    params: { density: 46, edgeStrength: 0.66, contrast: 1.28, lightAngle: 35, grainAmount: 0.06 }
  },
  {
    id: 'hex-matrix',
    name: 'Hex Matrix',
    desc: '6-fold glowing honeycomb micro-LED lattice',
    source: 'curated',
    base: 'grain',
    screen: 'hexgrid',
    post: 'phosphor',
    params: { density: 54, edgeStrength: 0.68, contrast: 1.22, lightAngle: 42, grainAmount: 0.08 }
  },
  {
    id: 'vfd-bars',
    name: 'VFD Bars',
    desc: 'Segmented horizontal vacuum-fluorescent display slats',
    source: 'curated',
    base: 'grain',
    screen: 'louvers',
    post: 'phosphor',
    params: { density: 52, edgeStrength: 0.66, contrast: 1.24, lightAngle: 32, grainAmount: 0.08 }
  },
  {
    id: 'plus-reticle',
    name: 'Plus Reticle',
    desc: 'Geometric + crosshair micro-diode instrument matrix',
    source: 'curated',
    base: 'grain',
    screen: 'cross',
    post: 'crisp',
    params: { density: 48, edgeStrength: 0.64, contrast: 1.22, lightAngle: 38, grainAmount: 0.0 }
  },
  {
    id: 'bayer-dither',
    name: 'Bayer 4×4',
    desc: 'Sharp 1-bit / duo-tone ordered hardware pixel matrix',
    source: 'curated',
    base: 'toon',
    screen: 'bayer',
    post: 'crisp',
    params: { density: 52, edgeStrength: 0.65, contrast: 1.18, lightAngle: 32, grainAmount: 0.0 }
  },
  {
    id: 'wire-matrix',
    name: 'Wire Matrix',
    desc: 'Smoked CAD shell igniting rim LED diodes + crop marks',
    source: 'curated',
    base: 'wire',
    screen: 'led',
    post: 'register',
    params: { density: 58, edgeStrength: 0.82, contrast: 1.16, lightAngle: 40, grainAmount: 0.06 }
  },
  {
    id: 'scan-monolith',
    name: 'Scan Monolith',
    desc: 'Solid tiled hardware surface behind CRT aperture scanlines',
    source: 'curated',
    base: 'editorial',
    screen: 'segments',
    post: 'scanline',
    params: { density: 52, edgeStrength: 0.72, contrast: 1.14, lightAngle: 36, grainAmount: 0.04 }
  }
];

export function finishUsesDensity(finish: FinishSpec): boolean {
  return finish.screen !== 'none';
}

const MATRIX_DARK_SCREENS = new Set<ScreenOperator>([
  'led',
  'sqled',
  'subpixel',
  'hexgrid',
  'louvers',
  'cross',
  'blocks',
  'braille'
]);

/**
 * Dual-Target UI Compiler (0 WebGL contexts on DOM!):
 * Compiles ANY of the 918 Base x Screen x Post FinishSpecs + Palette into pure CSS custom properties
 * and razor-sharp inline SVG data-URI textures.
 */
export function compileFinishToCssVars(
  finish: FinishSpec,
  palette: PaletteSpec,
  feel: FeelTokens
): Record<string, string> {
  const c1 = encodeURIComponent(palette.c1);
  const c2 = encodeURIComponent(palette.c2);
  const c3 = encodeURIComponent(palette.c3);

  let screenBg = 'none';
  let screenSize = `${Math.max(8, Math.round(18 - finish.params.density * 0.12))}px`;

  if (finish.screen === 'bayer' || finish.screen === 'blocks') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8' viewBox='0 0 8 8'><rect x='0' y='0' width='2' height='2' fill='${c2}'/><rect x='4' y='2' width='2' height='2' fill='${c2}'/><rect x='2' y='4' width='2' height='2' fill='${c2}'/><rect x='6' y='6' width='2' height='2' fill='${c2}'/><rect x='4' y='6' width='2' height='2' fill='${c3}' opacity='0.35'/></svg>`;
    screenBg = `url("data:image/svg+xml,${svg}")`;
    screenSize = '10px 10px';
  } else if (finish.screen === 'bluenoise' || finish.screen === 'braille') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'><circle cx='2' cy='3' r='1.1' fill='${c2}'/><circle cx='8' cy='2' r='1.0' fill='${c1}' opacity='0.7'/><circle cx='5' cy='7' r='1.2' fill='${c2}'/><circle cx='10' cy='9' r='1.1' fill='${c2}'/><circle cx='2' cy='10' r='0.9' fill='${c1}' opacity='0.6'/></svg>`;
    screenBg = `url("data:image/svg+xml,${svg}")`;
    screenSize = '12px 12px';
  } else if (finish.screen === 'halftone' || finish.screen === 'riso' || finish.screen === 'perf') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'><circle cx='3' cy='3' r='2.1' fill='${c2}'/><circle cx='9' cy='9' r='2.1' fill='${c2}'/>${
      finish.screen === 'riso'
        ? `<circle cx='4.4' cy='3.8' r='1.4' fill='${c3}' opacity='0.55'/><circle cx='10.4' cy='9.8' r='1.4' fill='${c3}' opacity='0.55'/>`
        : `<circle cx='9' cy='3' r='1.1' fill='${c3}' opacity='0.4'/>`
    }</svg>`;
    screenBg = `url("data:image/svg+xml,${svg}")`;
    screenSize = '14px 14px';
  } else if (finish.screen === 'engrave' || finish.screen === 'louvers') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8' viewBox='0 0 8 8'><line x1='0' y1='2' x2='8' y2='2' stroke='${c2}' stroke-width='1.4'/><line x1='0' y1='6' x2='8' y2='6' stroke='${c3}' stroke-width='0.9' opacity='0.55'/></svg>`;
    screenBg = `url("data:image/svg+xml,${svg}")`;
    screenSize = '8px 8px';
  } else if (finish.screen === 'hatch' || finish.screen === 'cross' || finish.screen === 'segments') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 10 10'><path d='M0 5H10M5 0V10' stroke='${c2}' stroke-width='0.9' opacity='0.65'/></svg>`;
    screenBg = `url("data:image/svg+xml,${svg}")`;
    screenSize = '10px 10px';
  } else if (finish.screen === 'subpixel') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='9' height='9' viewBox='0 0 9 9'><rect x='0.6' y='1' width='2' height='7' rx='0.9' fill='%23ff4d5a' opacity='0.55'/><rect x='3.5' y='1' width='2' height='7' rx='0.9' fill='%2334d399' opacity='0.55'/><rect x='6.4' y='1' width='2' height='7' rx='0.9' fill='%2338bdf8' opacity='0.55'/></svg>`;
    screenBg = `url("data:image/svg+xml,${svg}")`;
    screenSize = '9px 9px';
  } else if (finish.screen === 'led' || finish.screen === 'sqled' || finish.screen === 'hexgrid') {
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
  const isDarkUi =
    finish.base === 'wire' ||
    finish.base === 'aura' ||
    finish.base === 'mist' ||
    MATRIX_DARK_SCREENS.has(finish.screen);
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
 * Offline deterministic semantic Finish Synthesizer (instant fallback when offline
 * — AND used to validate/sanitize live Gemini responses!).
 */
export function synthesizeFinishOffline(prompt: string): { finish: FinishSpec; palette: PaletteSpec } {
  const q = prompt.toLowerCase();
  let base: BaseOperator = 'grain';
  let screen: ScreenOperator = 'led';
  let post: PostOperator = 'phosphor';
  let c1 = '#f4f7fb', c2 = '#a8d5e5', c3 = '#10151d';

  if (q.includes('subpixel') || q.includes('rgb') || q.includes('trinitron') || q.includes('macro')) {
    base = 'grain'; screen = 'subpixel'; post = 'phosphor';
    c1 = '#f4f7fb'; c2 = '#38bdf8'; c3 = '#0d1118';
  } else if (q.includes('braille') || q.includes('terminal') || q.includes('tui') || q.includes('code')) {
    base = 'grain'; screen = 'braille'; post = 'phosphor';
    c1 = '#ecfccb'; c2 = '#10b981'; c3 = '#071b13';
  } else if (q.includes('block') || q.includes('opencode') || q.includes('anomaly') || q.includes('shade')) {
    base = 'toon'; screen = 'blocks'; post = 'crisp';
    c1 = '#f5f4ef'; c2 = '#ff5500'; c3 = '#14161c';
  } else if (q.includes('perf') || q.includes('braun') || q.includes('speaker') || q.includes('punched') || q.includes('machined')) {
    base = 'editorial'; screen = 'perf'; post = 'crisp';
    c1 = '#f5f4ef'; c2 = '#ff5500'; c3 = '#16181f';
  } else if (q.includes('tile') || q.includes('monolith') || q.includes('ceramic') || q.includes('grid')) {
    base = 'editorial'; screen = 'segments'; post = 'crisp';
    c1 = '#eef8ff'; c2 = '#7dc5e6'; c3 = '#142430';
  } else if (q.includes('hex') || q.includes('honeycomb') || q.includes('hive')) {
    base = 'grain'; screen = 'hexgrid'; post = 'phosphor';
    c1 = '#cffafe'; c2 = '#06b6d4'; c3 = '#081a24';
  } else if (q.includes('vfd') || q.includes('louver') || q.includes('bar') || q.includes('slat') || q.includes('audio')) {
    base = 'grain'; screen = 'louvers'; post = 'phosphor';
    c1 = '#d1fae5'; c2 = '#10b981'; c3 = '#061a14';
  } else if (q.includes('plus') || q.includes('cross') || q.includes('reticle') || q.includes('radar')) {
    base = 'grain'; screen = 'cross'; post = 'crisp';
    c1 = '#f4f7fb'; c2 = '#6366f1'; c3 = '#121326';
  } else if (q.includes('square') || q.includes('oled') || q.includes('pixel')) {
    base = 'grain'; screen = 'sqled'; post = 'phosphor';
    c1 = '#f4f7fb'; c2 = '#a8d5e5'; c3 = '#10151d';
  } else if (q.includes('crt') || q.includes('scanline') || q.includes('sony')) {
    base = 'editorial'; screen = 'segments'; post = 'scanline';
    c1 = '#d9f99d'; c2 = '#22c55e'; c3 = '#08180d';
  } else if (q.includes('blueprint') || q.includes('cad') || q.includes('wire') || q.includes('schematic')) {
    base = 'wire'; screen = 'led'; post = 'register';
    c1 = '#cffafe'; c2 = '#06b6d4'; c3 = '#071b26';
  } else if (q.includes('dither') || q.includes('bayer') || q.includes('1-bit') || q.includes('playdate')) {
    base = 'toon'; screen = 'bayer'; post = 'crisp';
    c1 = '#ecfccb'; c2 = '#84cc16'; c3 = '#142008';
  } else if (q.includes('led') || q.includes('nothing') || q.includes('matrix') || q.includes('dot')) {
    base = 'grain'; screen = 'led'; post = 'phosphor';
    c1 = '#f4f5f8'; c2 = '#ff3b30'; c3 = '#101218';
  } else {
    let h = 0;
    for (let i = 0; i < q.length; i++) h = (h * 31 + q.charCodeAt(i)) >>> 0;
    const matrixScreens: ScreenOperator[] = ['led', 'sqled', 'subpixel', 'perf', 'blocks', 'braille', 'hexgrid', 'louvers', 'cross', 'bayer'];
    base = (h % 3 === 0) ? 'editorial' : 'grain';
    screen = matrixScreens[(h >>> 3) % matrixScreens.length];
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
      params: { density: 54, edgeStrength: 0.74, contrast: 1.18, lightAngle: 36, grainAmount: 0.12 }
    },
    palette: { id: `pal-${id}`, name: cleanTitle, c1, c2, c3 }
  };
}

export function sanitizeFinishFromAi(raw: Record<string, unknown>, fallbackPrompt: string): { finish: FinishSpec; palette: PaletteSpec } {
  const fb = synthesizeFinishOffline(fallbackPrompt);
  const validBase = new Set<BaseOperator>(['editorial', 'toon', 'wire', 'aura', 'grain', 'mist', 'iridescent', 'glass', 'clay']);
  const validScreen = new Set<ScreenOperator>([
    'none', 'halftone', 'bayer', 'bluenoise', 'led', 'engrave', 'hatch', 'riso',
    'sqled', 'hexgrid', 'louvers', 'cross', 'blocks', 'braille', 'perf', 'segments', 'subpixel'
  ]);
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
        edgeStrength: Math.max(0.15, Math.min(1.0, Number(raw.edgeStrength) || 0.72)),
        contrast: Math.max(0.65, Math.min(1.65, Number(raw.contrast) || 1.18)),
        lightAngle: 36,
        grainAmount: Math.max(0, Math.min(1, Number(raw.grainAmount) || 0.12))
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
