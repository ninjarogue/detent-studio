import React from 'react';
import { Pause, Play, SlidersHorizontal } from 'lucide-react';
import { useDetent } from '../core/store';
import { CURATED_FINISHES, computeRuntimeBudget } from '../core/finishes';

const STEP_SHORT_LABELS: Record<string, string> = {
  shape: 'Shape',
  finish: 'Finish',
  motion: 'Motion',
  export: 'Export',
  element: 'Element',
  feel: 'Feel'
};

export const BottomDock: React.FC = () => {
  const {
    finish,
    setFinish,
    customFinishes,
    palette,
    studio,
    paused,
    setPaused,
    panelOpen,
    setPanelOpen,
    signalsStep,
    kitStep
  } = useDetent();
  const budget = computeRuntimeBudget(finish, palette);

  // Show up to 2 saved custom finishes + all 12 curated matrix finishes in the instant bottom switcher
  const dockFinishes = [...customFinishes.slice(0, 2), ...CURATED_FINISHES];
  const activeStepLabel = STEP_SHORT_LABELS[studio === 'signals' ? signalsStep : kitStep] || 'Edit';

  return (
    <div
      className={`pointer-events-none fixed hud-bottom-dock z-20 flex flex-col items-center gap-2 transition-opacity duration-200 ${
        panelOpen ? 'max-md:opacity-0 max-md:pointer-events-none' : ''
      }`}
    >
      {/* Mobile Quick-Action Row (Customize Sheet Trigger + Play/Pause) & Desktop Budget Pill */}
      <div className="pointer-events-auto flex items-center gap-1.5">
        <button
          type="button"
          id="btn-mobile-customize"
          onClick={() => setPanelOpen(true)}
          className="md:hidden hud-glass tactile h-9 px-3.5 rounded-full flex items-center gap-2 text-xs font-semibold cursor-pointer"
          style={{
            backgroundColor: 'var(--st-accent)',
            color: 'var(--st-accent-ink)',
            borderColor: 'transparent'
          }}
        >
          <SlidersHorizontal size={13} strokeWidth={2} />
          <span>Edit · {activeStepLabel}</span>
        </button>

        {studio === 'signals' && (
          <button
            type="button"
            onClick={() => setPaused(!paused)}
            className="md:hidden hud-glass tactile w-9 h-9 rounded-full flex items-center justify-center cursor-pointer shrink-0"
            style={{ color: 'var(--st-ink)' }}
            aria-label={paused ? 'Play animation' : 'Pause animation'}
          >
            {paused ? <Play size={13} fill="currentColor" /> : <Pause size={13} fill="currentColor" />}
          </button>
        )}

        {/* Honest Live Runtime Budget Pill */}
        <div
          className="hidden sm:flex hud-glass rounded-full px-3 py-1 items-center gap-2 text-[11px] font-mono tabular-nums"
          style={{ color: 'var(--st-muted)' }}
        >
          <span style={{ color: 'var(--st-ink)' }}>{budget.kbGz} KB gz</span>
          <span>·</span>
          <span>{budget.webglContextsDom} WebGL DOM</span>
          <span>·</span>
          <span
            style={{
              color:
                budget.contrastGrade === 'AAA'
                  ? '#10b981'
                  : budget.contrastGrade === 'AA'
                    ? '#38bdf8'
                    : '#f59e0b'
            }}
          >
            {budget.contrastGrade} {budget.contrastRatio}:1
          </span>
        </div>
      </div>

      {/* Quick Finish Switcher Pill (Horizontal touch-scroll rail showing all 12 matrix finishes) */}
      <div className="pointer-events-auto hud-glass rounded-full p-1 flex items-center gap-0.5 max-w-full md:max-w-[min(760px,calc(100vw-460px))] overflow-x-auto hud-scroll hud-rail">
        {dockFinishes.map((f) => {
          const on = finish.id === f.id;
          return (
            <button
              key={f.id}
              type="button"
              data-dock-finish={f.id}
              onClick={() => setFinish(f)}
              className="tactile h-8 md:h-7 px-3 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
              style={{
                backgroundColor: on ? 'var(--st-accent)' : 'transparent',
                color: on ? 'var(--st-accent-ink)' : 'var(--st-muted)'
              }}
            >
              {f.name}
            </button>
          );
        })}

        {studio === 'signals' && (
          <>
            <div className="hidden md:block w-px h-4 mx-1 shrink-0" style={{ background: 'var(--st-rim)' }} />
            <button
              type="button"
              id="btn-play-pause"
              onClick={() => setPaused(!paused)}
              className="hidden md:flex tactile w-7 h-7 rounded-full items-center justify-center cursor-pointer tactile-subtle shrink-0"
              style={{ color: 'var(--st-ink)' }}
              title="Play / Pause (Space)"
            >
              {paused ? <Play size={12} fill="currentColor" /> : <Pause size={12} fill="currentColor" />}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
