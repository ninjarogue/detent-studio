import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type {
  AgentState,
  CanvasBackdrop,
  CharmSelection,
  FeelTokens,
  FinishSpec,
  GridState,
  KitElementId,
  KitStep,
  MotionState,
  PaletteSpec,
  PixelPadState,
  PortableKitManifest,
  SavedSignal,
  SculptFormId,
  SignalsStep,
  StudioId,
  SymmetrySketchState
} from './types';
import { CURATED_PALETTES } from './palettes';
import { CURATED_FINISHES } from './finishes';
import {
  createAddedPart,
  createFormParts,
  nextPartId,
  type PartKind,
  type ScenePart
} from '../signals/partsModel';
import { buildApertureIrisPolygons, polygonsToGlyphPaths } from '../signals/gridEngine';
import { createDefaultPixelPad, createDefaultSymmetrySketch } from '../signals/shapeBuilders';

const STORAGE_KEY = 'detent_studio_v4';

const DEFAULT_GRID: GridState = {
  mode: 'dual',
  tool: 'cells',
  symmetry: 'mirror',
  activeGroup: 'A',
  dualOffset: 0.30,
  dualRings: 4,
  polarRings: 4,
  polarSpokes: 12,
  isoSize: 3,
  hexRings: 2,
  swissSize: 5,
  swissDiag: true,
  depth: 0.28,
  bevel: 0.80,
  gap: 0.022,
  arcWidth: 0.085,
  arcFillMode: 'stroke',
  filled: {},
  arcStrokes: []
};

const DEFAULT_FEEL: FeelTokens = {
  radius: 14,
  depth: 5,
  border: 2,
  ledPitch: 6,
  springMs: 220
};

const DEFAULT_MOTION: MotionState = {
  behavior: 'spin',
  speed: 0.38,
  tilt: 10,
  agentState: 'idle',
  matrixPulse: 'shimmer'
};

const DEFAULT_IRIS = buildApertureIrisPolygons();

const DEFAULT_SAVED_SIGNAL: SavedSignal = {
  id: 'sig-aperture-iris-default',
  name: 'Aperture Iris',
  formId: 'iris',
  glyphPathsA: polygonsToGlyphPaths(DEFAULT_IRIS.polysA),
  glyphPathsB: polygonsToGlyphPaths(DEFAULT_IRIS.polysB),
  behavior: 'spin',
  createdAt: Date.now()
};

export interface DetentContextValue {
  backdrop: CanvasBackdrop;
  setBackdrop: (b: CanvasBackdrop) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
  studio: StudioId;
  setStudio: (s: StudioId) => void;
  panelOpen: boolean;
  setPanelOpen: (v: boolean) => void;

  // Step states
  signalsStep: SignalsStep;
  setSignalsStep: (s: SignalsStep) => void;
  kitStep: KitStep;
  setKitStep: (s: KitStep) => void;

  // Shared Finish + Palette DNA (synced across BOTH studios!)
  finish: FinishSpec;
  setFinish: (f: FinishSpec) => void;
  updateFinish: (patch: Partial<FinishSpec>) => void;
  updateFinishParams: (patch: Partial<FinishSpec['params']>) => void;
  customFinishes: FinishSpec[];
  saveCustomFinish: (name?: string) => FinishSpec;
  deleteCustomFinish: (id: string) => void;

  palette: PaletteSpec;
  setPalette: (p: PaletteSpec) => void;

  // Studio 1 (Signals) state
  formId: SculptFormId;
  setFormId: (id: SculptFormId) => void;
  charmMode: CharmSelection;
  setCharmMode: (m: CharmSelection) => void;
  grid: GridState;
  setGrid: React.Dispatch<React.SetStateAction<GridState>>;
  pixelPad: PixelPadState;
  setPixelPad: React.Dispatch<React.SetStateAction<PixelPadState>>;
  sketch: SymmetrySketchState;
  setSketch: React.Dispatch<React.SetStateAction<SymmetrySketchState>>;
  customSvgPolygons: [number, number][][];
  setCustomSvgPolygons: (polys: [number, number][][]) => void;
  motion: MotionState;
  setMotion: React.Dispatch<React.SetStateAction<MotionState>>;
  paused: boolean;
  setPaused: (v: boolean) => void;

  // Option 3: Composable 3D Scene Parts + Direct Canvas Pick state
  parts: ScenePart[];
  selectedPartId: string | null;
  setSelectedPartId: (id: string | null) => void;
  hoveredPartId: string | null;
  setHoveredPartId: (id: string | null) => void;
  loadPartsPreset: (preset: 'torusknot' | 'gyro' | 'orb' | 'chrono-dial') => void;
  updatePart: (id: string, patch: Partial<ScenePart>) => void;
  addPart: (kind: PartKind) => void;
  duplicatePart: (id: string) => void;
  deletePart: (id: string) => void;

  // Signals <-> UI Kit Handoff Spine!
  savedSignals: SavedSignal[];
  activeSignal: SavedSignal;
  setActiveSignalId: (id: string) => void;
  commitSignalToKit: (sig: Omit<SavedSignal, 'id' | 'createdAt'>, switchToKit?: boolean) => SavedSignal;

  // Studio 2 (UI Kit) state
  kitElement: KitElementId;
  setKitElement: (el: KitElementId) => void;
  feel: FeelTokens;
  setFeel: React.Dispatch<React.SetStateAction<FeelTokens>>;
  btnLabel: string;
  setBtnLabel: (s: string) => void;
  cardTitle: string;
  setCardTitle: (s: string) => void;
  cardSub: string;
  setCardSub: (s: string) => void;
  kitAgentState: AgentState;
  setKitAgentState: (s: AgentState) => void;

  // Portable manifest & URL hash sharing
  exportManifest: () => PortableKitManifest;
  importManifest: (m: PortableKitManifest) => void;
  getShareUrl: () => string;
}

const DetentContext = createContext<DetentContextValue | null>(null);

function loadPersisted(): Partial<{
  customFinishes: FinishSpec[];
  savedSignals: SavedSignal[];
}> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function loadHashManifest(): PortableKitManifest | null {
  try {
    const hash = window.location.hash;
    if (!hash.startsWith('#detent=')) return null;
    const json = decodeURIComponent(atob(hash.slice(8)));
    const parsed = JSON.parse(json) as PortableKitManifest;
    if (parsed && parsed.brand === 'detent' && parsed.finish && parsed.palette) return parsed;
  } catch {
    return null;
  }
  return null;
}

export const DetentProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const persisted = loadPersisted();
  const hashManifest = loadHashManifest();

  const [backdrop, setBackdrop] = useState<CanvasBackdrop>('dark');
  const dark = backdrop === 'dark';
  const setDark = useCallback((v: boolean) => setBackdrop(v ? 'dark' : 'light'), []);

  const [studio, setStudio] = useState<StudioId>(() =>
    typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/kit'
      ? 'kit'
      : 'signals'
  );
  const [panelOpen, setPanelOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  const [signalsStep, setSignalsStep] = useState<SignalsStep>('shape');
  const [kitStep, setKitStep] = useState<KitStep>('element');

  const [finish, setFinish] = useState<FinishSpec>(hashManifest?.finish || CURATED_FINISHES[0]);
  const [customFinishes, setCustomFinishes] = useState<FinishSpec[]>(persisted.customFinishes || []);
  const [palette, setPalette] = useState<PaletteSpec>(hashManifest?.palette || CURATED_PALETTES[0]);

  const [formId, setFormId] = useState<SculptFormId>('iris');
  const [charmMode, setCharmMode] = useState<CharmSelection>('cycle');
  const [grid, setGrid] = useState<GridState>(DEFAULT_GRID);
  const [pixelPad, setPixelPad] = useState<PixelPadState>(createDefaultPixelPad);
  const [sketch, setSketch] = useState<SymmetrySketchState>(createDefaultSymmetrySketch);
  const [customSvgPolygons, setCustomSvgPolygons] = useState<[number, number][][]>([]);
  const [motion, setMotion] = useState<MotionState>(
    hashManifest?.motion ? { ...DEFAULT_MOTION, ...hashManifest.motion } : DEFAULT_MOTION
  );
  const [paused, setPaused] = useState(false);

  // Composable 3D parts for procedural forms (chrono-dial | torusknot | gyro | orb)
  const [parts, setParts] = useState<ScenePart[]>(() => createFormParts('chrono-dial'));
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);

  const [savedSignals, setSavedSignals] = useState<SavedSignal[]>(
    persisted.savedSignals?.length ? persisted.savedSignals : [DEFAULT_SAVED_SIGNAL]
  );
  const [activeSignalId, setActiveSignalId] = useState<string>(
    (persisted.savedSignals?.[0] || DEFAULT_SAVED_SIGNAL).id
  );

  const [kitElement, setKitElement] = useState<KitElementId>('kit');
  const [feel, setFeel] = useState<FeelTokens>(hashManifest?.feel || DEFAULT_FEEL);
  const [btnLabel, setBtnLabel] = useState('Deploy Signal');
  const [cardTitle, setCardTitle] = useState('DETENT 01');
  const [cardSub, setCardSub] = useState('Graphic UI System');
  const [kitAgentState, setKitAgentState] = useState<AgentState>('idle');

  useEffect(() => {
    document.body.classList.toggle('studio-dark', backdrop === 'dark');
    document.body.classList.toggle('studio-light', backdrop !== 'dark');
    document.body.classList.toggle('studio-tinted', backdrop === 'tinted');
  }, [backdrop]);

  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--st-tint-bg', palette.bg || palette.c1);
    root.setProperty('--st-tint-accent', palette.c2);
    root.setProperty('--st-tint-ink', palette.c3);

    // Keep mobile browser status bar / chrome seamlessly matched to the canvas backdrop
    const themeColor =
      backdrop === 'dark' ? '#090a0d' : backdrop === 'light' ? '#f2f1ec' : palette.bg || palette.c1;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = themeColor;
  }, [backdrop, palette]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          customFinishes: customFinishes.slice(0, 16),
          savedSignals: savedSignals.slice(0, 10)
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [customFinishes, savedSignals]);

  const updateFinish = useCallback((patch: Partial<FinishSpec>) => {
    setFinish((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateFinishParams = useCallback((patch: Partial<FinishSpec['params']>) => {
    setFinish((prev) => ({ ...prev, params: { ...prev.params, ...patch } }));
  }, []);

  const saveCustomFinish = useCallback(
    (name?: string) => {
      const idx = customFinishes.length + 1;
      const spec: FinishSpec = {
        ...finish,
        id: `custom-${Date.now().toString(36)}`,
        name: (name || `Custom #${idx}`).trim().slice(0, 22),
        desc: `${finish.base} · ${finish.screen} · ${finish.post}`,
        source: finish.source === 'ai' ? 'ai' : 'custom',
        params: { ...finish.params }
      };
      setCustomFinishes((prev) => [spec, ...prev.filter((x) => x.id !== spec.id)].slice(0, 16));
      setFinish(spec);
      return spec;
    },
    [finish, customFinishes.length]
  );

  const deleteCustomFinish = useCallback((id: string) => {
    setCustomFinishes((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const loadPartsPreset = useCallback((preset: 'torusknot' | 'gyro' | 'orb' | 'chrono-dial') => {
    const next = createFormParts(preset);
    setParts(next);
    const firstRing = next.find((p) => p.kind === 'ring');
    setSelectedPartId(firstRing?.id || next[0]?.id || null);
    setHoveredPartId(null);
  }, []);

  const updatePart = useCallback((id: string, patch: Partial<ScenePart>) => {
    setParts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }, []);

  const addPart = useCallback((kind: PartKind) => {
    setParts((prev) => {
      const created = createAddedPart(kind, prev.length);
      setSelectedPartId(created.id);
      return [...prev, created];
    });
  }, []);

  const duplicatePart = useCallback((id: string) => {
    setParts((prev) => {
      const src = prev.find((p) => p.id === id);
      if (!src) return prev;
      const copy: ScenePart = {
        ...src,
        id: nextPartId(src.kind),
        name: `${src.name.replace(/\s+\d+$/, '')} ${prev.length + 1}`,
        radius: Math.min(1.58, Number((src.radius + 0.14).toFixed(2))),
        tiltX: ((src.tiltX + 36 + 90) % 180) - 90,
        spinSpeed: -src.spinSpeed || 0.55
      };
      setSelectedPartId(copy.id);
      return [...prev, copy];
    });
  }, []);

  const deletePart = useCallback((id: string) => {
    setParts((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((p) => p.id !== id);
      setSelectedPartId((cur) => (cur === id ? next[0]?.id || null : cur));
      return next;
    });
  }, []);

  const commitSignalToKit = useCallback(
    (sig: Omit<SavedSignal, 'id' | 'createdAt'>, switchToKit = true) => {
      const full: SavedSignal = {
        ...sig,
        id: `sig-${Date.now().toString(36)}`,
        createdAt: Date.now()
      };
      setSavedSignals((prev) => [full, ...prev.slice(0, 9)]);
      setActiveSignalId(full.id);
      if (switchToKit) {
        setStudio('kit');
        setKitStep('element');
      }
      return full;
    },
    []
  );

  const exportManifest = useCallback(
    (): PortableKitManifest => ({
      version: '1.0',
      brand: 'detent',
      finish,
      palette,
      feel,
      motion
    }),
    [finish, palette, feel, motion]
  );

  const importManifest = useCallback((m: PortableKitManifest) => {
    if (m.finish) {
      setFinish(m.finish);
      if (m.finish.source !== 'curated') {
        setCustomFinishes((prev) => [m.finish, ...prev.filter((x) => x.id !== m.finish.id)].slice(0, 16));
      }
    }
    if (m.palette) setPalette(m.palette);
    if (m.feel) setFeel(m.feel);
    if (m.motion) setMotion({ ...DEFAULT_MOTION, ...m.motion });
  }, []);

  const getShareUrl = useCallback(() => {
    const manifest = exportManifest();
    const encoded = btoa(encodeURIComponent(JSON.stringify(manifest)));
    const base = window.location.href.split('#')[0];
    return `${base}#detent=${encoded}`;
  }, [exportManifest]);

  const activeSignal = savedSignals.find((s) => s.id === activeSignalId) || savedSignals[0] || DEFAULT_SAVED_SIGNAL;

  return (
    <DetentContext.Provider
      value={{
        backdrop,
        setBackdrop,
        dark,
        setDark,
        studio,
        setStudio,
        panelOpen,
        setPanelOpen,
        signalsStep,
        setSignalsStep,
        kitStep,
        setKitStep,
        finish,
        setFinish,
        updateFinish,
        updateFinishParams,
        customFinishes,
        saveCustomFinish,
        deleteCustomFinish,
        palette,
        setPalette,
        formId,
        setFormId,
        charmMode,
        setCharmMode,
        grid,
        setGrid,
        pixelPad,
        setPixelPad,
        sketch,
        setSketch,
        customSvgPolygons,
        setCustomSvgPolygons,
        motion,
        setMotion,
        paused,
        setPaused,
        parts,
        selectedPartId,
        setSelectedPartId,
        hoveredPartId,
        setHoveredPartId,
        loadPartsPreset,
        updatePart,
        addPart,
        duplicatePart,
        deletePart,
        savedSignals,
        activeSignal,
        setActiveSignalId,
        commitSignalToKit,
        kitElement,
        setKitElement,
        feel,
        setFeel,
        btnLabel,
        setBtnLabel,
        cardTitle,
        setCardTitle,
        cardSub,
        setCardSub,
        kitAgentState,
        setKitAgentState,
        exportManifest,
        importManifest,
        getShareUrl
      }}
    >
      {children}
    </DetentContext.Provider>
  );
};

export function useDetent(): DetentContextValue {
  const ctx = useContext(DetentContext);
  if (!ctx) throw new Error('useDetent must be used inside DetentProvider');
  return ctx;
}
