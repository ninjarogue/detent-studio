// ============================================================================
// DETENT CORE TYPES — Dual-Target .finish.json + 6-State Agent Signal Contract
// ============================================================================

export type StudioId = 'signals' | 'kit';

export type SignalsStep = 'shape' | 'finish' | 'motion' | 'export';
export type KitStep = 'element' | 'finish' | 'feel' | 'export';

export type CanvasBackdrop = 'dark' | 'light' | 'tinted';

export type CharmSelection = 'cycle' | 'keycap' | 'knob' | 'capsule' | 'starburst' | 'shield';

// Tier 1 Composable 3-Slot Finish Stack: 9 Base x 17 Screen x 6 Post = 918 looks!
export type BaseOperator =
  | 'editorial'
  | 'toon'
  | 'wire'
  | 'aura'
  | 'grain'
  | 'mist'
  | 'iridescent'
  | 'glass'
  | 'clay';
export type ScreenOperator =
  | 'none'
  | 'halftone'
  | 'bayer'
  | 'bluenoise'
  | 'led'
  | 'engrave'
  | 'hatch'
  | 'riso'
  | 'sqled'
  | 'hexgrid'
  | 'louvers'
  | 'cross'
  | 'blocks'
  | 'braille'
  | 'perf'
  | 'segments'
  | 'subpixel';
export type PostOperator = 'crisp' | 'paper' | 'bleed' | 'scanline' | 'phosphor' | 'register';
export type MatrixPulseMode = 'shimmer' | 'radar' | 'ripple' | 'off';

export interface FinishParams {
  density: number;      // 20..92 (dot/pixel/line pitch)
  edgeStrength: number; // 0.1..1.0 (ink weight / wire glow / aura feather)
  contrast: number;     // 0.55..1.70
  lightAngle: number;   // 0..360 deg
  grainAmount: number;  // 0..1.0
}

export interface FinishSpec {
  id: string;
  name: string;
  desc: string;
  source: 'curated' | 'custom' | 'ai' | 'imported';
  base: BaseOperator;
  screen: ScreenOperator;
  post: PostOperator;
  params: FinishParams;
}

export interface PaletteSpec {
  id: string;
  name: string;
  c1: string; // Primary / highlight ink
  c2: string; // Bold accent ink
  c3: string; // Deep hue-matched shadow / outline ink
  bg?: string; // Soft pastel canvas backdrop for Palette-Tinted Canvas mode
}

// Semantic 6-State Agent Signal Contract (beyond dumb spinners!)
export type AgentState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'searching'
  | 'streaming'
  | 'success';

export type MotionBehavior = 'cycle' | 'spin' | 'breathe' | 'cascade' | 'stepped' | 'twist';

export type SculptFormId =
  | 'charms'
  | 'chrono-dial'
  | 'iris'
  | 'prism'
  | 'torusknot'
  | 'gyro'
  | 'orb'
  | 'pixel-pad'
  | 'symmetry-sketch'
  | 'custom-grid'
  | 'custom-svg';

export type PixelSymmetry = 'off' | 'mirror' | 'radial4';
export type PixelLayout = 'square' | 'hex' | 'tri' | 'polar';
export type SculptTool = 'draw' | 'erase';

export interface PixelPadState {
  layout?: PixelLayout;
  size: 7 | 9;
  symmetry: PixelSymmetry;
  tool?: SculptTool;
  activeGroup: 'A' | 'B';
  cells: Record<string, 'A' | 'B'>;
  savedCellsByLayout?: Partial<Record<PixelLayout, Record<string, 'A' | 'B'>>>;
  gap: number;
  depth: number;
}

export type SketchSymmetry = 'single' | 'mirror' | 'rot4' | 'rot6' | 'rot8';

export interface SketchStroke {
  id: string;
  group: 'A' | 'B';
  width: number;
  pts: [number, number][];
}

export interface SymmetrySketchState {
  symmetry: SketchSymmetry;
  tool?: SculptTool;
  activeGroup: 'A' | 'B';
  strokeWidth: number;
  depth: number;
  strokes: SketchStroke[];
}

export type GridMode = 'dual' | 'polar' | 'iso' | 'hex' | 'swiss';
export type GridTool = 'cells' | 'arc';
export type GridSymmetry = 'off' | 'mirror' | 'radial';

export interface ArcStroke {
  group: 'A' | 'B';
  knots: [number, number][];
  width: number;
  fillMode: 'stroke' | 'fill';
}

export interface GridState {
  mode: GridMode;
  tool: GridTool;
  symmetry: GridSymmetry;
  activeGroup: 'A' | 'B';
  dualOffset: number;
  dualRings: number;
  polarRings: number;
  polarSpokes: number;
  isoSize: number;
  hexRings: number;
  swissSize: number;
  swissDiag: boolean;
  depth: number;
  bevel: number;
  gap: number;
  arcWidth: number;
  arcFillMode: 'stroke' | 'fill';
  filled: Record<string, 'A' | 'B'>;
  arcStrokes: ArcStroke[];
}

export interface MotionState {
  behavior: MotionBehavior;
  speed: number;    // 0.05..1.0
  tilt: number;     // -75..75 deg
  agentState: AgentState;
  matrixPulse?: MatrixPulseMode;
}

export type KitElementId = 'kit' | 'button' | 'toggle' | 'card';

export interface FeelTokens {
  radius: number;   // 0..28 px
  depth: number;    // 0..10 px
  border: number;   // 1..4 px
  ledPitch: number; // 4..10 px
  springMs: number; // 100..420 ms
}

export interface SavedSignal {
  id: string;
  name: string;
  formId: SculptFormId;
  /** Compact 2D SVG path strings (normalized 0..24 viewBox) for crisp DOM embedding in Studio 2! */
  glyphPathsA: string[];
  glyphPathsB: string[];
  /** Optional raw snapshot dataUrl from Studio 1 for Specimen Card */
  previewDataUrl?: string;
  behavior: MotionBehavior;
  createdAt: number;
}

export interface RuntimeBudget {
  kbGz: number;
  webglContextsDom: number;
  contrastRatio: number;
  contrastGrade: 'AAA' | 'AA' | 'LOW';
  rendererTag: string;
}

export interface PortableKitManifest {
  version: '1.0';
  brand: 'detent';
  finish: FinishSpec;
  palette: PaletteSpec;
  feel: FeelTokens;
  motion: MotionState;
}
