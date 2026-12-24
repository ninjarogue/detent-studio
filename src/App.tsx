import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DetentProvider, useDetent } from './core/store';
import { TopBar } from './components/TopBar';
import { SignalsStepPanel } from './components/SignalsStepPanel';
import { KitStepPanel } from './components/KitStepPanel';
import { BottomDock } from './components/BottomDock';
import { ViewportControls } from './components/ViewportControls';
import { CanvasPartBar } from './components/CanvasPartBar';
import { UiKitStage, type KitViewportTransform } from './kit/UiKitStage';
import {
  generateGridCells,
  getGroupPolygons,
  getPresetGridFill,
  polygonsToGlyphPaths
} from './signals/gridEngine';
import { isPartsForm, partsToGlyphPaths } from './signals/partsModel';
import { DetentWebGLRenderer } from './signals/webglRenderer';
import { HeroPickerLab } from './lab/HeroPickerLab';
import type { SculptFormId } from './core/types';

const DEFAULT_KIT_VIEW: KitViewportTransform = { scale: 1.08, x: 0, y: 0 };

const FORM_DISPLAY_NAMES: Record<SculptFormId, string> = {
  venn: 'Venn Crescents',
  iris: 'Aperture Iris',
  prism: 'Faceted Prism',
  torusknot: 'Sculpted Knot',
  gyro: 'Double Gyro',
  orb: 'Orbital Core',
  'custom-grid': 'Custom Grid',
  'custom-svg': 'Custom SVG'
};

const DetentShell: React.FC = () => {
  const {
    dark,
    studio,
    panelOpen,
    formId,
    grid,
    setGrid,
    customSvgPolygons,
    finish,
    palette,
    motion,
    paused,
    setPaused,
    parts,
    selectedPartId,
    setSelectedPartId,
    hoveredPartId,
    setHoveredPartId,
    commitSignalToKit
  } = useDetent();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<DetentWebGLRenderer | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Viewport zoom & pan states across BOTH studios
  const [signalsZoomPct, setSignalsZoomPct] = useState(100);
  const [signalsPanMode, setSignalsPanMode] = useState(false);
  const [kitTransform, setKitTransform] = useState<KitViewportTransform>(DEFAULT_KIT_VIEW);
  const [kitPanMode, setKitPanMode] = useState(false);

  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 820 : true
  );

  const partsActive = isPartsForm(formId);

  // Track viewport width for gentle Signals camera horizontal framing bias
  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 820);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Hydrate initial iconic Venn Crescents preset so Signals Studio opens populated
  const didHydrateRef = useRef(false);
  useEffect(() => {
    if (didHydrateRef.current) return;
    didHydrateRef.current = true;
    if (
      formId === 'venn' &&
      Object.keys(grid.filled).length === 0 &&
      grid.arcStrokes.length === 0
    ) {
      const preset = getPresetGridFill('venn');
      setGrid((prev) => ({
        ...prev,
        ...preset.gridPatch,
        filled: preset.filled,
        arcStrokes: []
      }));
    }
  }, [formId, grid.filled, grid.arcStrokes.length, setGrid]);

  // Memoize 2D Grid arrangement & group A/B polygons
  const builtGrid = useMemo(() => generateGridCells(grid), [grid]);

  const { polysA, polysB } = useMemo(() => {
    if (formId === 'custom-svg') {
      const a: [number, number][][] = [];
      const b: [number, number][][] = [];
      customSvgPolygons.forEach((poly, i) => {
        if (i % 2 === 0) a.push(poly);
        else b.push(poly);
      });
      return { polysA: a, polysB: b };
    }
    return {
      polysA: getGroupPolygons('A', builtGrid.cells, grid),
      polysB: getGroupPolygons('B', builtGrid.cells, grid)
    };
  }, [formId, customSvgPolygons, builtGrid.cells, grid]);

  // Mount/dispose WebGL2 renderer strictly inside Signals Studio (0 WebGL contexts in UI Kit!)
  useEffect(() => {
    if (studio !== 'signals') {
      rendererRef.current?.dispose();
      rendererRef.current = null;
      return;
    }
    const cv = canvasRef.current;
    if (!cv) return;

    let renderer: DetentWebGLRenderer | null = null;
    try {
      renderer = new DetentWebGLRenderer(cv);
      rendererRef.current = renderer;
      setWebglError(null);
      renderer.setNavMode(signalsPanMode ? 'pan' : 'orbit');
      renderer.setOnZoomChange((pct) => setSignalsZoomPct(pct));
      renderer.setOnPartPick(
        (id) => setSelectedPartId(id),
        (id) => setHoveredPartId(id)
      );
      renderer.setGridPolygons(polysA, polysB, {
        gap: grid.gap,
        depth: grid.depth,
        bevel: grid.bevel
      });
      renderer.setScene({
        formId,
        finish,
        palette,
        motion,
        dark,
        paused,
        panelBias: panelOpen && isDesktop ? -0.46 : 0,
        parts: partsActive ? parts : undefined,
        selectedPartId: partsActive ? selectedPartId : null,
        hoveredPartId: partsActive ? hoveredPartId : null,
        enablePicking: partsActive
      });
      renderer.start();
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL2 unavailable');
    }

    return () => {
      renderer?.dispose();
      if (rendererRef.current === renderer) {
        rendererRef.current = null;
      }
    };
    // Intentionally mount/unmount only on studio switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio]);

  // Sync Signals pan/orbit nav mode
  useEffect(() => {
    rendererRef.current?.setNavMode(signalsPanMode ? 'pan' : 'orbit');
  }, [signalsPanMode]);

  // Push geometry updates to active WebGL2 renderer
  useEffect(() => {
    const r = rendererRef.current;
    if (!r || studio !== 'signals') return;
    r.setGridPolygons(polysA, polysB, {
      gap: grid.gap,
      depth: grid.depth,
      bevel: grid.bevel
    });
  }, [studio, polysA, polysB, grid.gap, grid.depth, grid.bevel]);

  // Push live scene/finish/palette/motion/parts updates to WebGL2 renderer
  useEffect(() => {
    const r = rendererRef.current;
    if (!r || studio !== 'signals') return;
    r.setScene({
      formId,
      finish,
      palette,
      motion,
      dark,
      paused,
      panelBias: panelOpen && isDesktop ? -0.46 : 0,
      parts: partsActive ? parts : undefined,
      selectedPartId: partsActive ? selectedPartId : null,
      hoveredPartId: partsActive ? hoveredPartId : null,
      enablePicking: partsActive
    });
  }, [
    studio,
    formId,
    finish,
    palette,
    motion,
    dark,
    paused,
    panelOpen,
    isDesktop,
    partsActive,
    parts,
    selectedPartId,
    hoveredPartId
  ]);

  // Unified zoom & pan handlers for active studio
  const handleZoomIn = useCallback(() => {
    if (studio === 'signals') {
      rendererRef.current?.zoomBy(0.8);
    } else {
      setKitTransform((prev) => ({
        ...prev,
        scale: Math.min(2.5, Number((prev.scale * 1.2).toFixed(3)))
      }));
    }
  }, [studio]);

  const handleZoomOut = useCallback(() => {
    if (studio === 'signals') {
      rendererRef.current?.zoomBy(1.25);
    } else {
      setKitTransform((prev) => ({
        ...prev,
        scale: Math.max(0.35, Number((prev.scale / 1.2).toFixed(3)))
      }));
    }
  }, [studio]);

  const handleResetView = useCallback(() => {
    if (studio === 'signals') {
      rendererRef.current?.resetCamera();
    } else {
      setKitTransform(DEFAULT_KIT_VIEW);
    }
  }, [studio]);

  const handleTogglePanMode = useCallback(() => {
    if (studio === 'signals') {
      setSignalsPanMode((p) => !p);
    } else {
      setKitPanMode((p) => !p);
    }
  }, [studio]);

  // Keyboard shortcuts: Space pause (Signals), +/- zoom, 0 reset, H hand-pan toggle, Esc deselect part
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (studio === 'signals' && e.code === 'Space' && tag !== 'BUTTON') {
        e.preventDefault();
        setPaused(!paused);
        return;
      }
      if (e.key === 'Escape' && partsActive && selectedPartId) {
        setSelectedPartId(null);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '=' || e.key === '+') {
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
        handleTogglePanMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    studio,
    paused,
    setPaused,
    partsActive,
    selectedPartId,
    setSelectedPartId,
    handleZoomIn,
    handleZoomOut,
    handleResetView,
    handleTogglePanMode
  ]);

  const handleCapturePng = useCallback(() => {
    return rendererRef.current?.capturePng() || '';
  }, []);

  const handleRecordWebm = useCallback(async () => {
    if (!rendererRef.current) return null;
    try {
      return await rendererRef.current.recordWebm(4000);
    } catch {
      return null;
    }
  }, []);

  // The Magic Bridge: carry active custom Signal (Grid, SVG, or Edited 3D Parts!) straight into UI Kit!
  const handleWearInKit = useCallback(() => {
    const synthParts = partsActive ? partsToGlyphPaths(parts) : null;
    const glyphPathsA = synthParts ? synthParts.a : polygonsToGlyphPaths(polysA);
    const glyphPathsB = synthParts ? synthParts.b : polygonsToGlyphPaths(polysB);
    const previewDataUrl = rendererRef.current?.capturePng() || undefined;

    const baseName = FORM_DISPLAY_NAMES[formId] || 'Custom Signal';
    const signalName =
      formId === 'custom-grid'
        ? `${grid.mode.toUpperCase()} Sculpt`
        : formId === 'custom-svg'
          ? 'SVG Signal'
          : baseName;

    commitSignalToKit(
      {
        name: signalName,
        formId,
        glyphPathsA: glyphPathsA.length
          ? glyphPathsA
          : ['M12 3.8 L20.2 12 L12 20.2 L3.8 12 Z'],
        glyphPathsB,
        previewDataUrl,
        behavior: motion.behavior
      },
      true
    );
  }, [partsActive, parts, formId, polysA, polysB, grid.mode, motion.behavior, commitSignalToKit]);

  const activeZoomPct =
    studio === 'signals'
      ? signalsZoomPct
      : Math.round((kitTransform.scale / DEFAULT_KIT_VIEW.scale) * 100);
  const activePanMode = studio === 'signals' ? signalsPanMode : kitPanMode;

  return (
    <div className="relative w-screen h-dvh overflow-hidden select-none">
      {/* Top Bar: Brand + Signals | UI Kit Switcher + Centered 4-Step Flow + Theme */}
      <TopBar onResetCamera={handleResetView} />

      {/* STUDIO 1: DETENT SIGNALS (Hidden 3D Graphic Engine + Composable Parts + 2D Grid + 6-State Signals) */}
      {studio === 'signals' && (
        <>
          <main
            id="signals-stage"
            className="stage-bg fixed inset-0 w-full h-full overflow-hidden"
          >
            <canvas
              ref={canvasRef}
              id="signals-canvas"
              className={`block w-full h-full touch-none ${
                signalsPanMode
                  ? 'cursor-move'
                  : partsActive && hoveredPartId
                    ? 'cursor-pointer'
                    : 'cursor-grab active:cursor-grabbing'
              }`}
            />

            {webglError && (
              <div className="fixed inset-0 flex items-center justify-center p-6 pointer-events-none">
                <div
                  className="hud-glass rounded-2xl px-5 py-4 max-w-sm text-center space-y-1.5"
                  style={{ color: 'var(--st-ink)' }}
                >
                  <div className="text-sm font-semibold">WebGL2 Viewport Unavailable</div>
                  <p className="text-xs" style={{ color: 'var(--st-muted)' }}>
                    {webglError}. Switch to <strong>UI Kit</strong> for zero-WebGL DOM components.
                  </p>
                </div>
              </div>
            )}
          </main>

          {/* Option 3: Floating Contextual Quick-Action Pill when editing 3D Parts */}
          {partsActive && <CanvasPartBar />}

          <SignalsStepPanel
            builtGrid={builtGrid}
            polysA={polysA}
            polysB={polysB}
            onWearInKit={handleWearInKit}
            onCapturePng={handleCapturePng}
            onRecordWebm={handleRecordWebm}
          />
        </>
      )}

      {/* STUDIO 2: DETENT KIT (Zero-WebGL DOM Components wearing the shared Finish & Signal) */}
      {studio === 'kit' && (
        <>
          <UiKitStage
            transform={kitTransform}
            onChangeTransform={setKitTransform}
            panMode={kitPanMode}
            onResetView={handleResetView}
          />
          <KitStepPanel />
        </>
      )}

      {/* Shared Bottom Dock: Live Runtime Budget Pill + Instant Finish Switcher */}
      <BottomDock />

      {/* Shared Interactive Zoom & Pan HUD Pill (both Signals & UI Kit!) */}
      <ViewportControls
        mode={studio}
        panMode={activePanMode}
        onTogglePanMode={handleTogglePanMode}
        zoomPct={activeZoomPct}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onResetView={handleResetView}
      />
    </div>
  );
};

function isHeroLabRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  return path === '/hero-lab' || params.get('lab') === 'hero';
}

export const App: React.FC = () => {
  const [heroLab, setHeroLab] = useState<boolean>(isHeroLabRoute);

  useEffect(() => {
    const sync = () => setHeroLab(isHeroLabRoute());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const handleBackToStudio = useCallback(() => {
    window.history.pushState(null, '', '/');
    setHeroLab(false);
  }, []);

  if (heroLab) {
    return <HeroPickerLab onBackToStudio={handleBackToStudio} />;
  }

  return (
    <DetentProvider>
      <DetentShell />
    </DetentProvider>
  );
};

export default App;
