import React from 'react';
import { Sun, Moon, Droplet, RotateCcw, PanelLeft, SlidersHorizontal } from 'lucide-react';
import { useDetent } from '../core/store';
import type { CanvasBackdrop, KitStep, SignalsStep } from '../core/types';

interface TopBarProps {
  onResetCamera?: () => void;
}

const SIGNALS_STEPS: Array<{ id: SignalsStep; label: string }> = [
  { id: 'shape',  label: '1 · Shape' },
  { id: 'finish', label: '2 · Finish' },
  { id: 'motion', label: '3 · Motion' },
  { id: 'export', label: '4 · Export' }
];

const KIT_STEPS: Array<{ id: KitStep; label: string }> = [
  { id: 'element', label: '1 · Element' },
  { id: 'finish',  label: '2 · Finish' },
  { id: 'feel',    label: '3 · Feel' },
  { id: 'export',  label: '4 · Export' }
];

const BACKDROPS: Array<{ id: CanvasBackdrop; label: string; icon: React.ReactNode }> = [
  { id: 'dark',   label: 'Darkroom Backdrop',        icon: <Moon size={13} strokeWidth={1.8} /> },
  { id: 'light',  label: 'Paper Light Backdrop',     icon: <Sun size={13} strokeWidth={1.8} /> },
  { id: 'tinted', label: 'Palette-Tinted Backdrop',  icon: <Droplet size={13} strokeWidth={1.8} /> }
];

export const TopBar: React.FC<TopBarProps> = ({ onResetCamera }) => {
  const {
    backdrop,
    setBackdrop,
    studio,
    panelOpen,
    setPanelOpen,
    signalsStep,
    setSignalsStep,
    kitStep,
    setKitStep
  } = useDetent();

  const steps = studio === 'signals' ? SIGNALS_STEPS : KIT_STEPS;
  const activeStep = studio === 'signals' ? signalsStep : kitStep;

  return (
    <header className="pointer-events-none fixed hud-top-bar z-30 flex items-center justify-between gap-2">
      {/* Left: Focused DETENT Brand + Inspector / Bottom-Sheet Toggle */}
      <div className="pointer-events-auto flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setPanelOpen(!panelOpen)}
          className="hud-glass tactile h-9 px-3 rounded-full flex items-center gap-2 text-xs font-medium cursor-pointer"
          style={{
            color: 'var(--st-ink)',
            borderColor: panelOpen ? 'var(--st-rim-bright)' : 'var(--st-rim)'
          }}
          title="Hide / Show Inspector Panel"
          aria-label="Toggle inspector panel"
          aria-expanded={panelOpen}
        >
          <span className="hidden md:inline-flex">
            <PanelLeft size={14} strokeWidth={1.8} />
          </span>
          <span className="inline-flex md:hidden">
            <SlidersHorizontal size={14} strokeWidth={1.8} />
          </span>
          <span className="font-semibold tracking-tight">DETENT</span>
          <span
            className="text-[10px] font-medium px-1.5 py-0.5 rounded-full hidden sm:inline"
            style={{ background: 'var(--st-subtle)', color: 'var(--st-muted)' }}
          >
            Signals
          </span>
        </button>
      </div>

      {/* Center: Calm 4-Step Guided Flow (Desktop; mobile uses the bottom-sheet step tabs) */}
      <nav
        aria-label="Creation steps"
        className="pointer-events-auto hud-glass rounded-full p-1 hidden md:flex items-center gap-0.5"
      >
        {steps.map((s) => {
          const on = activeStep === s.id;
          return (
            <button
              key={s.id}
              type="button"
              data-step={s.id}
              onClick={() => {
                if (studio === 'signals') setSignalsStep(s.id as SignalsStep);
                else setKitStep(s.id as KitStep);
                setPanelOpen(true);
              }}
              className="tactile h-7 px-3 rounded-full text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: on ? 'var(--st-accent)' : 'transparent',
                color: on ? 'var(--st-accent-ink)' : 'var(--st-muted)'
              }}
            >
              {s.label}
            </button>
          );
        })}
      </nav>

      {/* Right: Darkroom / Paper Light / Palette Tint + Reset */}
      <div className="pointer-events-auto flex items-center gap-1.5">
        <div
          className="hud-glass rounded-full p-0.5 flex items-center gap-0.5"
          role="group"
          aria-label="Canvas backdrop"
        >
          {BACKDROPS.map((b) => {
            const on = backdrop === b.id;
            return (
              <button
                key={b.id}
                type="button"
                data-backdrop={b.id}
                onClick={() => setBackdrop(b.id)}
                className="tactile w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: on ? 'var(--st-accent)' : 'transparent',
                  color: on ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                }}
                title={b.label}
                aria-label={b.label}
                aria-pressed={on}
              >
                {b.icon}
              </button>
            );
          })}
        </div>

        {onResetCamera ? (
          <button
            type="button"
            id="btn-reset-cam"
            onClick={onResetCamera}
            className="hud-glass tactile h-9 w-9 sm:w-auto sm:px-3 rounded-full flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer"
            style={{ color: 'var(--st-muted)' }}
            title="Reset Pan, Zoom & Camera (0)"
            aria-label="Reset camera"
          >
            <RotateCcw size={13} strokeWidth={1.8} />
            <span className="hidden sm:inline">Reset</span>
          </button>
        ) : null}
      </div>
    </header>
  );
};
