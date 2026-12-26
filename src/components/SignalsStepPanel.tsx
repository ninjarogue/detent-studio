import React, { useState } from 'react';
import { Check, Copy, Download, Sparkles, Undo2, X, Video, Wand2 } from 'lucide-react';
import { useDetent } from '../core/store';
import { CURATED_FINISHES, computeRuntimeBudget } from '../core/finishes';
import { CURATED_PALETTES } from '../core/palettes';
import { FinishPanel } from './FinishPanel';
import { OpticSlider } from './OpticSlider';
import { Grid2DCanvas } from './Grid2DCanvas';
import { PartsInspector } from './PartsInspector';
import {
  getPresetGridFill,
  parseSvgToPolygons,
  type GridBuildResult
} from '../signals/gridEngine';
import { isPartsForm } from '../signals/partsModel';
import {
  generateAnimatedSvgSignal,
  generateDesignMd,
  renderSpecimenCardPng
} from '../export/exporters';
import type {
  AgentState,
  CharmSelection,
  GridMode,
  GridState,
  MotionBehavior,
  SculptFormId,
  SignalsStep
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
  { name: 'LED OLED',   finishId: 'led-matrix',       paletteId: 'mono',       backdrop: 'dark',   dot: '#a8d5e5' },
  { name: 'Ice Glass',  finishId: 'glossy-glass',     paletteId: 'ice-glass',  backdrop: 'tinted', dot: '#7dc5e6' },
  { name: 'Sage Clay',  finishId: 'mottled-clay',     paletteId: 'sage-clay',  backdrop: 'tinted', dot: '#6b9470' },
  { name: 'Teenage',    finishId: 'editorial-vector', paletteId: 'te-orange',  backdrop: 'tinted', dot: '#ff5500' },
  { name: 'Terracotta', finishId: 'mottled-clay',     paletteId: 'terracotta', backdrop: 'tinted', dot: '#de8363' }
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
  builtGrid,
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
    grid,
    setGrid,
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

  const [shapeTab, setShapeTab] = useState<'forms' | 'grid' | 'ai'>('forms');
  const [undoStack, setUndoStack] = useState<Array<{ filled: GridState['filled']; arcStrokes: GridState['arcStrokes'] }>>([]);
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

  const pushUndo = () => {
    setUndoStack((s) => [...s.slice(-24), { filled: { ...grid.filled }, arcStrokes: [...grid.arcStrokes] }]);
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

  const handleOpenDualStarter = () => {
    const preset = getPresetGridFill('venn');
    setFormId('custom-grid');
    setGrid((prevGrid) => ({
      ...prevGrid,
      ...preset.gridPatch,
      filled: preset.filled,
      arcStrokes: []
    }));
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
            <div>
              <h2 className="text-sm font-semibold tracking-tight">Sculpt Signal</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--st-muted)' }}>
                Hidden 3D rig drives crisp graphic renders.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl" style={{ background: 'var(--st-subtle)' }}>
              {(
                [
                  ['forms', 'Forms'],
                  ['grid', 'Grid'],
                  ['ai', 'AI / SVG']
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  data-stab={id}
                  onClick={() => {
                    setShapeTab(id);
                    if (id === 'grid' && !['prism', 'custom-grid'].includes(formId)) {
                      handleOpenDualStarter();
                    }
                  }}
                  className="tactile h-7 rounded-lg text-xs font-medium cursor-pointer"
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
                    Tip: switch to <strong>Ice Glass</strong> + <strong>Chrono Dial</strong> for translucent cel glass, or open <strong>Grid</strong> to paint on Twin Diamonds.
                  </p>
                )}
              </div>
            )}

            {shapeTab === 'grid' && (
              <div className="space-y-2">
                {/* 5 Grids */}
                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      ['dual', 'Dual'],
                      ['polar', 'Polar'],
                      ['iso', 'Iso'],
                      ['hex', 'Hex'],
                      ['swiss', 'Swiss']
                    ] as Array<[GridMode, string]>
                  ).map(([m, lbl]) => (
                    <button
                      key={m}
                      type="button"
                      data-gmode={m}
                      onClick={() => {
                        if (m === 'dual') {
                          handleOpenDualStarter();
                        } else {
                          setFormId('custom-grid');
                          setGrid((prevGrid) => ({ ...prevGrid, mode: m, filled: {}, arcStrokes: [] }));
                        }
                      }}
                      className="tactile h-6 rounded-lg text-[11px] font-medium cursor-pointer"
                      style={{
                        background: grid.mode === m ? 'var(--st-accent)' : 'var(--st-subtle)',
                        color: grid.mode === m ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                      }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {/* Layer (A/B) + Symmetry + Undo/Clear */}
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <span className="text-[10.5px] font-medium mr-0.5" style={{ color: 'var(--st-muted)' }}>
                      Layer
                    </span>
                    {(['A', 'B'] as const).map((gk) => (
                      <button
                        key={gk}
                        type="button"
                        onClick={() => setGrid((g) => ({ ...g, activeGroup: gk }))}
                        className="tactile w-6 h-6 rounded-md text-[11px] font-semibold cursor-pointer flex items-center justify-center"
                        style={{
                          background: grid.activeGroup === gk ? 'var(--st-subtle-hover)' : 'var(--st-subtle)',
                          border: grid.activeGroup === gk ? `1.5px solid ${gk === 'A' ? palette.c1 : palette.c2}` : '1px solid transparent',
                          color: 'var(--st-ink)'
                        }}
                        title={`Paint Layer ${gk}`}
                      >
                        {gk}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setGrid((g) => ({
                          ...g,
                          symmetry: g.symmetry === 'mirror' ? 'radial' : g.symmetry === 'radial' ? 'off' : 'mirror'
                        }))
                      }
                      className="tactile h-6 px-2 rounded-md text-[11px] font-medium cursor-pointer"
                      style={{ background: 'var(--st-subtle)', color: 'var(--st-ink)' }}
                      title="Toggle Symmetry"
                    >
                      {grid.symmetry === 'mirror' ? '2× Mirror' : grid.symmetry === 'radial' ? '★ Radial' : '1× Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const last = undoStack[undoStack.length - 1];
                        if (!last) return;
                        setUndoStack((s) => s.slice(0, -1));
                        setGrid((g) => ({ ...g, filled: last.filled, arcStrokes: last.arcStrokes }));
                      }}
                      className="tactile w-6 h-6 rounded-md flex items-center justify-center cursor-pointer tactile-subtle"
                      style={{ color: 'var(--st-muted)' }}
                      title="Undo"
                    >
                      <Undo2 size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pushUndo();
                        setGrid((g) => ({ ...g, filled: {}, arcStrokes: [] }));
                      }}
                      className="tactile w-6 h-6 rounded-md flex items-center justify-center cursor-pointer tactile-subtle"
                      style={{ color: 'var(--st-muted)' }}
                      title="Clear Grid"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>

                <Grid2DCanvas
                  grid={grid}
                  built={builtGrid}
                  palette={palette}
                  dark={dark}
                  onPushUndo={pushUndo}
                  onChangeGrid={(updater) => {
                    setFormId('custom-grid');
                    setGrid(updater);
                  }}
                />

                {grid.mode === 'dual' && (
                  <OpticSlider
                    compact
                    label="Dual Overlap"
                    value={grid.dualOffset}
                    min={0}
                    max={0.58}
                    step={0.01}
                    displayValue={`${Math.round(grid.dualOffset * 100)}%`}
                    onChange={(v) => setGrid((g) => ({ ...g, dualOffset: v }))}
                  />
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <OpticSlider
                    compact
                    label="Depth"
                    value={grid.depth}
                    min={0.08}
                    max={0.62}
                    step={0.02}
                    displayValue={grid.depth.toFixed(2)}
                    onChange={(v) => setGrid((g) => ({ ...g, depth: v }))}
                  />
                  <OpticSlider
                    compact
                    label="Gap"
                    value={grid.gap}
                    min={0}
                    max={0.06}
                    step={0.002}
                    displayValue={`${Math.round(grid.gap * 1000)}`}
                    onChange={(v) => setGrid((g) => ({ ...g, gap: v }))}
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
