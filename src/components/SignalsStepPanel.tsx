import React, { useState } from 'react';
import { Check, Copy, Download, Eraser, Pencil, Sparkles, Undo2, X, Video, Wand2 } from 'lucide-react';
import { useDetent } from '../core/store';
import { CURATED_FINISHES, computeRuntimeBudget } from '../core/finishes';
import { CURATED_PALETTES } from '../core/palettes';
import { FinishPanel } from './FinishPanel';
import { OpticSlider } from './OpticSlider';
import { PixelPadCanvas } from './PixelPadCanvas';
import { SymmetrySketchCanvas } from './SymmetrySketchCanvas';
import { PartsInspector } from './PartsInspector';
import {
  getPresetGridFill,
  parseSvgToPolygons,
  type GridBuildResult
} from '../signals/gridEngine';
import {
  PIXEL_LAYOUT_STAMPS,
  buildPixelStamp,
  buildSketchStarter,
  getDefaultStampForLayout,
  getPixelLayoutFolds,
  type SketchStarterId
} from '../signals/shapeBuilders';
import { isPartsForm } from '../signals/partsModel';
import {
  generateAnimatedSvgSignal,
  generateDesignMd,
  renderSpecimenCardPng
} from '../export/exporters';
import type {
  AgentState,
  CharmSelection,
  MotionBehavior,
  PixelLayout,
  PixelPadState,
  SculptFormId,
  SignalsStep,
  SketchStroke,
  SketchSymmetry
} from '../core/types';

const SCULPT_FORMS: Array<{ id: SculptFormId; name: string; tag: string; desc: string }> = [
  { id: 'iris',        name: 'Aperture Iris',   tag: 'Iris',  desc: '8-blade precision camera shutter — built for LED Matrix' },
  { id: 'chrono-dial', name: 'Chrono Dial',     tag: '3D',    desc: 'Bezel ring + 12 index detents + sweep arc' },
  { id: 'charms',      name: 'Hardware Tokens', tag: 'Token', desc: '5 sculpted DETENT hardware silhouettes' },
  { id: 'prism',       name: 'Faceted Prism',   tag: 'Grid',  desc: 'Isometric crystal cluster' },
  { id: 'torusknot',   name: 'Sculpted Knot',   tag: '3D',    desc: 'Woven knot + editable rings' },
  { id: 'gyro',        name: 'Double Gyro',     tag: '3D',    desc: 'Nested orbital precision rings' }
];

const CHARM_CHOICES: Array<{ id: CharmSelection; label: string }> = [
  { id: 'cycle',     label: 'Cycle All 5' },
  { id: 'keycap',    label: 'Keycap' },
  { id: 'knob',      label: 'Knob' },
  { id: 'capsule',   label: 'Capsule' },
  { id: 'starburst', label: 'Detent' },
  { id: 'shield',    label: 'Shield' }
];

const STUDIO_LOOKS: Array<{
  name: string;
  finishId: string;
  paletteId: string;
  backdrop: 'dark' | 'light' | 'tinted';
  dot: string;
}> = [
  { name: 'LED OLED',     finishId: 'led-matrix',    paletteId: 'mono',      backdrop: 'dark',  dot: '#a8d5e5' },
  { name: 'Block Amber',  finishId: 'block-shade',   paletteId: 'te-orange', backdrop: 'dark',  dot: '#ff5500' },
  { name: 'Perf Solid',   finishId: 'perf-solid',    paletteId: 'te-orange', backdrop: 'light', dot: '#f5f4ef' },
  { name: 'Braille Code', finishId: 'braille-dots',  paletteId: 'emerald',   backdrop: 'dark',  dot: '#10b981' },
  { name: 'Hex Cyan',     finishId: 'hex-matrix',    paletteId: 'cyan',      backdrop: 'dark',  dot: '#06b6d4' }
];

const BEHAVIORS: Array<{ id: MotionBehavior; name: string }> = [
  { id: 'spin',    name: 'Spin' },
  { id: 'cycle',   name: 'Cycle' },
  { id: 'breathe', name: 'Breathe' },
  { id: 'cascade', name: 'Cascade' },
  { id: 'stepped', name: 'Stepped' },
  { id: 'twist',   name: 'Twist' }
];

const AGENT_STATES: Array<{ id: AgentState; name: string; desc: string }> = [
  { id: 'idle',      name: 'Idle',      desc: 'Calm resting poise' },
  { id: 'listening', name: 'Listening', desc: 'Gentle responsive pulse' },
  { id: 'thinking',  name: 'Thinking',  desc: 'Energetic kinetic weave' },
  { id: 'searching', name: 'Searching', desc: 'Rhythmic radar scan' },
  { id: 'streaming', name: 'Streaming', desc: 'Continuous phase cascade' },
  { id: 'success',   name: 'Done',      desc: 'Poised completion snap' }
];

const STEP_ORDER: SignalsStep[] = ['shape', 'finish', 'motion', 'export'];
const STEP_LABELS: Record<SignalsStep, string> = {
  shape: 'Shape',
  finish: 'Finish',
  motion: 'Motion',
  export: 'Export'
};

interface SignalsStepPanelProps {
  builtGrid: GridBuildResult;
  polysA: [number, number][][];
  polysB: [number, number][][];
  onCapturePng: () => string;
  onRecordWebm: () => Promise<Blob | null>;
}

export const SignalsStepPanel: React.FC<SignalsStepPanelProps> = ({
  polysA,
  polysB,
  onCapturePng,
  onRecordWebm
}) => {
  const {
    dark,
    backdrop,
    setBackdrop,
    panelOpen,
    setPanelOpen,
    signalsStep,
    setSignalsStep,
    formId,
    setFormId,
    charmMode,
    setCharmMode,
    setGrid,
    pixelPad,
    setPixelPad,
    sketch,
    setSketch,
    setCustomSvgPolygons,
    finish,
    setFinish,
    palette,
    setPalette,
    feel,
    motion,
    setMotion,
    loadPartsPreset,
    activeSignal
  } = useDetent();

  const [shapeTab, setShapeTab] = useState<'forms' | 'pixel' | 'sketch' | 'ai'>('forms');
  const [pixelUndoStack, setPixelUndoStack] = useState<Array<PixelPadState['cells']>>([]);
  const [sketchUndoStack, setSketchUndoStack] = useState<SketchStroke[][]>([]);
  const [aiShapePrompt, setAiShapePrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [makingCard, setMakingCard] = useState(false);
  const [copiedSvg, setCopiedSvg] = useState(false);

  const budget = computeRuntimeBudget(finish, palette);
  const idx = STEP_ORDER.indexOf(signalsStep);
  const prev = idx > 0 ? STEP_ORDER[idx - 1] : null;
  const next = idx < STEP_ORDER.length - 1 ? STEP_ORDER[idx + 1] : null;

  const pushPixelUndo = () => {
    setPixelUndoStack((s) => [...s.slice(-24), { ...pixelPad.cells }]);
  };

  const pushSketchUndo = () => {
    setSketchUndoStack((s) => [...s.slice(-24), [...sketch.strokes]]);
  };

  const handleSelectForm = (id: SculptFormId) => {
    setFormId(id);
    if (id === 'prism') {
      const preset = getPresetGridFill(id);
      setGrid((prevGrid) => ({
        ...prevGrid,
        ...preset.gridPatch,
        filled: preset.filled,
        arcStrokes: []
      }));
      if (motion.behavior === 'cycle') {
        setMotion((m) => ({ ...m, behavior: 'spin' }));
      }
    } else if (id === 'iris') {
      if (motion.behavior === 'cycle') {
        setMotion((m) => ({ ...m, behavior: 'spin' }));
      }
    } else if (isPartsForm(id)) {
      loadPartsPreset(id);
      if (motion.behavior === 'cycle') {
        setMotion((m) => ({ ...m, behavior: 'spin' }));
      }
    } else if (id === 'charms') {
      setMotion((m) => ({ ...m, behavior: 'cycle' }));
    }
  };

  const handleAiShape = async () => {
    const q = aiShapePrompt.trim();
    if (!q || aiBusy) return;
    setAiBusy(true);
    setAiMsg(null);
    try {
      const resp = await fetch('/api/ai/shape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: q })
      });
      if (resp.ok) {
        const data = (await resp.json()) as { svg?: string; mode?: 'nb3' | 'gemini' | 'procedural' };
        if (data.svg) {
          const polys = parseSvgToPolygons(data.svg);
          if (polys.length) {
            setCustomSvgPolygons(polys);
            setFormId('custom-svg');
            if (motion.behavior === 'cycle') {
              setMotion((m) => ({ ...m, behavior: 'spin' }));
            }
            const sourceLabel =
              data.mode === 'nb3'
                ? 'Nano Banana 3'
                : data.mode === 'gemini'
                  ? 'Gemini Vector'
                  : 'Procedural Fallback';
            setAiMsg(`Extruded "${q}" via ${sourceLabel} (${polys.length} contour${polys.length > 1 ? 's' : ''})`);
            setAiBusy(false);
            return;
          }
        }
      }
      setAiMsg('Live NB3 server unavailable — paste any SVG below or use Grid Builder.');
    } catch {
      setAiMsg('Offline mode — paste any SVG below or sculpt live on Grid Builder.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleSvgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const polys = parseSvgToPolygons(String(reader.result));
      if (polys.length) {
        setCustomSvgPolygons(polys);
        setFormId('custom-svg');
        setAiMsg(`Extruded ${polys.length} vector contour(s) from ${file.name}`);
      } else {
        setAiMsg('Could not find closed paths in that SVG.');
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadSpecimen = async () => {
    setMakingCard(true);
    try {
      const snap = onCapturePng();
      const cardUrl = await renderSpecimenCardPng({
        finish,
        palette,
        feel,
        budget,
        signal: { ...activeSignal, name: SCULPT_FORMS.find((f) => f.id === formId)?.name || 'Custom Signal' },
        signalSnapshotUrl: snap,
        dark
      });
      const a = document.createElement('a');
      a.download = `detent-specimen-${formId}.png`;
      a.href = cardUrl;
      a.click();
    } finally {
      setMakingCard(false);
    }
  };

  return (
    <aside
      className={`step-panel fixed hud-sheet-mobile z-30 md:z-20 w-auto md:w-[294px] max-h-[52dvh] md:max-h-[calc(100dvh-146px)] hud-glass rounded-3xl md:rounded-2xl p-3.5 flex flex-col gap-2.5 md:gap-3 overflow-hidden ${
        panelOpen ? '' : 'panel-hidden'
      }`}
    >
      {/* Mobile-only Bottom Sheet Grabber + 4-Step Tabs + Close Button */}
      <div className="md:hidden shrink-0 space-y-2 pb-1.5 border-b" style={{ borderColor: 'var(--st-rim)' }}>
        <div className="flex justify-center">
          <span
            className="drag-handle w-9 h-1 rounded-full block"
            style={{ background: 'var(--st-rim-bright)' }}
            onClick={() => setPanelOpen(false)}
          />
        </div>
        <div className="flex items-center justify-between gap-1.5">
          <div
            className="flex-1 grid grid-cols-4 gap-0.5 p-0.5 rounded-full"
            style={{ background: 'var(--st-subtle)' }}
            role="tablist"
            aria-label="Creation steps"
          >
            {STEP_ORDER.map((stepId) => {
              const on = signalsStep === stepId;
              return (
                <button
                  key={stepId}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  data-mobile-step={stepId}
                  onClick={() => setSignalsStep(stepId)}
                  className="tactile h-7 rounded-full text-[11px] font-medium cursor-pointer truncate px-1"
                  style={{
                    backgroundColor: on ? 'var(--st-accent)' : 'transparent',
                    color: on ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                  }}
                >
                  {STEP_LABELS[stepId]}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            id="btn-close-sheet"
            onClick={() => setPanelOpen(false)}
            className="tactile tactile-subtle w-8 h-8 rounded-full flex items-center justify-center cursor-pointer shrink-0"
            style={{ background: 'var(--st-subtle)', color: 'var(--st-ink)' }}
            aria-label="Close panel"
          >
            <X size={14} strokeWidth={2} />
          </button>
        </div>
      </div>

      <div className="overflow-y-auto hud-scroll space-y-3 pr-0.5 flex-1">
        {/* STEP 1: SHAPE (Aperture Iris | Chrono Dial | Hardware Tokens | 2D Grid | AI/SVG) */}
        {signalsStep === 'shape' && (
          <div className="space-y-2.5">
            <div className="hidden md:block">
              <h2 className="text-sm font-semibold tracking-tight">Sculpt Signal</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--st-muted)' }}>
                Hidden 3D rig drives crisp graphic renders.
              </p>
            </div>

            <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-xl" style={{ background: 'var(--st-subtle)' }}>
              {(
                [
                  ['forms', 'Presets'],
                  ['pixel', 'Pixel'],
                  ['sketch', 'Sketch'],
                  ['ai', 'AI']
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  data-stab={id}
                  onClick={() => {
                    setShapeTab(id);
                    if (id === 'pixel') {
                      setFormId('pixel-pad');
                      if (motion.behavior === 'cycle') setMotion((m) => ({ ...m, behavior: 'spin' }));
                    } else if (id === 'sketch') {
                      setFormId('symmetry-sketch');
                      if (motion.behavior === 'cycle') setMotion((m) => ({ ...m, behavior: 'spin' }));
                    }
                  }}
                  className="tactile h-7 rounded-lg text-[11.5px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: shapeTab === id ? 'var(--st-accent)' : 'transparent',
                    color: shapeTab === id ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {shapeTab === 'forms' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-1.5">
                  {SCULPT_FORMS.map((f) => {
                    const on = formId === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        data-form={f.id}
                        onClick={() => handleSelectForm(f.id)}
                        className="tactile tactile-subtle text-left px-2.5 py-2 rounded-xl cursor-pointer block"
                        style={{
                          background: on ? 'var(--st-subtle-hover)' : 'transparent',
                          border: on ? '1px solid var(--st-rim-bright)' : '1px solid var(--st-rim)'
                        }}
                        title={f.desc}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11.5px] font-medium truncate" style={{ color: 'var(--st-ink)' }}>
                            {f.name}
                          </span>
                        </div>
                        <div className="text-[10px] mt-0.5 flex items-center justify-between" style={{ color: 'var(--st-muted)' }}>
                          <span>
                            {f.tag === '3D'
                              ? '3D Parts'
                              : f.tag === 'Token'
                                ? '5 Tokens'
                                : f.tag === 'Iris'
                                  ? '8 Blades'
                                  : '2D Grid'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Quick Signature Studio Looks (LED OLED D, Ice Glass B, Sage Clay, Teenage, Terracotta) */}
                <div className="space-y-1 pt-2 border-t" style={{ borderColor: 'var(--st-rim)' }}>
                  <span className="text-[11px] font-medium block" style={{ color: 'var(--st-muted)' }}>
                    Studio Looks
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {STUDIO_LOOKS.map((lk) => {
                      const on =
                        palette.id === lk.paletteId &&
                        finish.id === lk.finishId &&
                        backdrop === lk.backdrop;
                      return (
                        <button
                          key={lk.name}
                          type="button"
                          data-studio-look={lk.paletteId}
                          onClick={() => {
                            const f = CURATED_FINISHES.find((x) => x.id === lk.finishId);
                            const p = CURATED_PALETTES.find((x) => x.id === lk.paletteId);
                            if (f) setFinish(f);
                            if (p) setPalette(p);
                            setBackdrop(lk.backdrop);
                          }}
                          className="tactile h-6 px-2 rounded-full text-[10.5px] font-medium cursor-pointer flex items-center gap-1.5"
                          style={{
                            background: on ? 'var(--st-subtle-hover)' : 'var(--st-subtle)',
                            border: on ? '1px solid var(--st-rim-bright)' : '1px solid transparent',
                            color: 'var(--st-ink)'
                          }}
                        >
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: lk.dot }} />
                          <span>{lk.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {formId === 'charms' ? (
                  <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--st-rim)' }}>
                    <span className="text-[11px] font-medium block" style={{ color: 'var(--st-muted)' }}>
                      Token Silhouette
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {CHARM_CHOICES.map((ch) => {
                        const on = charmMode === ch.id;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            data-charm={ch.id}
                            onClick={() => setCharmMode(ch.id)}
                            className="tactile h-7 px-1.5 rounded-lg text-[11px] font-medium cursor-pointer truncate"
                            style={{
                              background: on ? 'var(--st-accent)' : 'var(--st-subtle)',
                              color: on ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                            }}
                          >
                            {ch.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : isPartsForm(formId) ? (
                  <PartsInspector />
                ) : (
                  <p className="text-[11px] px-1 leading-relaxed" style={{ color: 'var(--st-muted)' }}>
                    Tip: jump to <strong>Pixel</strong> to tap blocks from scratch, or <strong>Sketch</strong> to draw mirrored strokes live.
                  </p>
                )}
              </div>
            )}

            {shapeTab === 'pixel' && (() => {
              const activeLayout: PixelLayout = pixelPad.layout ?? 'square';
              const folds = getPixelLayoutFolds(activeLayout, pixelPad.size);
              const sizeLabels: [string, string] =
                activeLayout === 'square'
                  ? ['7×7', '9×9']
                  : activeLayout === 'hex'
                    ? ['2R', '3R']
                    : activeLayout === 'tri'
                      ? ['2×', '3×']
                      : ['8s', '12s'];
              const stamps = PIXEL_LAYOUT_STAMPS[activeLayout];

              return (
              <div className="space-y-2">
                {/* 4 Geometric Grid Layouts: Square | Hex | Tri | Polar */}
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      ['square', 'Square'],
                      ['hex', 'Hex'],
                      ['tri', 'Tri'],
                      ['polar', 'Polar']
                    ] as Array<[PixelLayout, string]>
                  ).map(([lay, lbl]) => {
                    const on = activeLayout === lay;
                    return (
                      <button
                        key={lay}
                        type="button"
                        data-px-layout={lay}
                        onClick={() => {
                          if (lay === activeLayout) return;
                          setFormId('pixel-pad');
                          setPixelUndoStack([]);
                          setPixelPad((p) => {
                            const curLay: PixelLayout = p.layout ?? 'square';
                            const saved = { ...(p.savedCellsByLayout || {}), [curLay]: { ...p.cells } };
                            const nextCells =
                              saved[lay] && Object.keys(saved[lay] || {}).length > 0
                                ? { ...saved[lay]! }
                                : buildPixelStamp(getDefaultStampForLayout(lay), p.size, lay);
                            return {
                              ...p,
                              layout: lay,
                              tool: 'draw',
                              cells: nextCells,
                              savedCellsByLayout: saved
                            };
                          });
                        }}
                        className="tactile h-6 rounded-lg text-[10.5px] font-medium cursor-pointer"
                        style={{
                          background: on ? 'var(--st-accent)' : 'var(--st-subtle)',
                          color: on ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                        }}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>

                {/* Resolution + Layer A/B + Eraser + Symmetry + Undo/Clear */}
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    {([7, 9] as const).map((sz, i) => (
                      <button
                        key={sz}
                        type="button"
                        data-px-size={sz}
                        onClick={() => {
                          pushPixelUndo();
                          setFormId('pixel-pad');
                          setPixelPad((p) => {
                            const curLay: PixelLayout = p.layout ?? 'square';
                            return {
                              ...p,
                              size: sz,
                              cells: buildPixelStamp(getDefaultStampForLayout(curLay), sz, curLay)
                            };
                          });
                        }}
                        className="tactile h-6 px-1.5 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap"
                        style={{
                          background: pixelPad.size === sz ? 'var(--st-accent)' : 'var(--st-subtle)',
                          color: pixelPad.size === sz ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                        }}
                      >
                        {sizeLabels[i]}
                      </button>
                    ))}
                    {(['A', 'B'] as const).map((gk) => {
                      const on = (pixelPad.tool ?? 'draw') === 'draw' && pixelPad.activeGroup === gk;
                      return (
                        <button
                          key={gk}
                          type="button"
                          onClick={() => setPixelPad((p) => ({ ...p, tool: 'draw', activeGroup: gk }))}
                          className="tactile w-6 h-6 rounded-md text-[11px] font-semibold cursor-pointer flex items-center justify-center"
                          style={{
                            background: on ? 'var(--st-subtle-hover)' : 'var(--st-subtle)',
                            border: on
                              ? `1.5px solid ${gk === 'A' ? palette.c1 : palette.c2}`
                              : '1px solid transparent',
                            color: 'var(--st-ink)'
                          }}
                          title={`Paint Layer ${gk}`}
                        >
                          {gk}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      data-px-tool="erase"
                      onClick={() =>
                        setPixelPad((p) => ({
                          ...p,
                          tool: (p.tool ?? 'draw') === 'erase' ? 'draw' : 'erase'
                        }))
                      }
                      className="tactile w-6 h-6 rounded-md flex items-center justify-center cursor-pointer"
                      style={{
                        background: (pixelPad.tool ?? 'draw') === 'erase' ? 'var(--st-accent)' : 'var(--st-subtle)',
                        color: (pixelPad.tool ?? 'draw') === 'erase' ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                      }}
                      title="Erase cells (or right-click drag)"
                      aria-label="Erase pixel blocks"
                    >
                      <Eraser size={12} />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-px-sym={pixelPad.symmetry}
                      onClick={() =>
                        setPixelPad((p) => ({
                          ...p,
                          symmetry:
                            p.symmetry === 'radial4'
                              ? 'mirror'
                              : p.symmetry === 'mirror'
                                ? 'off'
                                : 'radial4'
                        }))
                      }
                      className="tactile h-6 px-1.5 rounded-md text-[10.5px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                      style={{ background: 'var(--st-subtle)', color: 'var(--st-ink)' }}
                      title={`Cycle symmetry: ${folds}× Radial, Mirror, Single`}
                    >
                      {pixelPad.symmetry === 'radial4' ? `${folds}×` : pixelPad.symmetry === 'mirror' ? 'Mirror' : 'Single'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const last = pixelUndoStack[pixelUndoStack.length - 1];
                        if (!last) return;
                        setPixelUndoStack((s) => s.slice(0, -1));
                        setPixelPad((p) => ({ ...p, cells: last }));
                      }}
                      className="tactile w-6 h-6 rounded-md flex items-center justify-center cursor-pointer tactile-subtle"
                      style={{ color: 'var(--st-muted)' }}
                      title="Undo"
                      aria-label="Undo pixel stroke"
                    >
                      <Undo2 size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pushPixelUndo();
                        setPixelPad((p) => ({ ...p, cells: {} }));
                      }}
                      className="tactile w-6 h-6 rounded-md flex items-center justify-center cursor-pointer tactile-subtle"
                      style={{ color: 'var(--st-muted)' }}
                      title="Clear Grid"
                      aria-label="Clear pixel pad"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>

                <PixelPadCanvas
                  pad={pixelPad}
                  palette={palette}
                  onPushUndo={pushPixelUndo}
                  onChangePad={(updater) => {
                    setFormId('pixel-pad');
                    setPixelPad(updater);
                  }}
                />

                {/* 1-Tap Layout-Specific Starter Stamps */}
                <div className="grid grid-cols-4 gap-1">
                  {stamps.map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      data-px-stamp={id}
                      onClick={() => {
                        pushPixelUndo();
                        setFormId('pixel-pad');
                        setPixelPad((p) => ({
                          ...p,
                          tool: 'draw',
                          cells: buildPixelStamp(id, p.size, activeLayout)
                        }));
                      }}
                      className="tactile tactile-subtle h-6 rounded-lg text-[10.5px] font-medium cursor-pointer"
                      style={{ background: 'var(--st-subtle)', color: 'var(--st-ink)' }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <OpticSlider
                    compact
                    label="Depth"
                    value={pixelPad.depth}
                    min={0.08}
                    max={0.62}
                    step={0.02}
                    displayValue={pixelPad.depth.toFixed(2)}
                    onChange={(v) => setPixelPad((p) => ({ ...p, depth: v }))}
                  />
                  <OpticSlider
                    compact
                    label="Gap"
                    value={pixelPad.gap}
                    min={0.004}
                    max={0.048}
                    step={0.002}
                    displayValue={`${Math.round(pixelPad.gap * 1000)}`}
                    onChange={(v) => setPixelPad((p) => ({ ...p, gap: v }))}
                  />
                </div>
              </div>
              );
            })()}

            {shapeTab === 'sketch' && (
              <div className="space-y-2">
                {/* Cursor Symmetry: Single (freehand writing) | Mirror | 4x | 6x | 8x */}
                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      ['single', 'Single'],
                      ['mirror', 'Mirror'],
                      ['rot4', '4×'],
                      ['rot6', '6×'],
                      ['rot8', '8×']
                    ] as Array<[SketchSymmetry, string]>
                  ).map(([sym, lbl]) => (
                    <button
                      key={sym}
                      type="button"
                      data-sk-sym={sym}
                      onClick={() => {
                        setFormId('symmetry-sketch');
                        setSketch((s) => ({ ...s, symmetry: sym }));
                      }}
                      className="tactile h-6 rounded-lg text-[10.5px] font-medium cursor-pointer"
                      style={{
                        background: sketch.symmetry === sym ? 'var(--st-accent)' : 'var(--st-subtle)',
                        color: sketch.symmetry === sym ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                      }}
                      title={
                        sym === 'single'
                          ? 'Single cursor — freehand drawing & characters'
                          : sym === 'mirror'
                            ? '2× Horizontal Mirror'
                            : `${lbl} Radial Spin`
                      }
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {/* Draw / Erase Tool + Layer A/B + Undo / Clear */}
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <div className="flex items-center gap-0.5 p-0.5 rounded-lg" style={{ background: 'var(--st-subtle)' }}>
                      <button
                        type="button"
                        data-sk-tool="draw"
                        onClick={() => setSketch((s) => ({ ...s, tool: 'draw' }))}
                        className="tactile h-6 px-2 rounded-md text-[11px] font-medium cursor-pointer flex items-center gap-1"
                        style={{
                          background: (sketch.tool ?? 'draw') === 'draw' ? 'var(--st-accent)' : 'transparent',
                          color: (sketch.tool ?? 'draw') === 'draw' ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                        }}
                        title="Draw strokes"
                      >
                        <Pencil size={11} />
                        Draw
                      </button>
                      <button
                        type="button"
                        data-sk-tool="erase"
                        onClick={() => setSketch((s) => ({ ...s, tool: 'erase' }))}
                        className="tactile h-6 px-2 rounded-md text-[11px] font-medium cursor-pointer flex items-center gap-1"
                        style={{
                          background: (sketch.tool ?? 'draw') === 'erase' ? 'var(--st-accent)' : 'transparent',
                          color: (sketch.tool ?? 'draw') === 'erase' ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                        }}
                        title="Brush eraser (or right-click drag)"
                      >
                        <Eraser size={11} />
                        Erase
                      </button>
                    </div>

                    {(['A', 'B'] as const).map((gk) => {
                      const on = (sketch.tool ?? 'draw') === 'draw' && sketch.activeGroup === gk;
                      return (
                        <button
                          key={gk}
                          type="button"
                          onClick={() => setSketch((s) => ({ ...s, tool: 'draw', activeGroup: gk }))}
                          className="tactile w-6 h-6 rounded-md text-[11px] font-semibold cursor-pointer flex items-center justify-center"
                          style={{
                            background: on ? 'var(--st-subtle-hover)' : 'var(--st-subtle)',
                            border: on
                              ? `1.5px solid ${gk === 'A' ? palette.c1 : palette.c2}`
                              : '1px solid transparent',
                            color: 'var(--st-ink)'
                          }}
                          title={`Draw Layer ${gk}`}
                        >
                          {gk}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const last = sketchUndoStack[sketchUndoStack.length - 1];
                        if (!last) return;
                        setSketchUndoStack((s) => s.slice(0, -1));
                        setSketch((sk) => ({ ...sk, strokes: last }));
                      }}
                      className="tactile w-6 h-6 rounded-md flex items-center justify-center cursor-pointer tactile-subtle"
                      style={{ color: 'var(--st-muted)' }}
                      title="Undo"
                      aria-label="Undo sketch edit"
                    >
                      <Undo2 size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pushSketchUndo();
                        setSketch((sk) => ({ ...sk, strokes: [] }));
                      }}
                      className="tactile w-6 h-6 rounded-md flex items-center justify-center cursor-pointer tactile-subtle"
                      style={{ color: 'var(--st-muted)' }}
                      title="Clear Canvas"
                      aria-label="Clear sketch canvas"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>

                <SymmetrySketchCanvas
                  sketch={sketch}
                  palette={palette}
                  onPushUndo={pushSketchUndo}
                  onChangeSketch={(updater) => {
                    setFormId('symmetry-sketch');
                    setSketch(updater);
                  }}
                />

                {/* Quick Sketch Starters */}
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['turbine', 'Turbine'],
                      ['petals', 'Petals'],
                      ['orbits', 'Orbits']
                    ] as Array<[SketchStarterId, string]>
                  ).map(([sid, lbl]) => (
                    <button
                      key={sid}
                      type="button"
                      data-sk-starter={sid}
                      onClick={() => {
                        pushSketchUndo();
                        setFormId('symmetry-sketch');
                        const st = buildSketchStarter(sid);
                        setSketch((s) => ({ ...s, tool: 'draw', symmetry: st.symmetry, strokes: st.strokes }));
                      }}
                      className="tactile tactile-subtle h-6 rounded-lg text-[10.5px] font-medium cursor-pointer"
                      style={{ background: 'var(--st-subtle)', color: 'var(--st-ink)' }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <OpticSlider
                    compact
                    label={(sketch.tool ?? 'draw') === 'erase' ? 'Eraser' : 'Stroke'}
                    value={sketch.strokeWidth}
                    min={0.035}
                    max={0.16}
                    step={0.005}
                    displayValue={`${Math.round(sketch.strokeWidth * 100)}`}
                    onChange={(v) => setSketch((s) => ({ ...s, strokeWidth: v }))}
                  />
                  <OpticSlider
                    compact
                    label="Depth"
                    value={sketch.depth}
                    min={0.08}
                    max={0.62}
                    step={0.02}
                    displayValue={sketch.depth.toFixed(2)}
                    onChange={(v) => setSketch((s) => ({ ...s, depth: v }))}
                  />
                </div>
              </div>
            )}

            {shapeTab === 'ai' && (
              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium block" style={{ color: 'var(--st-muted)' }}>
                    Nano Banana 3 · Prompt → 3D Graphic Shape
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      enterKeyHint="go"
                      value={aiShapePrompt}
                      onChange={(e) => setAiShapePrompt(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAiShape()}
                      placeholder="e.g. brutalist lightning bolt…"
                      className="flex-1 min-w-0 h-9 md:h-8 px-2.5 rounded-lg text-xs outline-none"
                      style={{
                        background: 'var(--st-subtle)',
                        border: '1px solid var(--st-rim)',
                        color: 'var(--st-ink)'
                      }}
                    />
                    <button
                      type="button"
                      disabled={aiBusy}
                      onClick={handleAiShape}
                      className="tactile h-9 md:h-8 px-3 md:px-2.5 rounded-lg text-xs font-medium cursor-pointer flex items-center gap-1 shrink-0"
                      style={{ background: 'var(--st-accent)', color: 'var(--st-accent-ink)' }}
                    >
                      <Wand2 size={12} />
                      {aiBusy ? '…' : 'Make'}
                    </button>
                  </div>
                </div>

                <label
                  className="tactile tactile-subtle w-full py-3 px-3 rounded-xl text-xs font-medium cursor-pointer flex flex-col items-center gap-1 text-center"
                  style={{ border: '1.5px dashed var(--st-rim-bright)', color: 'var(--st-ink)' }}
                >
                  <span>Drop or Upload Any .SVG Logo</span>
                  <span className="text-[11px]" style={{ color: 'var(--st-muted)' }}>
                    Extrudes live into 3D graphic motion
                  </span>
                  <input type="file" accept=".svg,image/svg+xml" onChange={handleSvgUpload} className="hidden" />
                </label>

                {aiMsg && (
                  <p className="text-[11px] px-2.5 py-1.5 rounded-lg" style={{ background: 'var(--st-subtle)', color: 'var(--st-muted)' }}>
                    {aiMsg}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* STEP 2: SHARED EXTENSIBLE FINISH PANEL */}
        {signalsStep === 'finish' && <FinishPanel />}

        {/* STEP 3: MOTION + SEMANTIC 6-STATE AGENT CONTRACT */}
        {signalsStep === 'motion' && (
          <div className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold tracking-tight">Motion &amp; Agent States</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--st-muted)' }}>
                6 semantic AI states — zero timeline keyframes.
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium block" style={{ color: 'var(--st-muted)' }}>
                6-State Agent Contract
              </span>
              <div className="grid grid-cols-3 gap-1">
                {AGENT_STATES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    data-agent-state={st.id}
                    onClick={() => setMotion((m) => ({ ...m, agentState: st.id }))}
                    className="tactile py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                    style={{
                      background: motion.agentState === st.id ? 'var(--st-accent)' : 'var(--st-subtle)',
                      color: motion.agentState === st.id ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                    }}
                    title={st.desc}
                  >
                    {st.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--st-rim)' }}>
              <span className="text-xs font-medium block" style={{ color: 'var(--st-muted)' }}>
                Base Choreography
              </span>
              <div className="grid grid-cols-3 gap-1">
                {BEHAVIORS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    data-beh={b.id}
                    onClick={() => setMotion((m) => ({ ...m, behavior: b.id }))}
                    className="tactile py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                    style={{
                      background: motion.behavior === b.id ? 'var(--st-subtle-hover)' : 'var(--st-subtle)',
                      color: motion.behavior === b.id ? 'var(--st-ink)' : 'var(--st-muted)',
                      border: motion.behavior === b.id ? '1px solid var(--st-rim-bright)' : '1px solid transparent'
                    }}
                  >
                    {b.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--st-rim)' }}>
              <OpticSlider
                label="Speed"
                value={motion.speed}
                min={0.05}
                max={1.0}
                step={0.02}
                displayValue={`${Math.round(motion.speed * 100)}%`}
                onChange={(v) => setMotion((m) => ({ ...m, speed: v }))}
              />
              <OpticSlider
                label="Axis Tilt"
                value={motion.tilt}
                min={-75}
                max={75}
                step={1}
                displayValue={`${Math.round(motion.tilt)}°`}
                onChange={(v) => setMotion((m) => ({ ...m, tilt: v }))}
              />
            </div>
          </div>
        )}

        {/* STEP 4: EXPORTS & SPECIMEN CARD */}
        {signalsStep === 'export' && (
          <div className="space-y-2.5">
            <div>
              <h2 className="text-sm font-semibold tracking-tight">Export Signal</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--st-muted)' }}>
                Save your loading signal as an animated SVG, WebM loop, PNG, or specimen card.
              </p>
            </div>

            <button
              type="button"
              id="btn-sig-specimen"
              disabled={makingCard}
              onClick={handleDownloadSpecimen}
              className="tactile w-full py-2.5 px-3 rounded-xl text-xs font-semibold cursor-pointer flex items-center justify-between"
              style={{ background: 'var(--st-accent)', color: 'var(--st-accent-ink)' }}
            >
              <span className="flex items-center gap-1.5">
                <Sparkles size={13} />
                {makingCard ? 'Rendering Card…' : 'Download Specimen Card'}
              </span>
              <span className="font-mono text-[11px] opacity-75">1200×630</span>
            </button>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const a = document.createElement('a');
                  a.download = `detent-${formId}.png`;
                  a.href = onCapturePng();
                  a.click();
                }}
                className="tactile tactile-subtle py-2 px-2.5 rounded-xl text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5"
                style={{ border: '1px solid var(--st-rim)', color: 'var(--st-ink)' }}
              >
                <Download size={12} />
                PNG
              </button>
              <button
                type="button"
                disabled={recording}
                onClick={async () => {
                  setRecording(true);
                  const blob = await onRecordWebm();
                  if (blob) {
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = `detent-${formId}-loop.webm`;
                    a.click();
                  }
                  setRecording(false);
                }}
                className="tactile tactile-subtle py-2 px-2.5 rounded-xl text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5"
                style={{ border: '1px solid var(--st-rim)', color: 'var(--st-ink)' }}
              >
                <Video size={12} />
                {recording ? '4s…' : '4s WebM'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const svg = generateAnimatedSvgSignal(polysA, polysB, palette, motion.behavior);
                  navigator.clipboard?.writeText(svg);
                  setCopiedSvg(true);
                  setTimeout(() => setCopiedSvg(false), 1400);
                }}
                className="tactile tactile-subtle py-2 px-2.5 rounded-xl text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5"
                style={{ border: '1px solid var(--st-rim)', color: 'var(--st-ink)' }}
              >
                {copiedSvg ? <Check size={12} /> : <Copy size={12} />}
                {copiedSvg ? 'Copied!' : 'Copy SVG'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const md = generateDesignMd({ finish, palette, feel, budget });
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
                  a.download = 'DESIGN.md';
                  a.click();
                }}
                className="tactile tactile-subtle py-2 px-2.5 rounded-xl text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5"
                style={{ border: '1px solid var(--st-rim)', color: 'var(--st-ink)' }}
              >
                <Download size={12} />
                DESIGN.md
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Guided Footer Nav + Always-Available Quick Bridge */}
      <div className="pt-2 border-t flex items-center justify-between gap-2 shrink-0" style={{ borderColor: 'var(--st-rim)' }}>
        {prev ? (
          <button
            type="button"
            onClick={() => setSignalsStep(prev)}
            className="tactile px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer tactile-subtle"
            style={{ color: 'var(--st-muted)' }}
          >
            ← {STEP_LABELS[prev]}
          </button>
        ) : (
          <span />
        )}
        {next ? (
          <button
            type="button"
            id="btn-sig-next"
            onClick={() => setSignalsStep(next)}
            className="tactile px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
            style={{ background: 'var(--st-accent)', color: 'var(--st-accent-ink)' }}
          >
            Next: {STEP_LABELS[next]} →
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setSignalsStep('shape')}
            className="tactile px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer tactile-subtle"
            style={{ color: 'var(--st-ink)' }}
          >
            Edit Shape
          </button>
        )}
      </div>
    </aside>
  );
};
