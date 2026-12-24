import React, { useState } from 'react';
import { Check, Copy, Download, Sparkles, Layers } from 'lucide-react';
import { useDetent } from '../core/store';
import { computeRuntimeBudget } from '../core/finishes';
import { FinishPanel } from './FinishPanel';
import { OpticSlider } from './OpticSlider';
import {
  generateDesignMd,
  generateHtmlCssExport,
  generateReactTsxExport,
  generateShadcnRegistryJson,
  renderSpecimenCardPng
} from '../export/exporters';
import type { AgentState, KitElementId, KitStep } from '../core/types';

const KIT_ELEMENTS: Array<{ id: KitElementId; name: string; desc: string }> = [
  { id: 'kit',    name: 'Full UI Kit',     desc: 'Button + Switch + Card + 6-State AI Bar' },
  { id: 'button', name: 'Action Button',   desc: 'Stateful CTA wearing your custom Signal' },
  { id: 'toggle', name: 'Hardware Switch', desc: 'Tactile spring detent toggle' },
  { id: 'card',   name: 'Graphic Card',    desc: '3D cursor-tilt badge + live display' },
  { id: 'prompt', name: 'AI Signal Bar',   desc: '6-state semantic agent bar' }
];

const AGENT_STATES: Array<{ id: AgentState; label: string }> = [
  { id: 'idle',      label: 'Idle' },
  { id: 'listening', label: 'Listen' },
  { id: 'thinking',  label: 'Think' },
  { id: 'searching', label: 'Search' },
  { id: 'streaming', label: 'Stream' },
  { id: 'success',   label: 'Done' }
];

type KitExportTab = 'shadcn' | 'react' | 'html' | 'designmd';

const STEP_ORDER: KitStep[] = ['element', 'finish', 'feel', 'export'];
const STEP_LABELS: Record<KitStep, string> = {
  element: 'Element',
  finish: 'Finish',
  feel: 'Feel',
  export: 'Export'
};

export const KitStepPanel: React.FC = () => {
  const {
    dark,
    panelOpen,
    kitStep,
    setKitStep,
    kitElement,
    setKitElement,
    finish,
    palette,
    feel,
    setFeel,
    savedSignals,
    activeSignal,
    setActiveSignalId,
    btnLabel,
    setBtnLabel,
    cardTitle,
    setCardTitle,
    cardSub,
    setCardSub,
    kitAgentState,
    setKitAgentState,
    setStudio
  } = useDetent();

  const [expTab, setExpTab] = useState<KitExportTab>('shadcn');
  const [copied, setCopied] = useState(false);
  const [makingCard, setMakingCard] = useState(false);

  const budget = computeRuntimeBudget(finish, palette);
  const idx = STEP_ORDER.indexOf(kitStep);
  const prev = idx > 0 ? STEP_ORDER[idx - 1] : null;
  const next = idx < STEP_ORDER.length - 1 ? STEP_ORDER[idx + 1] : null;

  const currentExportCode = (() => {
    if (expTab === 'shadcn') {
      return generateShadcnRegistryJson({ finish, palette, feel, signal: activeSignal, btnLabel });
    }
    if (expTab === 'react') {
      return generateReactTsxExport({ finish, palette, feel, signal: activeSignal, btnLabel });
    }
    if (expTab === 'designmd') {
      return generateDesignMd({ finish, palette, feel, budget });
    }
    return generateHtmlCssExport({ finish, palette, feel, btnLabel });
  })();

  const handleDownloadSpecimen = async () => {
    setMakingCard(true);
    try {
      const dataUrl = await renderSpecimenCardPng({
        finish,
        palette,
        feel,
        budget,
        signal: activeSignal,
        signalSnapshotUrl: activeSignal.previewDataUrl,
        dark
      });
      const a = document.createElement('a');
      a.download = `detent-specimen-${finish.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
      a.href = dataUrl;
      a.click();
    } finally {
      setMakingCard(false);
    }
  };

  return (
    <aside
      className={`step-panel fixed top-16 left-3.5 z-20 w-[292px] max-h-[calc(100dvh-146px)] hud-glass rounded-2xl p-3.5 flex flex-col gap-3 overflow-hidden ${
        panelOpen ? '' : 'panel-hidden'
      }`}
    >
      <div className="overflow-y-auto hud-scroll space-y-3.5 pr-0.5 flex-1">
        {/* STEP 1: ELEMENT + EMBEDDED SIGNAL SELECTOR */}
        {kitStep === 'element' && (
          <div className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold tracking-tight">UI Kit Elements</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--st-muted)' }}>
                0 WebGL DOM components wearing your Finish &amp; Signal.
              </p>
            </div>

            <div className="space-y-1.5">
              {KIT_ELEMENTS.map((el) => {
                const on = kitElement === el.id;
                return (
                  <button
                    key={el.id}
                    type="button"
                    data-kit-el={el.id}
                    onClick={() => setKitElement(el.id)}
                    className="tactile tactile-subtle w-full text-left px-3 py-2 rounded-xl cursor-pointer block"
                    style={{
                      background: on ? 'var(--st-subtle-hover)' : 'transparent',
                      border: on ? '1px solid var(--st-rim-bright)' : '1px solid var(--st-rim)'
                    }}
                  >
                    <div className="text-xs font-medium" style={{ color: 'var(--st-ink)' }}>
                      {el.name}
                    </div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'var(--st-muted)' }}>
                      {el.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Embedded Signal from Studio 1! */}
            <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--st-rim)' }}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium" style={{ color: 'var(--st-muted)' }}>
                  Embedded Signal
                </span>
                <button
                  type="button"
                  onClick={() => setStudio('signals')}
                  className="text-[11px] font-medium cursor-pointer flex items-center gap-1"
                  style={{ color: 'var(--st-ink)' }}
                >
                  <Layers size={11} />
                  Sculpt new →
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {savedSignals.map((sig) => (
                  <button
                    key={sig.id}
                    type="button"
                    onClick={() => setActiveSignalId(sig.id)}
                    className="tactile px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer truncate max-w-[130px]"
                    style={{
                      background: activeSignal.id === sig.id ? 'var(--st-accent)' : 'var(--st-subtle)',
                      color: activeSignal.id === sig.id ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                    }}
                  >
                    {sig.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Editable Copy */}
            <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--st-rim)' }}>
              <div className="space-y-1">
                <label className="text-[11px] font-medium block" style={{ color: 'var(--st-muted)' }}>
                  Button Copy
                </label>
                <input
                  type="text"
                  value={btnLabel}
                  onChange={(e) => setBtnLabel(e.target.value)}
                  maxLength={24}
                  className="w-full h-8 px-2.5 rounded-lg text-xs outline-none"
                  style={{
                    background: 'var(--st-subtle)',
                    border: '1px solid var(--st-rim)',
                    color: 'var(--st-ink)'
                  }}
                />
              </div>
              {(kitElement === 'card' || kitElement === 'kit') && (
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={cardTitle}
                    onChange={(e) => setCardTitle(e.target.value)}
                    maxLength={18}
                    aria-label="Card title"
                    className="h-8 px-2 rounded-lg text-xs outline-none"
                    style={{
                      background: 'var(--st-subtle)',
                      border: '1px solid var(--st-rim)',
                      color: 'var(--st-ink)'
                    }}
                  />
                  <input
                    type="text"
                    value={cardSub}
                    onChange={(e) => setCardSub(e.target.value)}
                    maxLength={24}
                    aria-label="Card subtitle"
                    className="h-8 px-2 rounded-lg text-xs outline-none"
                    style={{
                      background: 'var(--st-subtle)',
                      border: '1px solid var(--st-rim)',
                      color: 'var(--st-ink)'
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: SHARED EXTENSIBLE FINISH PANEL */}
        {kitStep === 'finish' && <FinishPanel />}

        {/* STEP 3: TACTILE FEEL + 6-STATE AGENT PREVIEW */}
        {kitStep === 'feel' && (
          <div className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold tracking-tight">Tactile Feel</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--st-muted)' }}>
                Tune corner radius, press depth, stroke &amp; spring curve.
              </p>
            </div>

            <div className="space-y-1.5">
              <OpticSlider
                label="Corner Radius"
                value={feel.radius}
                min={0}
                max={28}
                step={1}
                displayValue={`${feel.radius}px`}
                onChange={(v) => setFeel((f) => ({ ...f, radius: Math.round(v) }))}
              />
              <OpticSlider
                label="Press Depth"
                value={feel.depth}
                min={0}
                max={10}
                step={1}
                displayValue={`${feel.depth}px`}
                onChange={(v) => setFeel((f) => ({ ...f, depth: Math.round(v) }))}
              />
              <OpticSlider
                label="Ink Stroke"
                value={feel.border}
                min={1}
                max={4}
                step={0.5}
                displayValue={`${feel.border}px`}
                onChange={(v) => setFeel((f) => ({ ...f, border: v }))}
              />
              <OpticSlider
                label="LED Dot Pitch"
                value={feel.ledPitch}
                min={4}
                max={10}
                step={1}
                displayValue={`${feel.ledPitch}px`}
                onChange={(v) => setFeel((f) => ({ ...f, ledPitch: Math.round(v) }))}
              />
              <OpticSlider
                label="Spring Speed"
                value={feel.springMs}
                min={100}
                max={420}
                step={10}
                displayValue={`${feel.springMs}ms`}
                onChange={(v) => setFeel((f) => ({ ...f, springMs: Math.round(v) }))}
              />
            </div>

            <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--st-rim)' }}>
              <span className="text-xs font-medium block" style={{ color: 'var(--st-muted)' }}>
                6-State Agent Preview
              </span>
              <div className="grid grid-cols-3 gap-1">
                {AGENT_STATES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    data-kit-agent={st.id}
                    onClick={() => setKitAgentState(st.id)}
                    className="tactile py-1.5 rounded-lg text-[11px] font-medium cursor-pointer"
                    style={{
                      background: kitAgentState === st.id ? 'var(--st-accent)' : 'var(--st-subtle)',
                      color: kitAgentState === st.id ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                    }}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: 2026 SOURCE-FIRST EXPORT + SPECIMEN CARD */}
        {kitStep === 'export' && (
          <div className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold tracking-tight">Ship UI Kit</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--st-muted)' }}>
                Source-first code &amp; viral Specimen Card — made on your device.
              </p>
            </div>

            {/* Viral 1-Click Specimen Card Download */}
            <button
              type="button"
              id="btn-kit-specimen"
              disabled={makingCard}
              onClick={handleDownloadSpecimen}
              className="tactile w-full py-2.5 px-3 rounded-xl text-xs font-semibold cursor-pointer flex items-center justify-between"
              style={{ background: 'var(--st-accent)', color: 'var(--st-accent-ink)' }}
            >
              <span className="flex items-center gap-1.5">
                <Sparkles size={13} />
                {makingCard ? 'Rendering 1200×630…' : 'Download Specimen Card'}
              </span>
              <span className="font-mono opacity-75">PNG</span>
            </button>

            {/* Export Tabs: shadcn Registry | React TSX | HTML/CSS | DESIGN.md */}
            <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-xl" style={{ background: 'var(--st-subtle)' }}>
              {(
                [
                  ['shadcn', 'shadcn'],
                  ['react', 'React'],
                  ['html', 'CSS'],
                  ['designmd', 'DESIGN']
                ] as Array<[KitExportTab, string]>
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  data-kexp={id}
                  onClick={() => setExpTab(id)}
                  className="tactile h-7 rounded-lg text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: expTab === id ? 'var(--st-accent)' : 'transparent',
                    color: expTab === id ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <pre
              className="w-full max-h-48 overflow-auto hud-scroll rounded-xl p-2.5 text-[10.5px] font-mono leading-relaxed select-text"
              style={{
                background: 'var(--st-subtle)',
                border: '1px solid var(--st-rim)',
                color: 'var(--st-ink)'
              }}
            >
              {currentExportCode}
            </pre>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                id="btn-copy-kit-code"
                onClick={() => {
                  navigator.clipboard?.writeText(currentExportCode);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1400);
                }}
                className="tactile h-8 rounded-xl text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5"
                style={{ background: 'var(--st-subtle-hover)', color: 'var(--st-ink)', border: '1px solid var(--st-rim-bright)' }}
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
                {copied ? 'Copied!' : 'Copy Code'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const ext = expTab === 'shadcn' ? 'json' : expTab === 'designmd' ? 'md' : expTab === 'react' ? 'tsx' : 'html';
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(new Blob([currentExportCode], { type: 'text/plain' }));
                  a.download = expTab === 'designmd' ? 'DESIGN.md' : `detent-kit.${ext}`;
                  a.click();
                }}
                className="tactile tactile-subtle h-8 rounded-xl text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5"
                style={{ border: '1px solid var(--st-rim)', color: 'var(--st-ink)' }}
              >
                <Download size={12} />
                Download
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Footer Step Nav */}
      <div className="pt-2 border-t flex items-center justify-between gap-2 shrink-0" style={{ borderColor: 'var(--st-rim)' }}>
        {prev ? (
          <button
            type="button"
            onClick={() => setKitStep(prev)}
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
            onClick={() => setKitStep(next)}
            className="tactile px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
            style={{ background: 'var(--st-accent)', color: 'var(--st-accent-ink)' }}
          >
            Next: {STEP_LABELS[next]} →
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setKitStep('element')}
            className="tactile px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer tactile-subtle"
            style={{ color: 'var(--st-ink)' }}
          >
            Edit Element
          </button>
        )}
      </div>
    </aside>
  );
};
