import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Circle,
  Copy,
  Eye,
  EyeOff,
  Layers,
  MousePointerClick,
  Orbit,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Moon,
  Trash2,
  X
} from 'lucide-react';
import { CURATED_FINISHES } from '../core/finishes';
import { CURATED_PALETTES } from '../core/palettes';
import type { FinishSpec, MotionState, PaletteSpec } from '../core/types';
import { OpticSlider } from '../components/OpticSlider';
import { ViewportControls } from '../components/ViewportControls';
import { DetentWebGLRenderer } from '../signals/webglRenderer';
import {
  createAddedPart,
  createFormParts,
  nextPartId,
  type PartKind,
  type ScenePart
} from '../signals/partsModel';

type UxOption = 'sliders' | 'parts' | 'canvas-pick';
type LabPreset = 'torusknot' | 'gyro' | 'orb';

const CRIMSON_WIRE_PALETTE: PaletteSpec = {
  id: 'crimson-wire',
  name: 'Crimson Wire',
  c1: '#fda4af',
  c2: '#fb7185',
  c3: '#1f0b12'
};

const LAB_PALETTES: PaletteSpec[] = [CRIMSON_WIRE_PALETTE, ...CURATED_PALETTES.slice(0, 5)];

const OPTION_META: Array<{
  id: UxOption;
  badge: string;
  label: string;
  tagline: string;
}> = [
  {
    id: 'sliders',
    badge: 'Option 1',
    label: 'Form Sliders',
    tagline: 'Simple & fast — pick a form and dial ring count, radius, thickness & core right underneath.'
  },
  {
    id: 'parts',
    badge: 'Option 2',
    label: 'Parts Stack',
    tagline: 'Modular layers — select any part, stack multiple halo rings with "+ Add Part", edit independently.'
  },
  {
    id: 'canvas-pick',
    badge: 'Option 3',
    label: 'Canvas Pick + Parts',
    tagline: 'Click the outer ring or knot directly on the 3D canvas to highlight, quick-edit, duplicate, or delete.'
  }
];

const ADD_CATALOG: Array<{ kind: PartKind; label: string; desc: string }> = [
  { kind: 'ring', label: 'Halo Ring', desc: 'Full 360° or open kinetic arc' },
  { kind: 'beads', label: 'Orbit Nodes', desc: 'Ring of satellite spheres' },
  { kind: 'sphere', label: 'Core Sphere', desc: 'Centered sculptural orb' },
  { kind: 'knot', label: 'Torus Knot', desc: 'Parametric P/Q woven loop' }
];

interface Edit3DUxLabProps {
  onExitLab: () => void;
}

export const Edit3DUxLab: React.FC<Edit3DUxLabProps> = ({ onExitLab }) => {
  const [dark, setDark] = useState(true);
  const [option, setOption] = useState<UxOption>('canvas-pick');
  const [preset, setPreset] = useState<LabPreset>('torusknot');
  const [parts, setParts] = useState<ScenePart[]>(() => createFormParts('torusknot'));
  const [selectedId, setSelectedId] = useState<string | null>('part-knot-ring');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [addTrayOpen, setAddTrayOpen] = useState(false);

  // Start in CAD Blueprint + Crimson Wire matching the user's screenshot!
  const [finish, setFinish] = useState<FinishSpec>(CURATED_FINISHES[1]);
  const [palette, setPalette] = useState<PaletteSpec>(CRIMSON_WIRE_PALETTE);
  const [paused, setPaused] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [panMode, setPanMode] = useState(false);
  const [motion] = useState<MotionState>({
    behavior: 'spin',
    speed: 0.36,
    tilt: 14,
    agentState: 'idle'
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<DetentWebGLRenderer | null>(null);

  useEffect(() => {
    document.body.classList.toggle('studio-dark', dark);
    document.body.classList.toggle('studio-light', !dark);
  }, [dark]);

  // Mount WebGL2 renderer
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const r = new DetentWebGLRenderer(cv);
    rendererRef.current = r;
    r.setOnZoomChange((pct) => setZoomPct(pct));
    r.setOnPartPick(
      (id) => setSelectedId(id),
      (id) => setHoveredId(id)
    );
    r.setNavMode(panMode ? 'pan' : 'orbit');
    r.setScene({
      formId: preset,
      finish,
      palette,
      motion,
      dark,
      paused,
      panelBias: -0.44,
      parts,
      selectedPartId: selectedId,
      hoveredPartId: hoveredId,
      enablePicking: option === 'canvas-pick'
    });
    r.start();
    return () => {
      r.dispose();
      if (rendererRef.current === r) rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    rendererRef.current?.setNavMode(panMode ? 'pan' : 'orbit');
  }, [panMode]);

  useEffect(() => {
    rendererRef.current?.setScene({
      formId: preset,
      finish,
      palette,
      motion,
      dark,
      paused,
      panelBias: -0.44,
      parts,
      selectedPartId: selectedId,
      hoveredPartId: hoveredId,
      enablePicking: option === 'canvas-pick'
    });
  }, [preset, finish, palette, motion, dark, paused, parts, selectedId, hoveredId, option]);

  const handleLoadPreset = (nextPreset: LabPreset) => {
    setPreset(nextPreset);
    const nextParts = createFormParts(nextPreset);
    setParts(nextParts);
    const firstRing = nextParts.find((p) => p.kind === 'ring');
    setSelectedId(firstRing?.id || nextParts[0]?.id || null);
  };

  const updatePart = useCallback((id: string, patch: Partial<ScenePart>) => {
    setParts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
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
      setSelectedId(copy.id);
      return [...prev, copy];
    });
  }, []);

  const deletePart = useCallback((id: string) => {
    setParts((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((p) => p.id !== id);
      setSelectedId((cur) => (cur === id ? next[0]?.id || null : cur));
      return next;
    });
  }, []);

  const addPart = useCallback((kind: PartKind) => {
    setParts((prev) => {
      const created = createAddedPart(kind, prev.length);
      setSelectedId(created.id);
      return [...prev, created];
    });
  }, []);

  // Option 1 helper: adjust total outer ring count cleanly (0..3) while keeping shared ring params
  const ringParts = useMemo(() => parts.filter((p) => p.kind === 'ring'), [parts]);
  const primaryRing = ringParts[0] || null;
  const primaryCore = useMemo(
    () => parts.find((p) => p.kind !== 'ring') || parts[0] || null,
    [parts]
  );

  const setRingCountOption1 = (targetCount: number) => {
    setParts((prev) => {
      const nonRings = prev.filter((p) => p.kind !== 'ring');
      const existingRings = prev.filter((p) => p.kind === 'ring');
      const template = existingRings[0] || {
        id: nextPartId('ring'),
        name: 'Outer Ring',
        kind: 'ring' as const,
        visible: true,
        group: 'B' as const,
        radius: 1.08,
        thickness: 0.044,
        arcSweep: 1.0,
        count: 6,
        qLoops: 3,
        scale: 1.0,
        tiltX: 24,
        tiltY: 0,
        tiltZ: 0,
        spinSpeed: -0.45,
        spinAxis: 'z' as const
      };
      const nextRings: ScenePart[] = [];
      for (let i = 0; i < targetCount; i++) {
        if (existingRings[i]) {
          nextRings.push(existingRings[i]);
        } else {
          nextRings.push({
            ...template,
            id: nextPartId('ring'),
            name: i === 0 ? 'Outer Ring' : `Outer Ring ${i + 1}`,
            radius: Math.min(1.58, Number((template.radius + i * 0.14).toFixed(2))),
            tiltX: i === 0 ? template.tiltX : ((template.tiltX + i * 52 + 90) % 180) - 90,
            tiltY: i === 0 ? template.tiltY : i * 42 - 20,
            spinSpeed: i % 2 === 0 ? template.spinSpeed : -template.spinSpeed || 0.55
          });
        }
      }
      return [...nonRings, ...nextRings];
    });
  };

  const updateAllRingsOption1 = (patch: Partial<ScenePart>) => {
    setParts((prev) => {
      let ringIdx = 0;
      return prev.map((p) => {
        if (p.kind !== 'ring') return p;
        const i = ringIdx++;
        if (patch.radius !== undefined) {
          return { ...p, ...patch, radius: Math.min(1.65, patch.radius + i * 0.14) };
        }
        return { ...p, ...patch };
      });
    });
  };

  const selectedPart = parts.find((p) => p.id === selectedId) || null;
  const hoveredPart = parts.find((p) => p.id === hoveredId) || null;
  const activeOptionMeta = OPTION_META.find((m) => m.id === option) || OPTION_META[0];

  const renderPartSliders = (part: ScenePart) => (
    <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--st-rim)' }}>
      <div className="flex items-center justify-between gap-1 pb-0.5">
        <span className="text-xs font-semibold truncate" style={{ color: 'var(--st-ink)' }}>
          {part.name}
        </span>
        <div className="flex items-center gap-1">
          {(['A', 'B'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => updatePart(part.id, { group: g })}
              className="tactile w-5 h-5 rounded-md text-[10px] font-bold cursor-pointer"
              style={{
                background: part.group === g ? 'var(--st-subtle-hover)' : 'var(--st-subtle)',
                border: part.group === g ? `1.5px solid ${g === 'A' ? palette.c1 : palette.c2}` : '1px solid transparent',
                color: 'var(--st-ink)'
              }}
              title={`Color Layer ${g}`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      <OpticSlider
        compact
        label={part.kind === 'sphere' ? 'Core Radius' : 'Radius'}
        value={part.radius}
        min={part.kind === 'sphere' ? 0.16 : 0.45}
        max={part.kind === 'sphere' ? 0.95 : 1.62}
        step={0.02}
        displayValue={part.radius.toFixed(2)}
        onChange={(v) => updatePart(part.id, { radius: v })}
      />

      {part.kind !== 'sphere' && (
        <OpticSlider
          compact
          label={part.kind === 'beads' ? 'Node Size' : 'Thickness'}
          value={part.thickness}
          min={part.kind === 'knot' ? 0.06 : 0.014}
          max={part.kind === 'knot' ? 0.28 : 0.13}
          step={0.004}
          displayValue={part.thickness.toFixed(3)}
          onChange={(v) => updatePart(part.id, { thickness: v })}
        />
      )}

      {part.kind === 'ring' && (
        <OpticSlider
          compact
          label="Arc Sweep"
          value={part.arcSweep}
          min={0.18}
          max={1.0}
          step={0.02}
          displayValue={part.arcSweep >= 0.99 ? '360°' : `${Math.round(part.arcSweep * 360)}°`}
          onChange={(v) => updatePart(part.id, { arcSweep: v })}
        />
      )}

      {part.kind === 'beads' && (
        <OpticSlider
          compact
          label="Node Count"
          value={part.count}
          min={3}
          max={16}
          step={1}
          displayValue={`${Math.round(part.count)}`}
          onChange={(v) => updatePart(part.id, { count: Math.round(v) })}
        />
      )}

      {part.kind === 'knot' && (
        <div className="grid grid-cols-2 gap-1.5">
          <OpticSlider
            compact
            label="Loops (P)"
            value={part.count}
            min={2}
            max={5}
            step={1}
            displayValue={`${Math.round(part.count)}`}
            onChange={(v) => updatePart(part.id, { count: Math.round(v) })}
          />
          <OpticSlider
            compact
            label="Twists (Q)"
            value={part.qLoops}
            min={2}
            max={7}
            step={1}
            displayValue={`${Math.round(part.qLoops)}`}
            onChange={(v) => updatePart(part.id, { qLoops: Math.round(v) })}
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-1.5">
        <OpticSlider
          compact
          label="Tilt X"
          value={part.tiltX}
          min={-90}
          max={90}
          step={1}
          displayValue={`${Math.round(part.tiltX)}°`}
          onChange={(v) => updatePart(part.id, { tiltX: v })}
        />
        <OpticSlider
          compact
          label="Tilt Y"
          value={part.tiltY}
          min={-90}
          max={90}
          step={1}
          displayValue={`${Math.round(part.tiltY)}°`}
          onChange={(v) => updatePart(part.id, { tiltY: v })}
        />
      </div>

      <OpticSlider
        compact
        label="Independent Spin"
        value={part.spinSpeed}
        min={-2.0}
        max={2.0}
        step={0.05}
        displayValue={`${part.spinSpeed >= 0 ? '+' : ''}${part.spinSpeed.toFixed(2)}×`}
        onChange={(v) => updatePart(part.id, { spinSpeed: v })}
      />
    </div>
  );

  return (
    <div className="relative w-screen h-dvh overflow-hidden select-none">
      {/* Top Bar: Back + 3-Option Interactive Switcher + Theme */}
      <header className="pointer-events-none fixed top-3.5 left-3.5 right-3.5 z-30 flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onExitLab}
            className="hud-glass tactile h-9 px-3 rounded-full flex items-center gap-1.5 text-xs font-medium cursor-pointer"
            style={{ color: 'var(--st-ink)' }}
          >
            <ArrowLeft size={13} />
            <span>Studio</span>
          </button>
          <div
            className="hud-glass h-9 px-3 rounded-full hidden sm:flex items-center gap-1.5 text-xs font-semibold"
            style={{ color: 'var(--st-muted)' }}
          >
            <Sparkles size={12} />
            <span>3D Ring Editing UX Lab</span>
          </div>
        </div>

        {/* Center 3-Option UX Comparison Switcher */}
        <nav
          aria-label="Compare 3D editing options"
          className="pointer-events-auto hud-glass rounded-full p-1 flex items-center gap-0.5"
        >
          {OPTION_META.map((opt) => {
            const on = option === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-ux-opt={opt.id}
                onClick={() => setOption(opt.id)}
                className="tactile h-7 px-3 rounded-full text-xs font-medium cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                style={{
                  backgroundColor: on ? 'var(--st-accent)' : 'transparent',
                  color: on ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                }}
              >
                {opt.id === 'sliders' && <SlidersHorizontal size={11} />}
                {opt.id === 'parts' && <Layers size={11} />}
                {opt.id === 'canvas-pick' && <MousePointerClick size={11} />}
                <span>{opt.badge}: {opt.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDark(!dark)}
            className="hud-glass tactile w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--st-ink)' }}
            title="Toggle Dark / Paper Light"
          >
            {dark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </header>

      {/* OPTION 3 FLOATING CONTEXTUAL CANVAS ACTION PILL */}
      {option === 'canvas-pick' && (
        <div className="pointer-events-none fixed top-16 left-0 right-0 lg:left-[312px] z-20 flex justify-center px-3">
          {selectedPart ? (
            <div
              id="canvas-pick-bar"
              className="pointer-events-auto hud-glass rounded-full px-2.5 py-1.5 flex items-center gap-1.5 text-xs"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: selectedPart.group === 'A' ? palette.c1 : palette.c2 }}
              />
              <span className="font-semibold pr-1" style={{ color: 'var(--st-ink)' }}>
                {selectedPart.name}
              </span>
              <span className="w-px h-3.5" style={{ background: 'var(--st-rim)' }} />

              <button
                type="button"
                onClick={() =>
                  updatePart(selectedPart.id, { group: selectedPart.group === 'A' ? 'B' : 'A' })
                }
                className="tactile tactile-subtle h-6 px-2 rounded-full text-[11px] font-medium cursor-pointer"
                style={{ color: 'var(--st-ink)' }}
              >
                Layer {selectedPart.group}
              </button>

              {selectedPart.kind === 'ring' && (
                <button
                  type="button"
                  onClick={() =>
                    updatePart(selectedPart.id, {
                      arcSweep: selectedPart.arcSweep >= 0.99 ? 0.72 : 1.0
                    })
                  }
                  className="tactile tactile-subtle h-6 px-2 rounded-full text-[11px] font-medium cursor-pointer"
                  style={{ color: 'var(--st-ink)' }}
                >
                  {selectedPart.arcSweep >= 0.99 ? 'Make Arc' : 'Full 360°'}
                </button>
              )}

              <button
                type="button"
                onClick={() => duplicatePart(selectedPart.id)}
                className="tactile tactile-subtle h-6 px-2 rounded-full text-[11px] font-medium cursor-pointer flex items-center gap-1"
                style={{ color: 'var(--st-ink)' }}
                title="Duplicate part"
              >
                <Copy size={11} />
                <span>Duplicate</span>
              </button>

              <button
                type="button"
                onClick={() => updatePart(selectedPart.id, { visible: !selectedPart.visible })}
                className="tactile tactile-subtle w-6 h-6 rounded-full flex items-center justify-center cursor-pointer"
                style={{ color: 'var(--st-muted)' }}
                title={selectedPart.visible ? 'Hide part' : 'Show part'}
              >
                {selectedPart.visible ? <Eye size={12} /> : <EyeOff size={12} />}
              </button>

              {parts.length > 1 && (
                <button
                  type="button"
                  onClick={() => deletePart(selectedPart.id)}
                  className="tactile tactile-subtle w-6 h-6 rounded-full flex items-center justify-center cursor-pointer"
                  style={{ color: '#fb7185' }}
                  title="Delete part"
                >
                  <Trash2 size={12} />
                </button>
              )}

              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="tactile tactile-subtle w-6 h-6 rounded-full flex items-center justify-center cursor-pointer"
                style={{ color: 'var(--st-muted)' }}
                title="Deselect"
              >
                <X size={12} />
              </button>
            </div>
          ) : (
            <div
              className="hud-glass rounded-full px-3 py-1 text-[11px] flex items-center gap-1.5"
              style={{ color: 'var(--st-muted)' }}
            >
              <MousePointerClick size={12} />
              <span>
                {hoveredPart
                  ? `Click to select "${hoveredPart.name}"`
                  : 'Click the outer ring or knot directly on the 3D canvas to select it'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* 3D WebGL2 Canvas */}
      <main className="stage-bg fixed inset-0 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          id="ux-lab-canvas"
          className={`block w-full h-full touch-none ${
            panMode
              ? 'cursor-move'
              : option === 'canvas-pick' && hoveredPart
                ? 'cursor-pointer'
                : 'cursor-grab active:cursor-grabbing'
          }`}
        />
      </main>

      {/* Left Guided Step Panel — adapts cleanly to Option 1, Option 2, or Option 3! */}
      <aside className="fixed top-16 left-3.5 z-20 w-[304px] max-h-[calc(100dvh-146px)] hud-glass rounded-2xl p-3.5 flex flex-col gap-3 overflow-hidden">
        <div className="overflow-y-auto hud-scroll space-y-3 pr-0.5 flex-1">
          {/* Active UX Mode Banner */}
          <div
            className="rounded-xl p-2.5 space-y-1"
            style={{ background: 'var(--st-subtle)', border: '1px solid var(--st-rim)' }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--st-ink)' }}>
                {activeOptionMeta.badge} · {activeOptionMeta.label}
              </span>
              <span className="text-[10px] font-mono" style={{ color: 'var(--st-muted)' }}>
                {parts.filter((p) => p.visible).length} parts
              </span>
            </div>
            <p className="text-[11px] leading-snug" style={{ color: 'var(--st-muted)' }}>
              {activeOptionMeta.tagline}
            </p>
          </div>

          {/* Preset Starter Strip */}
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['torusknot', 'Knot'],
                ['gyro', 'Gyro'],
                ['orb', 'Orb']
              ] as Array<[LabPreset, string]>
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => handleLoadPreset(id)}
                className="tactile h-7 rounded-lg text-xs font-medium cursor-pointer"
                style={{
                  background: preset === id ? 'var(--st-accent)' : 'var(--st-subtle)',
                  color: preset === id ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                }}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* ================================================================
              OPTION 1: QUICK FORM SLIDERS (ZERO LAYERS / ZERO HIERARCHY)
              ================================================================ */}
          {option === 'sliders' && (
            <div className="space-y-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold" style={{ color: 'var(--st-ink)' }}>
                    Outer Rings
                  </span>
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg" style={{ background: 'var(--st-subtle)' }}>
                    {[0, 1, 2, 3].map((n) => (
                      <button
                        key={n}
                        type="button"
                        data-ring-count={n}
                        onClick={() => setRingCountOption1(n)}
                        className="tactile w-6 h-6 rounded-md text-[11px] font-mono font-semibold cursor-pointer"
                        style={{
                          background: ringParts.length === n ? 'var(--st-accent)' : 'transparent',
                          color: ringParts.length === n ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                        }}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                {primaryRing ? (
                  <div className="space-y-1.5">
                    <OpticSlider
                      compact
                      label="Ring Radius"
                      value={primaryRing.radius}
                      min={0.68}
                      max={1.58}
                      step={0.02}
                      displayValue={primaryRing.radius.toFixed(2)}
                      onChange={(v) => updateAllRingsOption1({ radius: v })}
                    />
                    <OpticSlider
                      compact
                      label="Ring Thickness"
                      value={primaryRing.thickness}
                      min={0.014}
                      max={0.12}
                      step={0.004}
                      displayValue={primaryRing.thickness.toFixed(3)}
                      onChange={(v) => updateAllRingsOption1({ thickness: v })}
                    />
                    <OpticSlider
                      compact
                      label="Arc Sweep"
                      value={primaryRing.arcSweep}
                      min={0.18}
                      max={1.0}
                      step={0.02}
                      displayValue={primaryRing.arcSweep >= 0.99 ? '360°' : `${Math.round(primaryRing.arcSweep * 360)}°`}
                      onChange={(v) => updateAllRingsOption1({ arcSweep: v })}
                    />
                    <OpticSlider
                      compact
                      label="Ring Tilt"
                      value={primaryRing.tiltX}
                      min={-90}
                      max={90}
                      step={1}
                      displayValue={`${Math.round(primaryRing.tiltX)}°`}
                      onChange={(v) => updateAllRingsOption1({ tiltX: v })}
                    />
                    <OpticSlider
                      compact
                      label="Counter-Spin"
                      value={primaryRing.spinSpeed}
                      min={-2.0}
                      max={2.0}
                      step={0.05}
                      displayValue={`${primaryRing.spinSpeed.toFixed(2)}×`}
                      onChange={(v) => updateAllRingsOption1({ spinSpeed: v })}
                    />
                  </div>
                ) : (
                  <p className="text-[11px] py-1" style={{ color: 'var(--st-muted)' }}>
                    Outer ring hidden — pick 1, 2, or 3 above to add rings back.
                  </p>
                )}
              </div>

              {primaryCore && (
                <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--st-rim)' }}>
                  <span className="text-xs font-semibold block" style={{ color: 'var(--st-ink)' }}>
                    Core Form ({primaryCore.name})
                  </span>
                  <OpticSlider
                    compact
                    label="Core Size"
                    value={primaryCore.radius}
                    min={0.22}
                    max={1.15}
                    step={0.02}
                    displayValue={primaryCore.radius.toFixed(2)}
                    onChange={(v) => updatePart(primaryCore.id, { radius: v })}
                  />
                  {primaryCore.kind === 'knot' && (
                    <>
                      <OpticSlider
                        compact
                        label="Knot Tube"
                        value={primaryCore.thickness}
                        min={0.06}
                        max={0.28}
                        step={0.005}
                        displayValue={primaryCore.thickness.toFixed(3)}
                        onChange={(v) => updatePart(primaryCore.id, { thickness: v })}
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <OpticSlider
                          compact
                          label="Loops (P)"
                          value={primaryCore.count}
                          min={2}
                          max={5}
                          step={1}
                          displayValue={`${Math.round(primaryCore.count)}`}
                          onChange={(v) => updatePart(primaryCore.id, { count: Math.round(v) })}
                        />
                        <OpticSlider
                          compact
                          label="Twists (Q)"
                          value={primaryCore.qLoops}
                          min={2}
                          max={7}
                          step={1}
                          displayValue={`${Math.round(primaryCore.qLoops)}`}
                          onChange={(v) => updatePart(primaryCore.id, { qLoops: Math.round(v) })}
                        />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ================================================================
              OPTION 2 & 3: COMPOSABLE PARTS STACK (+ STICKY ADD TRAY)
              ================================================================ */}
          {(option === 'parts' || option === 'canvas-pick') && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold" style={{ color: 'var(--st-ink)' }}>
                  Scene Parts ({parts.length})
                </span>
                <button
                  type="button"
                  id="btn-toggle-add-part"
                  onClick={() => setAddTrayOpen((o) => !o)}
                  className="tactile h-6 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer flex items-center gap-1"
                  style={{
                    background: addTrayOpen ? 'var(--st-accent)' : 'var(--st-subtle-hover)',
                    color: addTrayOpen ? 'var(--st-accent-ink)' : 'var(--st-ink)'
                  }}
                >
                  <Plus size={11} />
                  <span>{addTrayOpen ? 'Done' : 'Add Part'}</span>
                </button>
              </div>

              {/* Sticky Add Part Tray (stays open so you can stack multiple rings!) */}
              {addTrayOpen && (
                <div
                  className="grid grid-cols-2 gap-1.5 p-2 rounded-xl"
                  style={{ background: 'var(--st-subtle)', border: '1px solid var(--st-rim-bright)' }}
                >
                  {ADD_CATALOG.map((item) => {
                    const count = parts.filter((p) => p.kind === item.kind).length;
                    return (
                      <button
                        key={item.kind}
                        type="button"
                        data-add-kind={item.kind}
                        onClick={() => addPart(item.kind)}
                        className="tactile tactile-subtle text-left p-2 rounded-lg cursor-pointer"
                        style={{ border: '1px solid var(--st-rim)' }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-semibold" style={{ color: 'var(--st-ink)' }}>
                            + {item.label}
                          </span>
                          {count > 0 && (
                            <span
                              className="text-[10px] font-mono px-1 rounded"
                              style={{ background: 'var(--st-subtle-hover)', color: 'var(--st-muted)' }}
                            >
                              {count}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] mt-0.5 leading-tight" style={{ color: 'var(--st-muted)' }}>
                          {item.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Parts List */}
              <div className="space-y-1">
                {parts.map((part) => {
                  const isSel = selectedId === part.id;
                  const isHov = option === 'canvas-pick' && hoveredId === part.id;
                  return (
                    <div
                      key={part.id}
                      data-part-row={part.id}
                      onClick={() => setSelectedId(part.id)}
                      onMouseEnter={() => option === 'canvas-pick' && setHoveredId(part.id)}
                      onMouseLeave={() => option === 'canvas-pick' && setHoveredId(null)}
                      className="tactile px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-1.5 cursor-pointer"
                      style={{
                        background: isSel
                          ? 'var(--st-subtle-hover)'
                          : isHov
                            ? 'var(--st-subtle)'
                            : 'transparent',
                        border: isSel
                          ? '1px solid var(--st-rim-bright)'
                          : '1px solid var(--st-rim)',
                        opacity: part.visible ? 1 : 0.45
                      }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ background: part.group === 'A' ? palette.c1 : palette.c2 }}
                        />
                        {part.kind === 'ring' ? (
                          <Circle size={12} style={{ color: 'var(--st-muted)' }} className="shrink-0" />
                        ) : (
                          <Orbit size={12} style={{ color: 'var(--st-muted)' }} className="shrink-0" />
                        )}
                        <span className="text-xs font-medium truncate" style={{ color: 'var(--st-ink)' }}>
                          {part.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => updatePart(part.id, { visible: !part.visible })}
                          className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer tactile-subtle"
                          style={{ color: 'var(--st-muted)' }}
                          title={part.visible ? 'Hide' : 'Show'}
                        >
                          {part.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicatePart(part.id)}
                          className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer tactile-subtle"
                          style={{ color: 'var(--st-muted)' }}
                          title="Duplicate"
                        >
                          <Copy size={11} />
                        </button>
                        {parts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => deletePart(part.id)}
                            className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer tactile-subtle"
                            style={{ color: 'var(--st-muted)' }}
                            title="Delete"
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Selected Part Parameters */}
              {selectedPart ? (
                renderPartSliders(selectedPart)
              ) : (
                <div
                  className="text-[11px] text-center py-3 px-2 rounded-xl"
                  style={{ background: 'var(--st-subtle)', color: 'var(--st-muted)' }}
                >
                  {option === 'canvas-pick'
                    ? 'Click any part on the 3D canvas or list above to edit it.'
                    : 'Select a part above to edit its geometry.'}
                </div>
              )}
            </div>
          )}

          {/* Quick Palette Swatches */}
          <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--st-rim)' }}>
            <span className="text-[11px] font-medium block" style={{ color: 'var(--st-muted)' }}>
              Quick Palette
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {LAB_PALETTES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPalette(p)}
                  className="tactile h-6 px-1.5 rounded-lg flex items-center gap-0.5 cursor-pointer"
                  style={{
                    background: 'var(--st-subtle)',
                    border: palette.id === p.id ? '1.5px solid var(--st-ink)' : '1px solid var(--st-rim)'
                  }}
                  title={p.name}
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: p.c1 }} />
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: p.c2 }} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </aside>

      {/* Bottom Finish Switcher Pill */}
      <div className="pointer-events-none fixed bottom-3.5 left-3.5 right-3.5 z-20 flex justify-center">
        <div className="pointer-events-auto hud-glass rounded-full p-1 flex items-center gap-0.5 max-w-full overflow-x-auto hud-scroll">
          {CURATED_FINISHES.slice(0, 6).map((f) => {
            const on = finish.id === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFinish(f)}
                className="tactile h-7 px-3 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: on ? 'var(--st-accent)' : 'transparent',
                  color: on ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                }}
              >
                {f.name}
              </button>
            );
          })}
          <div className="w-px h-4 mx-1 shrink-0" style={{ background: 'var(--st-rim)' }} />
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="tactile w-7 h-7 rounded-full flex items-center justify-center cursor-pointer tactile-subtle shrink-0"
            style={{ color: 'var(--st-ink)' }}
            title="Play / Pause"
          >
            {paused ? <Play size={12} fill="currentColor" /> : <Pause size={12} fill="currentColor" />}
          </button>
        </div>
      </div>

      {/* Shared Zoom & Pan Controls */}
      <ViewportControls
        mode="signals"
        panMode={panMode}
        onTogglePanMode={() => setPanMode((p) => !p)}
        zoomPct={zoomPct}
        onZoomIn={() => rendererRef.current?.zoomBy(0.8)}
        onZoomOut={() => rendererRef.current?.zoomBy(1.25)}
        onResetView={() => rendererRef.current?.resetCamera()}
      />
    </div>
  );
};
