import React from 'react';
import { Pause, Play } from 'lucide-react';
import { useDetent } from '../core/store';
import { CURATED_FINISHES, computeRuntimeBudget } from '../core/finishes';

export const BottomDock: React.FC = () => {
  const { finish, setFinish, customFinishes, palette, studio, paused, setPaused } = useDetent();
  const budget = computeRuntimeBudget(finish, palette);

  // Show up to 2 saved custom finishes + top 6 curated finishes in the instant bottom switcher
  const dockFinishes = [...customFinishes.slice(0, 2), ...CURATED_FINISHES.slice(0, 6)];

  return (
    <div className="pointer-events-none fixed bottom-3.5 left-3.5 right-3.5 z-20 flex flex-col items-center gap-1.5">
      {/* Honest Live Runtime Budget Pill */}
      <div
        className="pointer-events-auto hud-glass rounded-full px-3 py-1 flex items-center gap-2 text-[11px] font-mono tabular-nums"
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

      {/* Quick Finish Switcher Pill */}
      <div className="pointer-events-auto hud-glass rounded-full p-1 flex items-center gap-0.5 max-w-full overflow-x-auto hud-scroll">
        {dockFinishes.map((f) => {
          const on = finish.id === f.id;
          return (
            <button
              key={f.id}
              type="button"
              data-dock-finish={f.id}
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

        {studio === 'signals' && (
          <>
            <div className="w-px h-4 mx-1 shrink-0" style={{ background: 'var(--st-rim)' }} />
            <button
              type="button"
              id="btn-play-pause"
              onClick={() => setPaused(!paused)}
              className="tactile w-7 h-7 rounded-full flex items-center justify-center cursor-pointer tactile-subtle shrink-0"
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
