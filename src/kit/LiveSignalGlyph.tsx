import React from 'react';
import type { AgentState, FinishSpec, PaletteSpec, SavedSignal } from '../core/types';

export interface LiveSignalGlyphProps {
  signal: SavedSignal;
  finish: FinishSpec;
  palette: PaletteSpec;
  agentState: AgentState;
  size?: number;
}

const FALLBACK_PATHS_A = ['M12 3.5 L20.5 12 L12 20.5 L3.5 12 Z'];
const FALLBACK_PATHS_B = ['M12 8.2 L15.8 12 L12 15.8 L8.2 12 Z'];

// Clockwise 8-dot perimeter order around center (row=1, col=1)
const ORBIT_DELAY: Record<string, number> = {
  '0,0': 0,
  '0,1': 0.12,
  '0,2': 0.24,
  '1,2': 0.36,
  '2,2': 0.48,
  '2,1': 0.60,
  '2,0': 0.72,
  '1,0': 0.84
};

// Checkmark pixel map for 3x3 LED success lock-in
const CHECK_PIXELS = new Set(['1,0', '2,1', '1,2', '0,2']);
// Diamond poised idle map
const IDLE_PIXELS = new Set(['0,1', '1,0', '1,1', '1,2', '2,1']);

export const LiveSignalGlyph: React.FC<LiveSignalGlyphProps> = ({
  signal,
  finish,
  palette,
  agentState,
  size = 20
}) => {
  const isLed = finish.screen === 'led';
  const pathsA = signal.glyphPathsA.length > 0 ? signal.glyphPathsA : FALLBACK_PATHS_A;
  const pathsB = signal.glyphPathsB.length > 0 ? signal.glyphPathsB : FALLBACK_PATHS_B;

  if (isLed) {
    const coords = [5, 12, 19];
    return (
      <span
        className="dt-glyph-wrap"
        data-mode="led"
        data-agent-state={agentState}
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        {agentState === 'listening' && <span className="dt-glyph-sonar" />}
        <svg
          className="dt-glyph-svg"
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
        >
          {coords.map((cy, r) =>
            coords.map((cx, c) => {
              const key = `${r},${c}`;
              const isCenter = r === 1 && c === 1;
              let cls = 'dt-led-dot';
              let fill = `var(--dt-glyph-a, ${palette.c1})`;
              let opacity = 0.22;
              let radius = 2.15;
              let animationDelay = '0s';

              if (agentState === 'idle') {
                const lit = IDLE_PIXELS.has(key);
                opacity = lit ? (isCenter ? 1 : 0.88) : 0.16;
                fill = isCenter ? `var(--dt-glyph-b, ${palette.c2})` : `var(--dt-glyph-a, ${palette.c1})`;
                radius = isCenter ? 2.45 : lit ? 2.15 : 1.7;
              } else if (agentState === 'listening') {
                cls += ' is-ring';
                opacity = isCenter ? 1 : 0.55;
                fill = isCenter ? `var(--dt-glyph-b, ${palette.c2})` : `var(--dt-glyph-a, ${palette.c1})`;
                animationDelay = isCenter ? '0s' : r === 1 || c === 1 ? '0.18s' : '0.36s';
              } else if (agentState === 'thinking') {
                if (!isCenter) {
                  cls += ' is-orbit';
                  animationDelay = `${ORBIT_DELAY[key] ?? 0}s`;
                  fill = `var(--dt-glyph-a, ${palette.c1})`;
                } else {
                  opacity = 0.35;
                  fill = `var(--dt-glyph-b, ${palette.c2})`;
                  radius = 1.9;
                }
              } else if (agentState === 'searching') {
                cls += ' is-col';
                animationDelay = `${c * 0.22}s`;
                fill = r === 1 ? `var(--dt-glyph-b, ${palette.c2})` : `var(--dt-glyph-a, ${palette.c1})`;
              } else if (agentState === 'streaming') {
                cls += ' is-diag';
                animationDelay = `${(r + c) * 0.12}s`;
                fill = (r + c) % 2 === 0 ? `var(--dt-glyph-b, ${palette.c2})` : `var(--dt-glyph-a, ${palette.c1})`;
              } else if (agentState === 'success') {
                const lit = CHECK_PIXELS.has(key);
                if (lit) {
                  cls += ' is-check';
                  fill = '#10b981';
                  opacity = 1;
                  radius = 2.4;
                  animationDelay = key === '1,0' ? '0s' : key === '2,1' ? '0.06s' : key === '1,2' ? '0.12s' : '0.18s';
                } else {
                  opacity = 0.12;
                  radius = 1.5;
                }
              }

              return (
                <circle
                  key={key}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill={fill}
                  opacity={opacity}
                  className={cls}
                  style={animationDelay !== '0s' ? { animationDelay } : undefined}
                />
              );
            })
          )}
        </svg>
      </span>
    );
  }

  return (
    <span
      className="dt-glyph-wrap"
      data-mode="vector"
      data-agent-state={agentState}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {agentState === 'listening' && <span className="dt-glyph-sonar" />}
      <svg
        className="dt-glyph-svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
      >
        {/* User's actual Studio 1 Signal geometry */}
        <g
          className="dt-glyph-rotor"
          style={
            agentState === 'success'
              ? { opacity: 0.22, transform: 'scale(0.8)', transformOrigin: '12px 12px', transition: 'opacity 200ms ease, transform 240ms ease' }
              : { transition: 'opacity 200ms ease, transform 240ms ease' }
          }
        >
          {pathsA.map((d, i) => (
            <path
              key={`a-${i}`}
              d={d}
              className="dt-glyph-path-a"
              fill={agentState === 'streaming' ? 'none' : `var(--dt-glyph-a, ${palette.c1})`}
              stroke={`var(--dt-glyph-a, ${palette.c1})`}
              strokeWidth={agentState === 'streaming' ? 1.7 : 0.4}
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray={agentState === 'streaming' ? '6 3' : undefined}
            />
          ))}
          {pathsB.map((d, i) => (
            <path
              key={`b-${i}`}
              d={d}
              className="dt-glyph-path-b"
              fill={agentState === 'streaming' ? 'none' : `var(--dt-glyph-b, ${palette.c2})`}
              stroke={`var(--dt-glyph-b, ${palette.c2})`}
              strokeWidth={agentState === 'streaming' ? 1.7 : 0.4}
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray={agentState === 'streaming' ? '5 3' : undefined}
            />
          ))}
        </g>

        {/* Horizontal sweep beam when searching */}
        {agentState === 'searching' && (
          <line
            x1="12"
            y1="2.5"
            x2="12"
            y2="21.5"
            stroke={`var(--dt-glyph-b, ${palette.c2})`}
            strokeWidth="1.6"
            strokeLinecap="round"
            className="dt-glyph-scanbeam"
          />
        )}

        {/* Crisp animated checkmark lock-in on success */}
        {agentState === 'success' && (
          <path
            d="M5.2 12.6 L10.1 17.4 L18.8 7.2"
            fill="none"
            stroke="#10b981"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="dt-glyph-check"
          />
        )}
      </svg>
    </span>
  );
};
