import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Moon, Pause, Play, Sun } from 'lucide-react';
import { CURATED_FINISHES } from '../core/finishes';
import { CURATED_PALETTES } from '../core/palettes';
import type { AgentState, FinishSpec, GridState, MotionState, PaletteSpec, SavedSignal } from '../core/types';
import {
  generateGridCells,
  getGroupPolygons,
  getPresetGridFill,
  polygonsToGlyphPaths,
  type GridPresetId
} from '../signals/gridEngine';
import { createFormParts, partsToGlyphPaths, type PartsPresetId } from '../signals/partsModel';
import { DetentWebGLRenderer } from '../signals/webglRenderer';
import { LiveSignalGlyph } from '../kit/LiveSignalGlyph';
import { ViewportControls } from '../components/ViewportControls';

type HeroCandidateId = 'kinetic-detent' | 'chrono-dial' | 'hex-reactor' | 'swiss-totem';

interface HeroCandidateSpec {
  id: HeroCandidateId;
  num: string;
  name: string;
  kind: '3d' | 'grid';
  badge: string;
  tagline: string;
  rationale: string;
  gridSpec?: string;
  preset3d?: PartsPresetId;
  presetGrid?: GridPresetId;
}

const CANDIDATES: HeroCandidateSpec[] = [
  {
    id: 'kinetic-detent',
    num: '1',
    name: 'Kinetic Detent',
    kind: '3d',
    badge: '3D Parts · Click to edit',
    tagline: 'Two counter-rotating open arcs + core + 4 cardinal detents',
    rationale: 'Immediately reads as DETENT: precision mechanical ring geometry that invites direct clicking on canvas and stays razor-sharp at 20px.',
    preset3d: 'kinetic-detent'
  },
  {
    id: 'chrono-dial',
    num: '2',
    name: 'Chrono Dial',
    kind: '3d',
    badge: '3D Parts · Click to edit',
    tagline: 'Outer bezel + 12 index ticks + sweeping indicator arc',
    rationale: 'Precision hardware chronograph aesthetic (Teenage Engineering / Braun) with 12 detent ticks and an unmistakable sweeping progress arc.',
    preset3d: 'chrono-dial'
  },
  {
    id: 'hex-reactor',
    num: '3',
    name: 'Hex Reactor',
    kind: 'grid',
    badge: '2D Grid · Cell-paintable',
    tagline: 'Hex core + 3 interlocking spokes + 3 chevron shields',
    rationale: 'Clean architectural 3-fold symmetry built on the Hex lattice — every facet is click-paintable in the Grid tab with crisp negative channels.',
    gridSpec: 'Hex · 2 Rings · Radial 6×',
    presetGrid: 'hex-reactor'
  },
  {
    id: 'swiss-totem',
    num: '4',
    name: 'Swiss Totem',
    kind: 'grid',
    badge: '2D Grid · Cell-paintable',
    tagline: '5×5 chamfered Swiss aperture frame + cardinal keystones + core',
    rationale: 'Bold Dieter Rams / Swiss modernist reticle on the 5×5 grid — reads cleanly from every angle and stays unmistakable at 20px.',
    gridSpec: 'Swiss 5×5 · Radial 4×',
    presetGrid: 'swiss-totem'
  }
];

const QUICK_FINISH_IDS = [
  'editorial-vector',
  'cad-wire',
  'led-matrix',
  'soft-aura',
  'bayer-dither',
  'risograph'
];

const BASE_GRID_DEFAULTS: GridState = {
  mode: 'hex',
  tool: 'cells',
  symmetry: 'radial',
  activeGroup: 'A',
  dualOffset: 0.30,
  dualRings: 4,
  polarRings: 4,
  polarSpokes: 12,
  isoSize: 3,
  hexRings: 2,
  swissSize: 5,
  swissDiag: true,
  depth: 0.30,
  bevel: 0.78,
  gap: 0.021,
  arcWidth: 0.085,
  arcFillMode: 'stroke',
  filled: {},
  arcStrokes: []
};

const LAB_MOTION: MotionState = {
  behavior: 'spin',
  speed: 0.42,
  tilt: 16,
  agentState: 'idle'
};

interface HeroPickerLabProps {
  onBackToStudio: () => void;
}

export const HeroPickerLab: React.FC<HeroPickerLabProps> = ({ onBackToStudio }) => {
  const [activeId, setActiveId] = useState<HeroCandidateId>('kinetic-detent');
  const [dark, setDark] = useState(true);
  const [paused, setPaused] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<AgentState>('thinking');
  const [webglError, setWebglError] = useState<string | null>(null);

  const quickFinishes = useMemo<FinishSpec[]>(() => {
    return QUICK_FINISH_IDS.map((id) => CURATED_FINISHES.find((f) => f.id === id)).filter(
      (f): f is FinishSpec => Boolean(f)
    );
  }, []);

  const [finish, setFinish] = useState<FinishSpec>(CURATED_FINISHES[0]);
  const [palette, setPalette] = useState<PaletteSpec>(CURATED_PALETTES[0]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<DetentWebGLRenderer | null>(null);

  const activeSpec = useMemo(
    () => CANDIDATES.find((c) => c.id === activeId) || CANDIDATES[0],
    [activeId]
  );

  const parts = useMemo(() => {
    if (activeSpec.kind !== '3d' || !activeSpec.preset3d) return [];
    return createFormParts(activeSpec.preset3d);
  }, [activeSpec]);

  const gridGeometry = useMemo(() => {
    if (activeSpec.kind !== 'grid' || !activeSpec.presetGrid) {
      return { polysA: [] as [number, number][][], polysB: [] as [number, number][][], grid: BASE_GRID_DEFAULTS };
    }
    const preset = getPresetGridFill(activeSpec.presetGrid);
    const fullGrid: GridState = {
      ...BASE_GRID_DEFAULTS,
      ...preset.gridPatch,
      filled: preset.filled,
      arcStrokes: []
    };
    const built = generateGridCells(fullGrid);
    return {
      polysA: getGroupPolygons('A', built.cells, fullGrid),
      polysB: getGroupPolygons('B', built.cells, fullGrid),
      grid: fullGrid
    };
  }, [activeSpec]);

  const previewSignal = useMemo<SavedSignal>(() => {
    if (activeSpec.kind === '3d') {
      const synth = partsToGlyphPaths(parts);
      return {
        id: `preview-${activeSpec.id}`,
        name: activeSpec.name,
        formId: 'torusknot',
        glyphPathsA: synth.a,
        glyphPathsB: synth.b,
        behavior: 'spin',
        createdAt: 0
      };
    }
    return {
      id: `preview-${activeSpec.id}`,
      name: activeSpec.name,
      formId: 'custom-grid',
      glyphPathsA: polygonsToGlyphPaths(gridGeometry.polysA),
      glyphPathsB: polygonsToGlyphPaths(gridGeometry.polysB),
      behavior: 'spin',
      createdAt: 0
    };
  }, [activeSpec, parts, gridGeometry]);

  // Sync studio body theme classes for glass & background tokens
  useEffect(() => {
    document.body.classList.toggle('studio-dark', dark);
    document.body.classList.toggle('studio-light', !dark);
  }, [dark]);

  // Reset part selection when switching candidates
  useEffect(() => {
    setSelectedPartId(parts[0]?.id || null);
    setHoveredPartId(null);
  }, [activeId, parts]);

  // Mount WebGL2 renderer once
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    let renderer: DetentWebGLRenderer | null = null;
    try {
      renderer = new DetentWebGLRenderer(cv);
      rendererRef.current = renderer;
      setWebglError(null);
      renderer.setOnZoomChange((pct) => setZoomPct(pct));
      renderer.setOnPartPick(
        (id) => setSelectedPartId(id),
        (id) => setHoveredPartId(id)
      );
      renderer.start();
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL2 unavailable');
    }
    return () => {
      renderer?.dispose();
      if (rendererRef.current === renderer) rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    rendererRef.current?.setNavMode(panMode ? 'pan' : 'orbit');
  }, [panMode]);

  useEffect(() => {
    const r = rendererRef.current;
    if (!r) return;
    if (activeSpec.kind === 'grid') {
      r.setGridPolygons(gridGeometry.polysA, gridGeometry.polysB, {
        gap: gridGeometry.grid.gap,
        depth: gridGeometry.grid.depth,
        bevel: gridGeometry.grid.bevel
      });
    }
    r.setScene({
      formId: activeSpec.kind === '3d' ? 'torusknot' : 'custom-grid',
      finish,
      palette,
      motion: LAB_MOTION,
      dark,
      paused,
      panelBias: typeof window !== 'undefined' && window.innerWidth >= 820 ? -0.34 : 0,
      parts: activeSpec.kind === '3d' ? parts : undefined,
      selectedPartId: activeSpec.kind === '3d' ? selectedPartId : null,
      hoveredPartId: activeSpec.kind === '3d' ? hoveredPartId : null,
      enablePicking: activeSpec.kind === '3d'
    });
  }, [activeSpec, gridGeometry, parts, finish, palette, dark, paused, selectedPartId, hoveredPartId]);

  const handleZoomIn = useCallback(() => rendererRef.current?.zoomBy(0.8), []);
  const handleZoomOut = useCallback(() => rendererRef.current?.zoomBy(1.25), []);
  const handleResetView = useCallback(() => rendererRef.current?.resetCamera(), []);

  // Keyboard shortcuts: 1-4 switch candidate, Space pause, H hand pan, +/- zoom, 0 reset
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === '1') setActiveId('kinetic-detent');
      else if (e.key === '2') setActiveId('chrono-dial');
      else if (e.key === '3') setActiveId('hex-reactor');
      else if (e.key === '4') setActiveId('swiss-totem');
      else if (e.code === 'Space' && tag !== 'BUTTON') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        handleResetView();
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setPanMode((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleZoomIn, handleZoomOut, handleResetView]);

  return (
    <div className="relative w-screen h-dvh overflow-hidden select-none">
      {/* Live WebGL2 Full-Bleed Canvas */}
      <main id="hero-lab-stage" className="stage-bg fixed inset-0 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          id="hero-lab-canvas"
          className={`block w-full h-full touch-none ${
            panMode
              ? 'cursor-move'
              : activeSpec.kind === '3d' && hoveredPartId
                ? 'cursor-pointer'
                : 'cursor-grab active:cursor-grabbing'
          }`}
        />
        {webglError && (
          <div className="fixed inset-0 flex items-center justify-center p-6 pointer-events-none">
            <div className="hud-glass rounded-2xl px-5 py-4 max-w-sm text-center" style={{ color: 'var(--st-ink)' }}>
              <div className="text-sm font-semibold">WebGL2 Unavailable</div>
              <p className="text-xs mt-1" style={{ color: 'var(--st-muted)' }}>{webglError}</p>
            </div>
          </div>
        )}
      </main>

      {/* Top Navigation & 4-Option Hero Switcher */}
      <header className="fixed top-3 inset-x-3.5 z-30 flex items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1.5 hud-glass rounded-full p-1 pl-1.5 pr-3">
          <button
            type="button"
            id="btn-back-studio"
            onClick={onBackToStudio}
            className="tactile tactile-subtle h-7 px-2.5 rounded-full text-xs font-medium cursor-pointer flex items-center gap-1"
            style={{ color: 'var(--st-ink)' }}
          >
            <ArrowLeft size={13} />
            <span>Studio</span>
          </button>
          <span className="h-3.5 w-px" style={{ background: 'var(--st-rim-bright)' }} />
          <span className="text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--st-muted)' }}>
            Hero Picker
          </span>
        </div>

        {/* Center 4-Candidate Switcher */}
        <nav
          aria-label="Hero replacement options"
          className="pointer-events-auto hud-glass rounded-full p-1 flex items-center gap-1 overflow-x-auto hud-scroll max-w-[60vw]"
        >
          {CANDIDATES.map((cand) => {
            const on = cand.id === activeId;
            return (
              <button
                key={cand.id}
                type="button"
                data-hero-opt={cand.id}
                onClick={() => setActiveId(cand.id)}
                className="tactile h-7 px-3 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                style={{
                  background: on ? 'var(--st-accent)' : 'transparent',
                  color: on ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                }}
              >
                <span className="font-mono text-[10.5px] opacity-75">{cand.num}</span>
                <span>{cand.name}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Controls: Pause & Theme */}
        <div className="pointer-events-auto flex items-center gap-1 hud-glass rounded-full p-1">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="tactile tactile-subtle w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--st-ink)' }}
            title={paused ? 'Play (Space)' : 'Pause (Space)'}
            aria-label={paused ? 'Play' : 'Pause'}
          >
            {paused ? <Play size={13} /> : <Pause size={13} />}
          </button>
          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            className="tactile tactile-subtle w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--st-ink)' }}
            title="Toggle Dark / Paper Light"
            aria-label="Toggle theme"
          >
            {dark ? <Sun size={13} /> : <Moon size={13} />}
          </button>
        </div>
      </header>

      {/* Left Compact Specimen & 24x24 Button Preview Card */}
      <aside className="fixed top-16 left-3.5 z-20 w-[282px] max-h-[calc(100dvh-146px)] hud-glass rounded-2xl p-3.5 flex flex-col gap-3 overflow-y-auto hud-scroll">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full"
              style={{ background: 'var(--st-subtle)', color: 'var(--st-muted)' }}
            >
              Option {activeSpec.num} of 4
            </span>
            <span className="text-[10.5px] font-mono" style={{ color: 'var(--st-muted)' }}>
              {activeSpec.kind === '3d' ? '3D Parts' : '2D Grid'}
            </span>
          </div>
          <h1 className="text-base font-semibold tracking-tight pt-0.5" style={{ color: 'var(--st-ink)' }}>
            {activeSpec.name}
          </h1>
          <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--st-muted)' }}>
            {activeSpec.rationale}
          </p>
        </div>

        {/* Live 20px / 24px UI Button Preview */}
        <div
          className="rounded-xl p-2.5 space-y-2"
          style={{ background: 'var(--st-subtle)', border: '1px solid var(--st-rim)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-medium" style={{ color: 'var(--st-muted)' }}>
              20px UI Button Preview
            </span>
            <div className="flex items-center gap-0.5">
              {(['idle', 'thinking', 'streaming'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPreviewState(st)}
                  className="px-1.5 py-0.5 rounded text-[9.5px] font-mono uppercase cursor-pointer"
                  style={{
                    background: previewState === st ? 'var(--st-accent)' : 'transparent',
                    color: previewState === st ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                  }}
                >
                  {st === 'thinking' ? 'Spin' : st === 'streaming' ? 'Flow' : 'Idle'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              className="flex-1 min-w-0 h-10 px-2.5 rounded-xl flex items-center justify-between gap-1.5 font-semibold text-xs whitespace-nowrap"
              style={{
                background: palette.c2,
                color: '#0b0d12',
                border: `2px solid ${palette.c3}`,
                boxShadow: `3px 3px 0 ${palette.c1}`
              }}
            >
              <span
                className="flex items-center gap-2 min-w-0"
                style={
                  {
                    '--dt-glyph-a': '#0b0d12',
                    '--dt-glyph-b': palette.c1
                  } as React.CSSProperties
                }
              >
                <LiveSignalGlyph
                  signal={previewSignal}
                  finish={finish}
                  palette={palette}
                  agentState={previewState}
                  size={20}
                />
                <span className="truncate">Deploy</span>
              </span>
              <span className="font-mono text-[9.5px] uppercase opacity-75 shrink-0">
                {previewState === 'thinking' ? 'RUN' : previewState === 'streaming' ? 'FLOW' : 'IDLE'}
              </span>
            </div>

            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={
                {
                  background: palette.c3,
                  border: `1px solid var(--st-rim-bright)`,
                  '--dt-glyph-a': palette.c1,
                  '--dt-glyph-b': palette.c2
                } as React.CSSProperties
              }
              title="24x24 dark badge icon"
            >
              <LiveSignalGlyph
                signal={previewSignal}
                finish={finish}
                palette={palette}
                agentState={previewState}
                size={24}
              />
            </div>
          </div>
        </div>

        {/* Anatomy: Interactive 3D Parts OR Grid Lattice Spec */}
        {activeSpec.kind === '3d' ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium" style={{ color: 'var(--st-muted)' }}>
                Clickable 3D Parts ({parts.length})
              </span>
              <span className="text-[10px]" style={{ color: 'var(--st-muted)' }}>
                Click on canvas
              </span>
            </div>
            <div className="space-y-1">
              {parts.map((p) => {
                const isSel = selectedPartId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPartId(p.id)}
                    className="tactile tactile-subtle w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between cursor-pointer"
                    style={{
                      background: isSel ? 'var(--st-subtle-hover)' : 'transparent',
                      border: isSel ? '1px solid var(--st-rim-bright)' : '1px solid var(--st-rim)'
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: p.group === 'A' ? palette.c1 : palette.c2 }}
                      />
                      <span className="text-[11.5px] font-medium truncate" style={{ color: 'var(--st-ink)' }}>
                        {p.name}
                      </span>
                    </span>
                    <span className="font-mono text-[10px]" style={{ color: 'var(--st-muted)' }}>
                      {p.kind}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div
            className="rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] whitespace-nowrap"
            style={{ background: 'var(--st-subtle)', border: '1px solid var(--st-rim)' }}
          >
            <span style={{ color: 'var(--st-muted)' }}>Grid Lattice</span>
            <span className="font-mono" style={{ color: 'var(--st-ink)' }}>
              {activeSpec.gridSpec}
            </span>
          </div>
        )}

        {/* Palette Swatches */}
        <div className="space-y-1.5 pt-1 border-t" style={{ borderColor: 'var(--st-rim)' }}>
          <span className="text-[11px] font-medium block" style={{ color: 'var(--st-muted)' }}>
            Palette
          </span>
          <div className="flex flex-wrap gap-1.5">
            {CURATED_PALETTES.slice(0, 6).map((pal) => {
              const on = pal.id === palette.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  onClick={() => setPalette(pal)}
                  className="tactile h-6 px-2 rounded-full text-[10.5px] font-medium cursor-pointer flex items-center gap-1.5"
                  style={{
                    background: on ? 'var(--st-subtle-hover)' : 'var(--st-subtle)',
                    border: on ? '1px solid var(--st-rim-bright)' : '1px solid transparent',
                    color: 'var(--st-ink)'
                  }}
                >
                  <span className="w-2 h-2 rounded-full" style={{ background: pal.c2 }} />
                  <span>{pal.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Bottom Finish Switcher Dock */}
      <div className="fixed bottom-3.5 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100vw-240px)]">
        <div className="hud-glass rounded-full p-1 flex items-center gap-1 overflow-x-auto hud-scroll">
          {quickFinishes.map((f) => {
            const on = f.id === finish.id;
            return (
              <button
                key={f.id}
                type="button"
                data-hero-finish={f.id}
                onClick={() => setFinish(f)}
                className="tactile h-7 px-3 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap"
                style={{
                  background: on ? 'var(--st-accent)' : 'transparent',
                  color: on ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                }}
              >
                {f.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom-Right Shared Zoom & Pan Controls */}
      <ViewportControls
        mode="signals"
        panMode={panMode}
        onTogglePanMode={() => setPanMode((p) => !p)}
        zoomPct={zoomPct}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onResetView={handleResetView}
      />
    </div>
  );
};
