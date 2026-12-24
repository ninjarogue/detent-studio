import { compileFinishToCssVars } from '../core/finishes';
import { getContrastRatio, hexToOklchCss } from '../core/palettes';
import type {
  FeelTokens,
  FinishSpec,
  MotionBehavior,
  PaletteSpec,
  RuntimeBudget,
  SavedSignal
} from '../core/types';

const FALLBACK_PATHS_A = ['M12 3.5 L20.5 12 L12 20.5 L3.5 12 Z'];
const FALLBACK_PATHS_B = ['M12 8.2 L15.8 12 L12 15.8 L8.2 12 Z'];

function slugify(str: string): string {
  return (
    str
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'custom'
  );
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pickInk(bg: string, c1: string, c3: string): string {
  const candidates = [c3, c1, '#0a0c10', '#f8fafc'];
  let best = candidates[0];
  let bestRatio = -1;
  for (const cand of candidates) {
    const r = getContrastRatio(bg, cand);
    if (r > bestRatio) {
      bestRatio = r;
      best = cand;
    }
  }
  return best;
}

function getScreenSnippet(finish: FinishSpec, palette: PaletteSpec): { bg: string; size: string; cssExtra: string } {
  const vars = compileFinishToCssVars(finish, palette, {
    radius: 14,
    depth: 5,
    border: 2,
    ledPitch: 6,
    springMs: 220
  });
  const bg = vars['--g-screen-bg'] || 'none';
  const size = vars['--g-screen-size'] || '12px 12px';
  let cssExtra = 'opacity: 0.24;';
  if (finish.screen === 'none') cssExtra = 'display: none;';
  else if (finish.screen === 'halftone' || finish.screen === 'riso') cssExtra = 'inset: -45%; transform: rotate(30deg); opacity: 0.28;';
  else if (finish.screen === 'bayer') cssExtra = 'image-rendering: pixelated; opacity: 0.30;';
  else if (finish.screen === 'led') cssExtra = 'opacity: 0.85;';
  return { bg, size, cssExtra };
}

function getBaseCssPreset(finish: FinishSpec, palette: PaletteSpec, feel: FeelTokens): {
  btnBg: string;
  btnInk: string;
  btnBorder: string;
  btnShadow: string;
  activeTransform: string;
  activeShadow: string;
} {
  const onC2 = pickInk(palette.c2, palette.c1, palette.c3);
  if (finish.base === 'editorial') {
    return {
      btnBg: palette.c2,
      btnInk: onC2,
      btnBorder: palette.c3,
      btnShadow: `${feel.depth}px ${feel.depth}px 0 ${palette.c1}`,
      activeTransform: `translate(${feel.depth}px, ${feel.depth}px)`,
      activeShadow: '0 0 0 transparent'
    };
  }
  if (finish.base === 'toon') {
    const d = feel.depth + 2;
    return {
      btnBg: palette.c2,
      btnInk: onC2,
      btnBorder: palette.c3,
      btnShadow: `${d}px ${d}px 0 ${palette.c3}`,
      activeTransform: `translate(${d}px, ${d}px)`,
      activeShadow: '0 0 0 transparent'
    };
  }
  if (finish.base === 'wire') {
    return {
      btnBg: palette.c3,
      btnInk: palette.c1,
      btnBorder: palette.c2,
      btnShadow: `0 0 18px -4px ${palette.c2}88, inset 0 0 14px -8px ${palette.c2}aa`,
      activeTransform: 'scale(0.975)',
      activeShadow: `0 0 8px -2px ${palette.c2}cc`
    };
  }
  if (finish.base === 'aura') {
    return {
      btnBg: `linear-gradient(135deg, ${palette.c2}, ${palette.c3})`,
      btnInk: '#f8fafc',
      btnBorder: `${palette.c1}44`,
      btnShadow: `0 12px 32px -10px ${palette.c2}aa, inset 0 1px 0 rgba(255,255,255,0.28)`,
      activeTransform: 'scale(0.965)',
      activeShadow: `0 4px 16px -6px ${palette.c2}cc`
    };
  }
  if (finish.base === 'mist') {
    return {
      btnBg: palette.c2,
      btnInk: onC2,
      btnBorder: 'rgba(255,255,255,0.28)',
      btnShadow: `0 16px 36px -14px ${palette.c2}80, inset 0 1px 0 rgba(255,255,255,0.34)`,
      activeTransform: 'scale(0.975) translateY(1px)',
      activeShadow: '0 6px 18px -8px rgba(0,0,0,0.5)'
    };
  }
  return {
    btnBg: palette.c2,
    btnInk: onC2,
    btnBorder: `${palette.c1}33`,
    btnShadow: `0 ${Math.max(2, Math.round(feel.depth * 0.7))}px 0 ${palette.c3}, 0 12px 24px -10px rgba(0,0,0,0.55)`,
    activeTransform: `translateY(${Math.max(2, Math.round(feel.depth * 0.6))}px)`,
    activeShadow: `0 1px 0 ${palette.c3}`
  };
}

// ============================================================================
// 1. shadcn/ui Custom Registry JSON
// ============================================================================

export function generateShadcnRegistryJson(opts: {
  finish: FinishSpec;
  palette: PaletteSpec;
  feel: FeelTokens;
  signal: SavedSignal;
  btnLabel: string;
}): string {
  const { finish, palette, feel, signal, btnLabel } = opts;
  const compiled = compileFinishToCssVars(finish, palette, feel);
  const onC2 = pickInk(palette.c2, palette.c1, palette.c3);
  const pathsA = signal.glyphPathsA.length ? signal.glyphPathsA : FALLBACK_PATHS_A;
  const pathsB = signal.glyphPathsB.length ? signal.glyphPathsB : FALLBACK_PATHS_B;

  const signalSource = `import * as React from "react";

export type DetentAgentState =
  | "idle"
  | "listening"
  | "thinking"
  | "searching"
  | "streaming"
  | "success";

const PATHS_A: string[] = ${JSON.stringify(pathsA)};
const PATHS_B: string[] = ${JSON.stringify(pathsB)};

export interface DetentSignalProps {
  state?: DetentAgentState;
  size?: number;
  className?: string;
}

export function DetentSignal({
  state = "idle",
  size = 20,
  className = "",
}: DetentSignalProps) {
  const isLed = ${finish.screen === 'led' ? 'true' : 'false'};

  if (isLed) {
    const coords = [5, 12, 19];
    const check = new Set(["1,0", "2,1", "1,2", "0,2"]);
    const idle = new Set(["0,1", "1,0", "1,1", "1,2", "2,1"]);
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={\`shrink-0 \${state === "listening" ? "animate-pulse" : ""} \${className}\`}
        aria-hidden="true"
      >
        {coords.map((cy, r) =>
          coords.map((cx, c) => {
            const key = \`\${r},\${c}\`;
            const active =
              state === "success"
                ? check.has(key)
                : state === "idle"
                  ? idle.has(key)
                  : true;
            const fill =
              state === "success"
                ? "#10b981"
                : r === 1 && c === 1
                  ? "var(--detent-c2)"
                  : "currentColor";
            return (
              <circle
                key={key}
                cx={cx}
                cy={cy}
                r={active ? 2.2 : 1.5}
                fill={fill}
                opacity={active ? 1 : 0.2}
              />
            );
          })
        )}
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={\`shrink-0 \${
        state === "thinking"
          ? "animate-spin"
          : state === "listening"
            ? "animate-pulse"
            : ""
      } \${className}\`}
      aria-hidden="true"
    >
      <g opacity={state === "success" ? 0.22 : 1}>
        {PATHS_A.map((d, i) => (
          <path
            key={\`a-\${i}\`}
            d={d}
            fill={state === "streaming" ? "none" : "currentColor"}
            stroke="currentColor"
            strokeWidth={state === "streaming" ? 1.6 : 0.35}
            strokeDasharray={state === "streaming" ? "6 3" : undefined}
          />
        ))}
        {PATHS_B.map((d, i) => (
          <path
            key={\`b-\${i}\`}
            d={d}
            fill={state === "streaming" ? "none" : "var(--detent-c2)"}
            stroke="var(--detent-c2)"
            strokeWidth={state === "streaming" ? 1.6 : 0.35}
            strokeDasharray={state === "streaming" ? "5 3" : undefined}
          />
        ))}
      </g>
      {state === "success" && (
        <path
          d="M5.2 12.6 L10.1 17.4 L18.8 7.2"
          stroke="#10b981"
          strokeWidth={2.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
`;

  const buttonSource = `import * as React from "react";
import { DetentSignal, type DetentAgentState } from "./detent-signal";

export interface DetentButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  state?: DetentAgentState;
  label?: string;
}

export function DetentButton({
  state = "idle",
  label = ${JSON.stringify(btnLabel || 'Deploy Signal')},
  className = "",
  ...props
}: DetentButtonProps) {
  return (
    <button
      type="button"
      data-detent-base="${finish.base}"
      data-detent-screen="${finish.screen}"
      data-detent-post="${finish.post}"
      data-state={state}
      className={\`relative inline-flex items-center justify-center gap-2.5 px-6 min-h-[52px] font-semibold tracking-tight transition-all active:translate-y-0.5 motion-reduce:transition-none cursor-pointer \${className}\`}
      style={{
        background: "var(--detent-c2)",
        color: "var(--detent-on-c2)",
        border: "var(--detent-border) solid var(--detent-c3)",
        borderRadius: "var(--detent-radius)",
        boxShadow: "${finish.base === 'editorial' || finish.base === 'toon' ? `${feel.depth}px ${feel.depth}px 0 ${palette.c3}` : `0 12px 28px -12px ${palette.c2}88`}",
        transitionDuration: "${feel.springMs}ms",
      }}
      {...props}
    >
      <DetentSignal state={state} size={20} />
      <span>{state === "success" ? "Signal Live" : label}</span>
      <span className="ml-1 rounded px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider bg-black/15">
        {state === "success" ? "ok" : state}
      </span>
    </button>
  );
}
`;

  const registry = {
    $schema: 'https://ui.shadcn.com/schema/registry-item.json',
    name: `detent-${slugify(finish.id || finish.name)}`,
    type: 'registry:component',
    title: `Detent — ${finish.name}`,
    description: `${finish.base} · ${finish.screen} · ${finish.post} zero-WebGL UI finish with 6-state agent signal (${signal.name}).`,
    cssVars: {
      theme: {
        'radius-detent': `${feel.radius}px`,
        'color-detent-c1': hexToOklchCss(palette.c1),
        'color-detent-c2': hexToOklchCss(palette.c2),
        'color-detent-c3': hexToOklchCss(palette.c3)
      },
      light: {
        'detent-c1': palette.c1,
        'detent-c2': palette.c2,
        'detent-c3': palette.c3,
        'detent-on-c2': onC2,
        'detent-radius': `${feel.radius}px`,
        'detent-depth': `${feel.depth}px`,
        'detent-border': `${feel.border}px`,
        'detent-pitch': `${feel.ledPitch}px`,
        'detent-spring': compiled['--g-spring'],
        'detent-screen-size': compiled['--g-screen-size']
      },
      dark: {
        'detent-c1': palette.c1,
        'detent-c2': palette.c2,
        'detent-c3': palette.c3,
        'detent-on-c2': onC2,
        'detent-radius': `${feel.radius}px`,
        'detent-depth': `${feel.depth}px`,
        'detent-border': `${feel.border}px`,
        'detent-pitch': `${feel.ledPitch}px`,
        'detent-spring': compiled['--g-spring'],
        'detent-screen-size': compiled['--g-screen-size']
      }
    },
    files: [
      {
        path: 'components/detent/detent-signal.tsx',
        type: 'registry:component',
        content: signalSource
      },
      {
        path: 'components/detent/detent-button.tsx',
        type: 'registry:component',
        content: buttonSource
      }
    ]
  };

  return JSON.stringify(registry, null, 2);
}

// ============================================================================
// 2. Open DESIGN.md Specification
// ============================================================================

export function generateDesignMd(opts: {
  finish: FinishSpec;
  palette: PaletteSpec;
  feel: FeelTokens;
  budget: RuntimeBudget;
}): string {
  const { finish, palette, feel, budget } = opts;
  const c1Ok = hexToOklchCss(palette.c1);
  const c2Ok = hexToOklchCss(palette.c2);
  const c3Ok = hexToOklchCss(palette.c3);
  const c1c3Ratio = getContrastRatio(palette.c1, palette.c3);
  const onC2 = pickInk(palette.c2, palette.c1, palette.c3);
  const c2Ratio = getContrastRatio(palette.c2, onC2);

  return `# DESIGN.md — ${finish.name}

> Generated by **DETENT Studio** · Zero-WebGL DOM Design System Specification

## 1. Finish Stack Recipe

| Slot | Operator | Notes |
| --- | --- | --- |
| **Base** | \`${finish.base}\` | Primary structural shading, outline weight, and press shadow |
| **Screen** | \`${finish.screen}\` | Clipped CSS/SVG halftone, pixel matrix, stipple, or engraving texture |
| **Post** | \`${finish.post}\` | Micro-finish layer (paper tooth, scanlines, phosphor, ink bleed, crop marks) |

- **Density:** \`${finish.params.density}\`
- **Edge Strength:** \`${finish.params.edgeStrength.toFixed(2)}\`
- **Contrast:** \`${finish.params.contrast.toFixed(2)}\`
- **Light Angle:** \`${finish.params.lightAngle}°\`
- **Grain Amount:** \`${finish.params.grainAmount.toFixed(2)}\`

---

## 2. Color Tokens (Hex + OKLCH)

| Token | Role | Hex | OKLCH | Contrast |
| --- | --- | --- | --- | --- |
| \`--g-c1\` | Primary / Highlight Ink | \`${palette.c1}\` | \`${c1Ok}\` | \`${c1c3Ratio}:1\` vs \`--g-c3\` |
| \`--g-c2\` | Bold Accent Ink | \`${palette.c2}\` | \`${c2Ok}\` | \`${c2Ratio}:1\` vs \`${onC2}\` |
| \`--g-c3\` | Deep Shadow / Surface | \`${palette.c3}\` | \`${c3Ok}\` | \`${c1c3Ratio}:1\` vs \`--g-c1\` |
| \`--g-on-c2\` | Accessible Accent Ink | \`${onC2}\` | \`${hexToOklchCss(onC2)}\` | \`${c2Ratio}:1\` vs \`--g-c2\` |

Palette Name: **${palette.name}** (\`${palette.id}\`)

---

## 3. Feel & Tactile Physics

| Token | Value | Description |
| --- | --- | --- |
| \`--g-radius\` | \`${feel.radius}px\` | Global corner radius across buttons, switches, cards, and prompt bar |
| \`--g-depth\` | \`${feel.depth}px\` | Press-block offset shadow / detent travel distance |
| \`--g-border\` | \`${feel.border}px\` | Structural ink / hairline stroke width |
| \`--g-pitch\` | \`${feel.ledPitch}px\` | LED dot-matrix cell pitch when \`screen === 'led'\` |
| \`--g-spring\` | \`${feel.springMs}ms cubic-bezier(0.22, 1.4, 0.36, 1)\` | Tactile overshoot curve for state snaps and switch detents |

---

## 4. 6-State Agent Signal Contract

Every interactive action and prompt surface communicates semantic state rather than generic spinners:

| State | Visual Signature | Purpose |
| --- | --- | --- |
| \`idle\` | Poised geometric silhouette | Ready and awaiting input |
| \`listening\` | Rhythmic pulse + sonar halo | Capturing audio, prompt, or live pointer input |
| \`thinking\` | Continuous orbital rotation | Reasoning / planning across tools or tokens |
| \`searching\` | Horizontal sweep + scanline beam | Retrieving docs, querying indexes, checking rails |
| \`streaming\` | Dashed stroke cascade | Token-by-token or artifact emission in progress |
| \`success\` | Checkmark lock-in (\`#10b981\`) | Verified completion before returning to \`idle\` |

---

## 5. Craft Rails & Anti-Slop Guarantees

- **0 WebGL Contexts in DOM:** All UI components compile to pure CSS custom properties, inline SVG data-URI screens, and standard DOM transitions.
- **Accessible Contrast:** Always pick foreground inks from \`--g-on-c2\` / \`--g-c1\` / \`--g-c3\` verified at **${budget.contrastGrade} (${budget.contrastRatio}:1)**.
- **Reduced Motion:** Wrap all continuous keyframes and spring transitions in \`@media (prefers-reduced-motion: reduce)\` while preserving static state differentiation.
- **Rotated Screen Discipline:** Apply 30° \`halftone\` / \`riso\` rotation to an oversized clipped pseudo-layer (\`inset: -45%\`) so typography always stays crisp and level.
- **No Generic Neon Slop:** Stick strictly to the 3-ink palette + semantic \`#10b981\` success confirmation.

---

## 6. Runtime Budget

| Metric | Value |
| --- | --- |
| **Estimated Gzipped Cost** | \`${budget.kbGz} KB gz\` |
| **WebGL Contexts (DOM)** | \`${budget.webglContextsDom}\` |
| **Contrast Ratio** | \`${budget.contrastRatio}:1 (${budget.contrastGrade})\` |
| **Renderer Target** | \`${budget.rendererTag}\` |
`;
}

// ============================================================================
// 3. Zero-Dependency Copy-Paste HTML + CSS Export
// ============================================================================

export function generateHtmlCssExport(opts: {
  finish: FinishSpec;
  palette: PaletteSpec;
  feel: FeelTokens;
  btnLabel: string;
}): string {
  const { finish, palette, feel, btnLabel } = opts;
  const base = getBaseCssPreset(finish, palette, feel);
  const screen = getScreenSnippet(finish, palette);
  const label = escHtml(btnLabel || 'Deploy Signal');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Detent Button — ${escHtml(finish.name)}</title>
  <style>
    :root {
      --g-c1: ${palette.c1};
      --g-c2: ${palette.c2};
      --g-c3: ${palette.c3};
      --g-radius: ${feel.radius}px;
      --g-depth: ${feel.depth}px;
      --g-border: ${feel.border}px;
      --g-spring: ${feel.springMs}ms cubic-bezier(0.22, 1.4, 0.36, 1);
      --g-screen-bg: ${screen.bg};
      --g-screen-size: ${screen.size};
    }

    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: ${palette.c3};
      color: ${palette.c1};
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
    }

    .detent-btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 10px;
      min-height: 54px;
      padding: 0 24px;
      overflow: hidden;
      border-radius: var(--g-radius);
      border: var(--g-border) solid ${base.btnBorder};
      background: ${base.btnBg};
      color: ${base.btnInk};
      box-shadow: ${base.btnShadow};
      font-size: 15px;
      font-weight: 650;
      letter-spacing: -0.015em;
      cursor: pointer;
      transition: transform var(--g-spring), box-shadow var(--g-spring), filter 160ms ease;
    }

    .detent-btn::before {
      content: "";
      position: absolute;
      inset: 0;
      pointer-events: none;
      background-image: var(--g-screen-bg);
      background-size: var(--g-screen-size);
      ${screen.cssExtra}
    }

    ${finish.post === 'scanline' ? `.detent-btn::after {
      content: "";
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: repeating-linear-gradient(to bottom, transparent 0 2px, rgba(0,0,0,0.22) 2px 3px);
    }` : ''}

    .detent-btn:hover {
      filter: brightness(1.05);
      transform: translate(-1px, -1px);
    }

    .detent-btn:active {
      transform: ${base.activeTransform};
      box-shadow: ${base.activeShadow};
    }

    .detent-btn .dot {
      position: relative;
      z-index: 1;
      width: 9px;
      height: 9px;
      border-radius: 999px;
      background: currentColor;
      transition: transform 180ms ease, background 180ms ease;
    }

    .detent-btn .text { position: relative; z-index: 1; }
    .detent-btn .state {
      position: relative;
      z-index: 1;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      padding: 3px 6px;
      border-radius: calc(var(--g-radius) * 0.45);
      background: rgba(0, 0, 0, 0.14);
    }

    .detent-btn[data-state="thinking"] .dot {
      animation: dtPulse 0.7s ease-in-out infinite alternate;
    }
    .detent-btn[data-state="success"] {
      border-color: #10b981;
    }
    .detent-btn[data-state="success"] .dot {
      background: #10b981;
    }

    @keyframes dtPulse {
      from { transform: scale(0.75); opacity: 0.5; }
      to { transform: scale(1.3); opacity: 1; }
    }

    @media (prefers-reduced-motion: reduce) {
      .detent-btn, .detent-btn .dot {
        transition: none !important;
        animation: none !important;
      }
    }
  </style>
</head>
<body>
  <!-- Finish: ${escHtml(finish.name)} (${finish.base} · ${finish.screen} · ${finish.post}) -->
  <button type="button" class="detent-btn" data-state="idle" id="dt-demo">
    <span class="dot" aria-hidden="true"></span>
    <span class="text">${label}</span>
    <span class="state">idle</span>
  </button>

  <script>
    const btn = document.getElementById('dt-demo');
    const stateEl = btn.querySelector('.state');
    const labelEl = btn.querySelector('.text');
    const baseLabel = labelEl.textContent;
    let timers = [];
    btn.addEventListener('click', () => {
      timers.forEach(clearTimeout);
      timers = [];
      const steps = [
        ['thinking', 0, baseLabel],
        ['streaming', 850, baseLabel],
        ['success', 1800, 'Signal Live'],
        ['idle', 3100, baseLabel]
      ];
      for (const [st, ms, txt] of steps) {
        timers.push(setTimeout(() => {
          btn.dataset.state = st;
          stateEl.textContent = st === 'success' ? 'ok' : st;
          labelEl.textContent = txt;
        }, ms));
      }
    });
  </script>
</body>
</html>
`;
}

// ============================================================================
// 4. Self-Contained React TSX Component Export
// ============================================================================

export function generateReactTsxExport(opts: {
  finish: FinishSpec;
  palette: PaletteSpec;
  feel: FeelTokens;
  signal: SavedSignal;
  btnLabel: string;
}): string {
  const { finish, palette, feel, signal, btnLabel } = opts;
  const base = getBaseCssPreset(finish, palette, feel);
  const pathsA = signal.glyphPathsA.length ? signal.glyphPathsA : FALLBACK_PATHS_A;
  const pathsB = signal.glyphPathsB.length ? signal.glyphPathsB : FALLBACK_PATHS_B;

  return `import React from 'react';

export type AgentState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'searching'
  | 'streaming'
  | 'success';

export interface DetentSignalButtonProps {
  label?: string;
  agentState?: AgentState;
  onClick?: () => void;
  className?: string;
}

const SIGNAL_PATHS_A: string[] = ${JSON.stringify(pathsA, null, 2)};
const SIGNAL_PATHS_B: string[] = ${JSON.stringify(pathsB, null, 2)};

export const DetentSignalButton: React.FC<DetentSignalButtonProps> = ({
  label = ${JSON.stringify(btnLabel || 'Deploy Signal')},
  agentState = 'idle',
  onClick,
  className = ''
}) => {
  return (
    <>
      <style>{\`
        .dt-export-btn {
          position: relative;
          display: inline-flex;
          align-items: center;
          gap: 11px;
          min-height: 54px;
          padding: 0 24px;
          border-radius: ${feel.radius}px;
          border: ${feel.border}px solid ${base.btnBorder};
          background: ${base.btnBg};
          color: ${base.btnInk};
          box-shadow: ${base.btnShadow};
          font-size: 15px;
          font-weight: 650;
          letter-spacing: -0.015em;
          cursor: pointer;
          transition: transform ${feel.springMs}ms cubic-bezier(0.22, 1.4, 0.36, 1),
                      box-shadow ${feel.springMs}ms cubic-bezier(0.22, 1.4, 0.36, 1);
        }
        .dt-export-btn:active {
          transform: ${base.activeTransform};
          box-shadow: ${base.activeShadow};
        }
        .dt-export-btn[data-state="thinking"] .dt-export-rotor {
          transform-origin: 12px 12px;
          animation: dtExportSpin 1.3s linear infinite;
        }
        .dt-export-btn[data-state="listening"] svg {
          animation: dtExportPulse 1.2s ease-in-out infinite;
        }
        .dt-export-btn[data-state="searching"] svg {
          animation: dtExportSweep 1s ease-in-out infinite alternate;
        }
        @keyframes dtExportSpin { to { transform: rotate(360deg); } }
        @keyframes dtExportPulse { 0%,100% { transform: scale(0.94); } 50% { transform: scale(1.1); } }
        @keyframes dtExportSweep { from { transform: translateX(-2px); } to { transform: translateX(2px); } }
        @media (prefers-reduced-motion: reduce) {
          .dt-export-btn, .dt-export-btn * { transition: none !important; animation: none !important; }
        }
      \`}</style>

      <button
        type="button"
        data-finish="${finish.id}"
        data-stack="${finish.base}/${finish.screen}/${finish.post}"
        data-state={agentState}
        onClick={onClick}
        className={\`dt-export-btn \${className}\`}
      >
        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <g className="dt-export-rotor" opacity={agentState === 'success' ? 0.2 : 1}>
            {SIGNAL_PATHS_A.map((d, i) => (
              <path
                key={\`a-\${i}\`}
                d={d}
                fill={agentState === 'streaming' ? 'none' : 'currentColor'}
                stroke="currentColor"
                strokeWidth={agentState === 'streaming' ? 1.6 : 0.35}
                strokeDasharray={agentState === 'streaming' ? '6 3' : undefined}
              />
            ))}
            {SIGNAL_PATHS_B.map((d, i) => (
              <path
                key={\`b-\${i}\`}
                d={d}
                fill={agentState === 'streaming' ? 'none' : '${palette.c2}'}
                stroke="${palette.c2}"
                strokeWidth={agentState === 'streaming' ? 1.6 : 0.35}
                strokeDasharray={agentState === 'streaming' ? '5 3' : undefined}
              />
            ))}
          </g>
          {agentState === 'success' && (
            <path
              d="M5.2 12.6 L10.1 17.4 L18.8 7.2"
              stroke="#10b981"
              strokeWidth={2.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>
        <span>{agentState === 'success' ? 'Signal Live' : label}</span>
      </button>
    </>
  );
};
`;
}

// ============================================================================
// 5. Animated Standalone SVG Signal Exporter
// ============================================================================

export function generateAnimatedSvgSignal(
  polysA: [number, number][][],
  polysB: [number, number][][],
  palette: PaletteSpec,
  behavior: MotionBehavior
): string {
  const allPts: [number, number][] = [];
  for (const poly of polysA) for (const pt of poly) allPts.push(pt);
  for (const poly of polysB) for (const pt of poly) allPts.push(pt);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of allPts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const size = 120;
  const pad = 16;
  const span = Math.max(maxX - minX, maxY - minY);
  const hasPts = Number.isFinite(minX) && span > 1e-6;
  const scale = hasPts ? (size - pad * 2) / span : 1;
  const cxSrc = hasPts ? (minX + maxX) / 2 : 0;
  const cySrc = hasPts ? (minY + maxY) / 2 : 0;

  const toPath = (poly: [number, number][]) => {
    if (poly.length < 2) return '';
    return (
      poly
        .map(([x, y], i) => {
          const sx = (size / 2 + (x - cxSrc) * scale).toFixed(2);
          const sy = (size / 2 + (y - cySrc) * scale).toFixed(2);
          return `${i === 0 ? 'M' : 'L'}${sx} ${sy}`;
        })
        .join(' ') + ' Z'
    );
  };

  const renderedA = hasPts
    ? polysA.map(toPath).filter(Boolean)
    : ['M46 21 A36 36 0 1 0 46 99 A26 26 0 1 1 46 21 Z', 'M74 21 A36 36 0 1 1 74 99 A26 26 0 1 0 74 21 Z'];
  const renderedB = hasPts
    ? polysB.map(toPath).filter(Boolean)
    : ['M60 36 Q73 60 60 84 Q47 60 60 36 Z'];

  let motionCss = '';
  if (behavior === 'spin') {
    motionCss = `.grp-all { transform-origin: 60px 60px; animation: sigSpin 4.6s linear infinite; }
    @keyframes sigSpin { to { transform: rotate(360deg); } }`;
  } else if (behavior === 'breathe') {
    motionCss = `.grp-all { transform-origin: 60px 60px; animation: sigBreathe 2.8s ease-in-out infinite; }
    @keyframes sigBreathe { 0%,100% { transform: scale(0.92); opacity: 0.92; } 50% { transform: scale(1.06); opacity: 1; } }`;
  } else if (behavior === 'cascade') {
    motionCss = `.pa { animation: sigCascade 1.8s ease-in-out infinite; }
    .pb { animation: sigCascade 1.8s ease-in-out 0.45s infinite; }
    @keyframes sigCascade { 0%,100% { opacity: 0.38; } 50% { opacity: 1; } }`;
  } else if (behavior === 'stepped') {
    motionCss = `.grp-all { transform-origin: 60px 60px; animation: sigStep 3.2s steps(8, end) infinite; }
    @keyframes sigStep { to { transform: rotate(360deg); } }`;
  } else {
    motionCss = `.grp-a { transform-origin: 60px 60px; animation: sigTwistA 3.6s ease-in-out infinite alternate; }
    .grp-b { transform-origin: 60px 60px; animation: sigTwistB 3.6s ease-in-out infinite alternate; }
    @keyframes sigTwistA { from { transform: rotate(-18deg) scale(0.96); } to { transform: rotate(18deg) scale(1.04); } }
    @keyframes sigTwistB { from { transform: rotate(28deg) scale(1.06); } to { transform: rotate(-28deg) scale(0.92); } }`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120" fill="none" role="img" aria-label="Detent Animated Signal (${behavior})">
  <style>
    ${motionCss}
    @media (prefers-reduced-motion: reduce) {
      .grp-all, .grp-a, .grp-b, .pa, .pb { animation: none !important; }
    }
  </style>
  <rect x="4" y="4" width="112" height="112" rx="28" fill="${palette.c3}" />
  <g class="grp-all">
    <g class="grp-a">
      ${renderedA.map((d) => `<path class="pa" d="${d}" fill="${palette.c1}" />`).join('\n      ')}
    </g>
    <g class="grp-b">
      ${renderedB.map((d) => `<path class="pb" d="${d}" fill="${palette.c2}" />`).join('\n      ')}
    </g>
  </g>
</svg>`;
}

// ============================================================================
// 6. 1200×630 High-DPI Specimen Share Card PNG
// ============================================================================

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderSpecimenCardPng(opts: {
  finish: FinishSpec;
  palette: PaletteSpec;
  feel: FeelTokens;
  budget: RuntimeBudget;
  signal: SavedSignal;
  signalSnapshotUrl?: string;
  dark: boolean;
}): Promise<string> {
  const { finish, palette, feel, budget, signal, signalSnapshotUrl, dark } = opts;
  const W = 1200;
  const H = 630;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const mono = 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace';
  const sans = '-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif';

  // Theme tokens for card shell
  const bgTop = dark ? '#0d0f15' : '#f5f4ef';
  const bgBot = dark ? '#06070a' : '#e6e3da';
  const frameStroke = dark ? 'rgba(255,255,255,0.12)' : 'rgba(17,19,24,0.14)';
  const panelFill = dark ? 'rgba(18,21,29,0.92)' : 'rgba(255,255,255,0.90)';
  const ink = dark ? '#f4f5f8' : '#111318';
  const muted = dark ? '#8e96a7' : '#585f6e';

  // Studio background gradient
  const grad = ctx.createRadialGradient(W * 0.34, H * 0.42, 40, W * 0.5, H * 0.5, W * 0.78);
  grad.addColorStop(0, dark ? '#161a26' : '#ffffff');
  grad.addColorStop(0.6, bgTop);
  grad.addColorStop(1, bgBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle dot grid
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.048)' : 'rgba(15,23,42,0.06)';
  for (let y = 24; y < H; y += 24) {
    for (let x = 24; x < W; x += 24) {
      ctx.fillRect(x, y, 1.4, 1.4);
    }
  }

  // Outer blueprint frame + corner + crop marks
  ctx.strokeStyle = frameStroke;
  ctx.lineWidth = 1;
  ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.fillStyle = palette.c2;
  ctx.font = `600 14px ${mono}`;
  for (const [cx, cy] of [
    [18, 29],
    [W - 28, 29],
    [18, H - 19],
    [W - 28, H - 19]
  ]) {
    ctx.fillText('+', cx, cy);
  }

  // ---- Header bar ----
  ctx.fillStyle = muted;
  ctx.font = `600 12px ${mono}`;
  ctx.fillText('DETENT // SPECIMEN 01', 54, 70);

  ctx.fillStyle = ink;
  ctx.font = `750 38px ${sans}`;
  ctx.fillText(finish.name, 54, 114);

  // Base · Screen · Post pills on top right
  const pills = [
    { k: 'BASE', v: finish.base },
    { k: 'SCREEN', v: finish.screen },
    { k: 'POST', v: finish.post }
  ];
  let px = W - 54;
  ctx.font = `600 12px ${mono}`;
  for (let i = pills.length - 1; i >= 0; i--) {
    const label = `${pills[i].k} · ${pills[i].v.toUpperCase()}`;
    const tw = ctx.measureText(label).width;
    const pw = tw + 26;
    px -= pw;
    drawRoundRect(ctx, px, 72, pw, 32, 999);
    ctx.fillStyle = i === 1 ? palette.c2 : dark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)';
    ctx.fill();
    ctx.strokeStyle = i === 1 ? palette.c2 : frameStroke;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = i === 1 ? pickInk(palette.c2, palette.c1, palette.c3) : ink;
    ctx.fillText(label, px + 13, 92);
    px -= 10;
  }

  // ---- Left Hero Box ----
  const lx = 54, ly = 148, lw = 492, lh = 428;
  drawRoundRect(ctx, lx, ly, lw, lh, Math.min(24, feel.radius + 6));
  ctx.fillStyle = palette.c3;
  ctx.fill();
  ctx.strokeStyle = finish.base === 'wire' ? palette.c2 : frameStroke;
  ctx.lineWidth = finish.base === 'wire' ? 1.5 : 1;
  ctx.stroke();

  // Clip inner hero decoration
  ctx.save();
  drawRoundRect(ctx, lx, ly, lw, lh, Math.min(24, feel.radius + 6));
  ctx.clip();

  // Ambient screen texture in hero box
  if (finish.screen === 'led') {
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    const pitch = Math.max(10, feel.ledPitch + 6);
    for (let y = ly + 10; y < ly + lh - 74; y += pitch) {
      for (let x = lx + 10; x < lx + lw; x += pitch) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (finish.screen === 'halftone' || finish.screen === 'riso') {
    ctx.save();
    ctx.translate(lx + lw / 2, ly + 175);
    ctx.rotate((30 * Math.PI) / 180);
    ctx.fillStyle = palette.c2;
    ctx.globalAlpha = 0.14;
    for (let y = -340; y < 340; y += 16) {
      for (let x = -340; x < 340; x += 16) {
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  } else if (finish.screen === 'hatch' || finish.screen === 'engrave') {
    ctx.strokeStyle = palette.c2;
    ctx.globalAlpha = 0.12;
    ctx.lineWidth = 1;
    for (let y = ly; y < ly + lh; y += finish.screen === 'engrave' ? 6 : 14) {
      ctx.beginPath();
      ctx.moveTo(lx, y);
      ctx.lineTo(lx + lw, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Hero Signal image OR crisp vector fallback
  const img = signalSnapshotUrl ? await loadImageSafe(signalSnapshotUrl) : null;
  if (img) {
    const boxSize = 276;
    const dx = lx + (lw - boxSize) / 2;
    const dy = ly + 36;
    ctx.drawImage(img, dx, dy, boxSize, boxSize);
  } else {
    const cx = lx + lw / 2;
    const cy = ly + 176;
    const s = 9.2;
    const pA = signal.glyphPathsA.length ? signal.glyphPathsA : FALLBACK_PATHS_A;
    const pB = signal.glyphPathsB.length ? signal.glyphPathsB : FALLBACK_PATHS_B;

    const halo = ctx.createRadialGradient(cx, cy, 12, cx, cy, 170);
    halo.addColorStop(0, `${palette.c2}55`);
    halo.addColorStop(1, 'transparent');
    ctx.fillStyle = halo;
    ctx.fillRect(lx, ly, lw, lh - 72);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.translate(-12, -12);
    ctx.fillStyle = palette.c1;
    for (const d of pA) {
      try { ctx.fill(new Path2D(d)); } catch { /* ignore invalid path */ }
    }
    ctx.fillStyle = palette.c2;
    for (const d of pB) {
      try { ctx.fill(new Path2D(d)); } catch { /* ignore invalid path */ }
    }
    ctx.restore();
  }

  // Signal name eyebrow
  ctx.fillStyle = palette.c1;
  ctx.globalAlpha = 0.65;
  ctx.font = `600 11px ${mono}`;
  ctx.fillText(`SIGNAL // ${signal.name.toUpperCase()}`, lx + 24, ly + 30);
  ctx.globalAlpha = 1;

  // 4-state mini signal strip at bottom of Left Hero Box
  const stripY = ly + lh - 78;
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.fillRect(lx, stripY, lw, 78);
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.beginPath();
  ctx.moveTo(lx, stripY);
  ctx.lineTo(lx + lw, stripY);
  ctx.stroke();

  const states: Array<{ label: string; color: string; type: 'idle' | 'think' | 'search' | 'done' }> = [
    { label: 'IDLE', color: palette.c1, type: 'idle' },
    { label: 'THINK', color: palette.c2, type: 'think' },
    { label: 'SEARCH', color: palette.c1, type: 'search' },
    { label: 'DONE', color: '#10b981', type: 'done' }
  ];
  const slotW = lw / 4;
  states.forEach((st, i) => {
    const sx = lx + slotW * i + slotW / 2;
    const sy = stripY + 30;
    ctx.save();
    if (st.type === 'idle') {
      ctx.fillStyle = st.color;
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (st.type === 'think') {
      ctx.strokeStyle = st.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(sx, sy, 9, -Math.PI * 0.4, Math.PI * 1.1);
      ctx.stroke();
    } else if (st.type === 'search') {
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx - 12, sy);
      ctx.lineTo(sx + 12, sy);
      ctx.stroke();
      ctx.fillStyle = palette.c2;
      ctx.fillRect(sx - 2, sy - 9, 4, 18);
    } else {
      ctx.strokeStyle = st.color;
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(sx - 8, sy + 1);
      ctx.lineTo(sx - 2, sy + 7);
      ctx.lineTo(sx + 9, sy - 6);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = `600 10px ${mono}`;
    const tw = ctx.measureText(st.label).width;
    ctx.fillText(st.label, sx - tw / 2, stripY + 60);
    ctx.restore();
  });

  if (finish.post === 'scanline') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    for (let y = ly; y < ly + lh; y += 3) ctx.fillRect(lx, y, lw, 1);
  }
  ctx.restore();

  // ---- Right Top Box: Styled UI Kit Mini Preview ----
  const rx = 570, ry = 148, rw = 576, rh = 204;
  drawRoundRect(ctx, rx, ry, rw, rh, Math.min(24, feel.radius + 6));
  ctx.fillStyle = panelFill;
  ctx.fill();
  ctx.strokeStyle = frameStroke;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = muted;
  ctx.font = `600 11px ${mono}`;
  ctx.fillText('UI KIT // 0-WEBGL DOM PREVIEW', rx + 26, ry + 34);

  // Mini Action Button
  const bx = rx + 28, by = ry + 78, bw = 270, bh = 66;
  const baseStyle = getBaseCssPreset(finish, palette, feel);
  if (finish.base === 'editorial' || finish.base === 'toon') {
    const off = Math.max(4, feel.depth);
    drawRoundRect(ctx, bx + off, by + off, bw, bh, Math.min(22, feel.radius));
    ctx.fillStyle = dark && finish.base === 'editorial' ? palette.c1 : palette.c3;
    ctx.fill();
  } else if (finish.base === 'aura' || finish.post === 'phosphor' || finish.post === 'bleed') {
    ctx.save();
    ctx.shadowColor = palette.c2;
    ctx.shadowBlur = 24;
    drawRoundRect(ctx, bx, by, bw, bh, Math.min(22, feel.radius));
    ctx.fillStyle = palette.c2;
    ctx.fill();
    ctx.restore();
  }
  drawRoundRect(ctx, bx, by, bw, bh, Math.min(22, feel.radius));
  ctx.fillStyle = finish.base === 'wire' ? palette.c3 : palette.c2;
  ctx.fill();
  ctx.strokeStyle = finish.base === 'wire' ? palette.c2 : baseStyle.btnBorder;
  ctx.lineWidth = Math.max(1.5, feel.border);
  ctx.stroke();

  // Button dot + text
  const btnFg = finish.base === 'wire' ? palette.c1 : pickInk(palette.c2, palette.c1, palette.c3);
  ctx.fillStyle = btnFg;
  ctx.beginPath();
  ctx.arc(bx + 34, by + bh / 2, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `700 18px ${sans}`;
  ctx.fillText('Deploy Signal', bx + 54, by + bh / 2 + 6);
  ctx.font = `600 10px ${mono}`;
  ctx.globalAlpha = 0.72;
  ctx.fillText('IDLE', bx + bw - 48, by + bh / 2 + 4);
  ctx.globalAlpha = 1;

  // Mini Hardware Switch
  const tx = rx + 336, ty = ry + 78, twBox = 212, thBox = 66;
  drawRoundRect(ctx, tx, ty, twBox, thBox, Math.min(22, feel.radius));
  ctx.fillStyle = dark ? palette.c3 : palette.c1;
  ctx.fill();
  ctx.strokeStyle = frameStroke;
  ctx.lineWidth = Math.max(1.5, feel.border * 0.75);
  ctx.stroke();

  // Switch Track (ON)
  drawRoundRect(ctx, tx + 18, ty + 15, 68, 36, Math.min(18, feel.radius + 4));
  ctx.fillStyle = palette.c2;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(tx + 68, ty + 33, 13, 0, Math.PI * 2);
  ctx.fillStyle = palette.c1;
  ctx.fill();

  // Switch Label
  ctx.fillStyle = dark ? palette.c1 : palette.c3;
  ctx.font = `700 14px ${sans}`;
  ctx.fillText('Engaged', tx + 102, ty + 31);
  ctx.fillStyle = muted;
  ctx.font = `600 10px ${mono}`;
  ctx.fillText('POL +1 · ON', tx + 102, ty + 47);

  ctx.fillStyle = muted;
  ctx.font = `500 12px ${mono}`;
  ctx.fillText(
    `R${feel.radius}px  ·  BORDER ${feel.border}px  ·  DEPTH ${feel.depth}px  ·  SPRING ${feel.springMs}ms`,
    rx + 28,
    ry + 178
  );

  // ---- Right Bottom Strip: Exact Hex + OKLCH Swatches + Runtime Budget ----
  const sy = 374, sh = 202;
  drawRoundRect(ctx, rx, sy, rw, sh, Math.min(24, feel.radius + 6));
  ctx.fillStyle = panelFill;
  ctx.fill();
  ctx.strokeStyle = frameStroke;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = muted;
  ctx.font = `600 11px ${mono}`;
  ctx.fillText(`PALETTE // ${palette.name.toUpperCase()}`, rx + 26, sy + 32);

  const swatches = [
    { role: 'C1 · PRIMARY', hex: palette.c1 },
    { role: 'C2 · ACCENT', hex: palette.c2 },
    { role: 'C3 · SURFACE', hex: palette.c3 }
  ];
  const cardGap = 14;
  const swW = (rw - 52 - cardGap * 2) / 3;
  swatches.forEach((sw, i) => {
    const sx = rx + 26 + i * (swW + cardGap);
    const cardY = sy + 48;
    drawRoundRect(ctx, sx, cardY, swW, 88, 12);
    ctx.fillStyle = dark ? 'rgba(0,0,0,0.28)' : 'rgba(15,23,42,0.04)';
    ctx.fill();
    ctx.strokeStyle = frameStroke;
    ctx.stroke();

    drawRoundRect(ctx, sx + 10, cardY + 10, 34, 68, 8);
    ctx.fillStyle = sw.hex;
    ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.12)';
    ctx.stroke();

    ctx.fillStyle = muted;
    ctx.font = `600 9px ${mono}`;
    ctx.fillText(sw.role, sx + 54, cardY + 26);

    ctx.fillStyle = ink;
    ctx.font = `700 13px ${mono}`;
    ctx.fillText(sw.hex.toUpperCase(), sx + 54, cardY + 48);

    ctx.fillStyle = muted;
    ctx.font = `500 9px ${mono}`;
    ctx.fillText(hexToOklchCss(sw.hex).replace('oklch(', '').replace(')', ''), sx + 54, cardY + 67);
  });

  // Honest Runtime Budget Pill
  const pillY = sy + 148;
  drawRoundRect(ctx, rx + 26, pillY, rw - 52, 36, 999);
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
  ctx.fill();
  ctx.strokeStyle = frameStroke;
  ctx.stroke();

  const budgetText = `${budget.kbGz} KB gz  ·  ${budget.webglContextsDom} WebGL DOM  ·  ${budget.contrastGrade} ${budget.contrastRatio}:1  ·  ${budget.rendererTag}`;
  ctx.fillStyle = ink;
  ctx.font = `600 12px ${mono}`;
  const btw = ctx.measureText(budgetText).width;
  ctx.fillText(budgetText, rx + (rw - btw) / 2, pillY + 22);

  return canvas.toDataURL('image/png');
}
