import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import { useDetent } from '../core/store';
import { compileFinishToCssVars, computeRuntimeBudget } from '../core/finishes';
import { getContrastRatio } from '../core/palettes';
import type { AgentState, FeelTokens, FinishSpec, PaletteSpec, SavedSignal } from '../core/types';
import { LiveSignalGlyph } from './LiveSignalGlyph';

export interface KitViewportTransform {
  scale: number;
  x: number;
  y: number;
}

export interface UiKitStageProps {
  transform: KitViewportTransform;
  onChangeTransform: React.Dispatch<React.SetStateAction<KitViewportTransform>>;
  panMode: boolean;
  onResetView: () => void;
}

const STATE_CHIPS: Array<{ id: AgentState; label: string; promptCopy: string; statusLine: string }> = [
  { id: 'idle',      label: 'Idle',      promptCopy: 'Ask your signal anything…',                 statusLine: 'Standby · Ready for input' },
  { id: 'listening', label: 'Listening', promptCopy: 'Listening to intent capture…',              statusLine: 'Audio / input lock acquired' },
  { id: 'thinking',  label: 'Thinking',  promptCopy: 'Composing Base × Screen × Post recipe…',    statusLine: 'Reasoning · 288 finishes indexed' },
  { id: 'searching', label: 'Searching', promptCopy: 'Scanning WCAG contrast & token rails…',     statusLine: 'Verifying OKLCH gamut & density' },
  { id: 'streaming', label: 'Streaming', promptCopy: 'Emitting zero-WebGL CSS & SVG paths…',    statusLine: 'Streaming · 60 fps deterministic' },
  { id: 'success',   label: 'Done',      promptCopy: 'Specimen verified and locked to kit.',      statusLine: 'Complete · Contract passed' }
];

const FALLBACK_A = ['M12 3.5 L20.5 12 L12 20.5 L3.5 12 Z'];
const FALLBACK_B = ['M12 8.2 L15.8 12 L12 15.8 L8.2 12 Z'];

function pickReadableInk(bg: string, preferredA: string, preferredB: string): string {
  const candidates = [preferredA, preferredB, '#0a0c10', '#f8fafc'];
  let best = candidates[0];
  let bestRatio = -1;
  for (const cand of candidates) {
    const ratio = getContrastRatio(bg, cand);
    if (ratio > bestRatio) {
      bestRatio = ratio;
      best = cand;
    }
  }
  return best;
}

const RegistrationMarks: React.FC = () => (
  <>
    <span className="dt-reg-corner dt-reg-tl" aria-hidden="true">+</span>
    <span className="dt-reg-corner dt-reg-tr" aria-hidden="true">+</span>
    <span className="dt-reg-corner dt-reg-bl" aria-hidden="true">+</span>
    <span className="dt-reg-corner dt-reg-br" aria-hidden="true">+</span>
  </>
);

const SurfaceOverlays: React.FC = () => (
  <>
    <span className="dt-screen-clip" aria-hidden="true">
      <span className="dt-screen-layer" />
      <span className="dt-grain-tooth" />
      <span className="dt-aura-glow" />
      <span className="dt-led-spot" />
    </span>
    <span className="dt-post-layer" aria-hidden="true" />
  </>
);

function handlePointerGlow(e: React.PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const x = ((e.clientX - rect.left) / rect.width) * 100;
  const y = ((e.clientY - rect.top) / rect.height) * 100;
  el.style.setProperty('--mx', `${x.toFixed(1)}%`);
  el.style.setProperty('--my', `${y.toFixed(1)}%`);
}

function drawScreenOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  finish: FinishSpec,
  palette: PaletteSpec,
  time: number
) {
  const density = finish.params.density;
  if (finish.screen === 'halftone' || finish.screen === 'riso') {
    const step = Math.max(7, Math.round(18 - density * 0.12));
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate((30 * Math.PI) / 180);
    const diag = Math.hypot(w, h) * 0.65;
    ctx.globalAlpha = finish.screen === 'riso' ? 0.24 : 0.16;
    ctx.fillStyle = palette.c2;
    for (let y = -diag; y < diag; y += step) {
      for (let x = -diag; x < diag; x += step) {
        const pulse = 1.2 + Math.sin((x + y) * 0.04 + time * 1.4) * 0.35;
        ctx.beginPath();
        ctx.arc(x, y, pulse, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (finish.screen === 'riso') {
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = palette.c1;
      for (let y = -diag + 2; y < diag; y += step) {
        for (let x = -diag + 3; x < diag; x += step) {
          ctx.beginPath();
          ctx.arc(x, y, 1.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  } else if (finish.screen === 'bayer') {
    const cell = Math.max(4, Math.round(12 - density * 0.08));
    const bayer4 = [
      [0, 8, 2, 10],
      [12, 4, 14, 6],
      [3, 11, 1, 9],
      [15, 7, 13, 5]
    ];
    ctx.save();
    ctx.fillStyle = palette.c2;
    ctx.globalAlpha = 0.16;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const thr = bayer4[(Math.floor(y / cell)) & 3][(Math.floor(x / cell)) & 3] / 16;
        const grad = 0.5 + 0.35 * Math.sin(x * 0.03 + time * 0.8) * Math.cos(y * 0.03);
        if (thr < grad * 0.45) {
          ctx.fillRect(x, y, cell - 1, cell - 1);
        }
      }
    }
    ctx.restore();
  } else if (finish.screen === 'bluenoise') {
    ctx.save();
    ctx.fillStyle = palette.c1;
    ctx.globalAlpha = 0.11;
    for (let i = 0; i < 160; i++) {
      const px = ((i * 73.13 + Math.sin(i * 1.7) * 40) % w + w) % w;
      const py = ((i * 41.77 + Math.cos(i * 2.3) * 35) % h + h) % h;
      ctx.fillRect(px, py, 1.3, 1.3);
    }
    ctx.restore();
  } else if (finish.screen === 'engrave') {
    const gap = Math.max(4, Math.round(10 - density * 0.06));
    ctx.save();
    ctx.strokeStyle = palette.c2;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 0.9;
    for (let y = 2; y < h; y += gap) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();
  } else if (finish.screen === 'hatch') {
    const gap = Math.max(7, Math.round(18 - density * 0.11));
    ctx.save();
    ctx.strokeStyle = palette.c2;
    ctx.globalAlpha = 0.15;
    ctx.lineWidth = 0.85;
    for (let i = -h; i < w + h; i += gap) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + h, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
    ctx.restore();
  }
}

interface LiveSignalCanvasProps {
  signal: SavedSignal;
  finish: FinishSpec;
  palette: PaletteSpec;
  feel: FeelTokens;
  agentState: AgentState;
}

const LiveSignalCanvas: React.FC<LiveSignalCanvasProps> = ({
  signal,
  finish,
  palette,
  feel,
  agentState
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pathsA = useMemo(() => {
    const raw = signal.glyphPathsA.length ? signal.glyphPathsA : FALLBACK_A;
    return raw.map((d) => {
      try {
        return new Path2D(d);
      } catch {
        return null;
      }
    }).filter((p): p is Path2D => p !== null);
  }, [signal.glyphPathsA]);

  const pathsB = useMemo(() => {
    const raw = signal.glyphPathsB.length ? signal.glyphPathsB : FALLBACK_B;
    return raw.map((d) => {
      try {
        return new Path2D(d);
      } catch {
        return null;
      }
    }).filter((p): p is Path2D => p !== null);
  }, [signal.glyphPathsB]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Offscreen mask canvas for accurate LED matrix rasterization of the active Signal glyph
    const maskCanvas = document.createElement('canvas');
    const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let rafId = 0;
    let startTime = performance.now();

    const drawFrame = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(120, Math.round(rect.width));
      const cssH = Math.max(96, Math.round(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);

      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const t = reducedMotion ? 0.65 : (now - startTime) * 0.001;

      // Background cavity gradient inside display window
      const bgGrad = ctx.createRadialGradient(cssW * 0.5, cssH * 0.48, 8, cssW * 0.5, cssH * 0.5, Math.max(cssW, cssH) * 0.68);
      bgGrad.addColorStop(0, palette.c3);
      bgGrad.addColorStop(1, '#06070a');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cssW, cssH);

      // Compute kinetic transform driven by kitAgentState
      let rot = 0;
      let scale = 1;
      let ox = 0;
      let oy = 0;
      if (agentState === 'idle') {
        oy = Math.sin(t * 1.4) * 2.5;
        rot = Math.sin(t * 0.7) * 0.06;
      } else if (agentState === 'listening') {
        scale = 1 + Math.sin(t * 4.2) * 0.1;
      } else if (agentState === 'thinking') {
        rot = t * 2.3;
        scale = 0.96 + Math.sin(t * 3.0) * 0.05;
      } else if (agentState === 'searching') {
        ox = Math.sin(t * 2.8) * (cssW * 0.16);
      } else if (agentState === 'streaming') {
        rot = Math.sin(t * 3.5) * 0.18;
        scale = 1.02 + Math.sin(t * 6.5) * 0.06;
      } else if (agentState === 'success') {
        scale = 1.04;
      }

      const cx = cssW / 2 + ox;
      const cy = cssH / 2 + oy;
      const glyphFit = (Math.min(cssW, cssH) * 0.64) / 24;

      if (finish.screen === 'led' && maskCtx) {
        const pitch = Math.max(6, feel.ledPitch + 1);
        const cols = Math.floor(cssW / pitch);
        const rows = Math.floor(cssH / pitch);
        const offX = (cssW - cols * pitch) / 2 + pitch / 2;
        const offY = (cssH - rows * pitch) / 2 + pitch / 2;

        if (maskCanvas.width !== cols || maskCanvas.height !== rows) {
          maskCanvas.width = Math.max(1, cols);
          maskCanvas.height = Math.max(1, rows);
        }

        // Rasterize glyph paths into tiny LED resolution mask
        maskCtx.clearRect(0, 0, cols, rows);
        maskCtx.save();
        maskCtx.translate((cx / cssW) * cols, (cy / cssH) * rows);
        maskCtx.rotate(rot);
        const mScale = ((Math.min(cols, rows) * 0.72) / 24) * scale;
        maskCtx.scale(mScale, mScale);
        maskCtx.translate(-12, -12);

        maskCtx.fillStyle = '#ff0000'; // R channel = group A
        for (const p of pathsA) maskCtx.fill(p);
        maskCtx.fillStyle = '#00ff00'; // G channel = group B
        for (const p of pathsB) maskCtx.fill(p);
        maskCtx.restore();

        const data = maskCtx.getImageData(0, 0, cols, rows).data;
        const dotR = Math.max(1.4, pitch * 0.31);

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const idx = (r * cols + c) * 4;
            const hitA = data[idx] > 40;
            const hitB = data[idx + 1] > 40;
            const px = offX + c * pitch;
            const py = offY + r * pitch;

            // Ambient LED wave depending on agent state
            const wave =
              agentState === 'streaming'
                ? 0.5 + 0.5 * Math.sin(c * 0.55 - t * 6.5 + r * 0.3)
                : agentState === 'searching'
                  ? Math.max(0, 1 - Math.abs(c / cols - (0.5 + 0.42 * Math.sin(t * 2.8))) * 5.2)
                  : agentState === 'listening'
                    ? 0.5 + 0.5 * Math.sin(Math.hypot(c - cols / 2, r - rows / 2) * 0.65 - t * 4.2)
                    : 0.25 + 0.25 * Math.sin(c * 0.25 + r * 0.2 + t * 1.8);

            if (agentState === 'success' && hitA) {
              ctx.fillStyle = '#10b981';
              ctx.shadowColor = '#10b981';
              ctx.shadowBlur = finish.post === 'phosphor' ? 9 : 4;
              ctx.beginPath();
              ctx.arc(px, py, dotR * 1.12, 0, Math.PI * 2);
              ctx.fill();
              ctx.shadowBlur = 0;
            } else if (hitB) {
              ctx.fillStyle = palette.c2;
              ctx.shadowColor = palette.c2;
              ctx.shadowBlur = finish.post === 'phosphor' ? 10 : 5;
              ctx.beginPath();
              ctx.arc(px, py, dotR * 1.14, 0, Math.PI * 2);
              ctx.fill();
              ctx.shadowBlur = 0;
            } else if (hitA) {
              ctx.fillStyle = palette.c1;
              ctx.shadowColor = finish.post === 'phosphor' ? palette.c1 : palette.c2;
              ctx.shadowBlur = finish.post === 'phosphor' ? 7 : 2;
              ctx.beginPath();
              ctx.arc(px, py, dotR * 1.02, 0, Math.PI * 2);
              ctx.fill();
              ctx.shadowBlur = 0;
            } else {
              // Unlit or ambient carrier dot
              ctx.fillStyle = wave > 0.72 && agentState !== 'idle' ? palette.c2 : palette.c1;
              ctx.globalAlpha = agentState === 'idle' ? 0.08 + wave * 0.06 : 0.07 + wave * 0.28;
              ctx.beginPath();
              ctx.arc(px, py, dotR * (wave > 0.8 ? 0.88 : 0.68), 0, Math.PI * 2);
              ctx.fill();
              ctx.globalAlpha = 1;
            }
          }
        }
      } else {
        // Non-LED mode: live screen texture + vector Signal glyph + finish micro-layer
        drawScreenOverlay(ctx, cssW, cssH, finish, palette, t);

        // Subtle aura glow ring for aura/phosphor/bleed
        if (finish.base === 'aura' || finish.post === 'bleed' || finish.post === 'phosphor' || agentState === 'listening') {
          const haloR = Math.min(cssW, cssH) * (agentState === 'listening' ? 0.34 + Math.sin(t * 4.2) * 0.08 : 0.38);
          const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, haloR * 1.45);
          halo.addColorStop(0, `${palette.c2}55`);
          halo.addColorStop(1, 'transparent');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(cx, cy, haloR * 1.45, 0, Math.PI * 2);
          ctx.fill();
        }

        // Listening expanding sonar ring
        if (agentState === 'listening') {
          const phase = (t * 0.9) % 1;
          ctx.save();
          ctx.strokeStyle = palette.c2;
          ctx.globalAlpha = (1 - phase) * 0.7;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(cx, cy, 24 + phase * Math.min(cssW, cssH) * 0.36, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Hard offset shadow plate for editorial/toon graphic pop
        if (finish.base === 'editorial' || finish.base === 'toon') {
          ctx.save();
          ctx.translate(cx + 4, cy + 4);
          ctx.rotate(rot);
          ctx.scale(glyphFit * scale, glyphFit * scale);
          ctx.translate(-12, -12);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
          for (const p of pathsA) ctx.fill(p);
          for (const p of pathsB) ctx.fill(p);
          ctx.restore();
        }

        // Draw actual custom Signal paths
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.scale(glyphFit * scale, glyphFit * scale);
        ctx.translate(-12, -12);

        if (finish.post === 'phosphor' || finish.post === 'bleed') {
          ctx.shadowColor = palette.c2;
          ctx.shadowBlur = finish.post === 'phosphor' ? 14 : 9;
        }

        if (finish.base === 'wire') {
          ctx.fillStyle = `${palette.c2}22`;
          ctx.strokeStyle = palette.c1;
          ctx.lineWidth = 0.55;
          for (const p of pathsA) {
            ctx.fill(p);
            ctx.stroke(p);
          }
          ctx.fillStyle = `${palette.c2}44`;
          ctx.strokeStyle = palette.c2;
          ctx.lineWidth = 0.65;
          for (const p of pathsB) {
            ctx.fill(p);
            ctx.stroke(p);
          }
        } else if (agentState === 'streaming') {
          ctx.fillStyle = `${palette.c1}26`;
          ctx.strokeStyle = palette.c1;
          ctx.lineWidth = 0.72;
          ctx.setLineDash([2.2, 1.4]);
          ctx.lineDashOffset = -t * 9;
          for (const p of pathsA) {
            ctx.fill(p);
            ctx.stroke(p);
          }
          ctx.strokeStyle = palette.c2;
          ctx.lineDashOffset = t * 9;
          for (const p of pathsB) {
            ctx.stroke(p);
          }
          ctx.setLineDash([]);
        } else {
          ctx.fillStyle = agentState === 'success' ? '#10b981' : palette.c1;
          for (const p of pathsA) ctx.fill(p);
          ctx.fillStyle = agentState === 'success' ? '#d1fae5' : palette.c2;
          for (const p of pathsB) ctx.fill(p);
        }
        ctx.restore();

        // Searching laser sweep hairline
        if (agentState === 'searching') {
          const sx = cssW * (0.5 + 0.34 * Math.sin(t * 2.8));
          const grad = ctx.createLinearGradient(sx, 0, sx, cssH);
          grad.addColorStop(0, 'transparent');
          grad.addColorStop(0.5, palette.c2);
          grad.addColorStop(1, 'transparent');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(sx, 14);
          ctx.lineTo(sx, cssH - 14);
          ctx.stroke();
        }
      }

      // Subtle CRT scanlines on post=scanline
      if (finish.post === 'scanline') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
        for (let y = 0; y < cssH; y += 3) {
          ctx.fillRect(0, y, cssW, 1);
        }
      }

      // Tiny HUD coordinate ticks inside the display window
      ctx.save();
      ctx.fillStyle = palette.c1;
      ctx.globalAlpha = 0.45;
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(agentState.toUpperCase(), 10, 16);
      const specTag = `${finish.base.slice(0, 3).toUpperCase()}/${finish.screen.slice(0, 3).toUpperCase()}`;
      const tw = ctx.measureText(specTag).width;
      ctx.fillText(specTag, cssW - tw - 10, 16);
      if (finish.post === 'register' || finish.base === 'wire') {
        ctx.strokeStyle = palette.c2;
        ctx.lineWidth = 1;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.moveTo(10, cssH - 10); ctx.lineTo(18, cssH - 10);
        ctx.moveTo(10, cssH - 10); ctx.lineTo(10, cssH - 18);
        ctx.moveTo(cssW - 10, cssH - 10); ctx.lineTo(cssW - 18, cssH - 10);
        ctx.moveTo(cssW - 10, cssH - 10); ctx.lineTo(cssW - 10, cssH - 18);
        ctx.stroke();
      }
      ctx.restore();

      if (!reducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [agentState, feel.ledPitch, finish, palette, pathsA, pathsB]);

  return <canvas ref={canvasRef} aria-label={`Live signal preview (${agentState})`} />;
};

export const UiKitStage: React.FC<UiKitStageProps> = ({
  transform,
  onChangeTransform,
  panMode,
  onResetView
}) => {
  const {
    panelOpen,
    finish,
    palette,
    feel,
    kitElement,
    btnLabel,
    cardTitle,
    cardSub,
    kitAgentState,
    setKitAgentState,
    activeSignal
  } = useDetent();

  const [switchOn, setSwitchOn] = useState(true);
  const [flowRunning, setFlowRunning] = useState(false);
  const [promptDraft, setPromptDraft] = useState('');
  const [isPanning, setIsPanning] = useState(false);
  const [isWheeling, setIsWheeling] = useState(false);
  const timersRef = useRef<number[]>([]);
  const stageRef = useRef<HTMLElement | null>(null);
  const cardWrapRef = useRef<HTMLDivElement | null>(null);
  const wheelTimerRef = useRef<number | null>(null);
  const panStateRef = useRef<{
    active: boolean;
    lastX: number;
    lastY: number;
    pointers: Map<number, { x: number; y: number }>;
    lastPinchDist: number;
    lastPinchMidX: number;
    lastPinchMidY: number;
  }>({
    active: false,
    lastX: 0,
    lastY: 0,
    pointers: new Map(),
    lastPinchDist: 0,
    lastPinchMidX: 0,
    lastPinchMidY: 0
  });

  // Non-passive wheel listener for cursor-anchored zoom & trackpad pinch/2-finger pan
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setIsWheeling(true);
      if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = window.setTimeout(() => setIsWheeling(false), 120);

      // Trackpad 2-finger pan (horizontal delta present) or Shift+wheel
      if (!e.ctrlKey && (e.shiftKey || (Math.abs(e.deltaX) > 2 && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.45))) {
        onChangeTransform((prev) => ({
          ...prev,
          x: Math.max(-900, Math.min(900, prev.x - e.deltaX)),
          y: Math.max(-700, Math.min(700, prev.y - e.deltaY))
        }));
        return;
      }

      // Zoom around pointer relative to viewport center
      const rect = el.getBoundingClientRect();
      const padLeft = window.innerWidth >= 1024 && panelOpen ? 326 : 24;
      const cx = rect.left + padLeft + (rect.width - padLeft - 24) * 0.5;
      const cy = rect.top + 68 + (rect.height - 68 - 86) * 0.5;
      const ox = e.clientX - cx;
      const oy = e.clientY - cy;

      const factor = e.ctrlKey ? Math.exp(-e.deltaY * 0.0085) : Math.exp(-e.deltaY * 0.0014);
      onChangeTransform((prev) => {
        const nextScale = Math.max(0.35, Math.min(2.5, prev.scale * factor));
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: Math.max(-900, Math.min(900, ox - (ox - prev.x) * ratio)),
          y: Math.max(-700, Math.min(700, oy - (oy - prev.y) * ratio))
        };
      });
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('contextmenu', onContextMenu);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('contextmenu', onContextMenu);
      if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
    };
  }, [onChangeTransform, panelOpen]);

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const ps = panStateRef.current;
      ps.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (ps.pointers.size === 2) {
        const pts = Array.from(ps.pointers.values());
        ps.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        ps.lastPinchMidX = (pts[0].x + pts[1].x) * 0.5;
        ps.lastPinchMidY = (pts[0].y + pts[1].y) * 0.5;
        ps.active = true;
        setIsPanning(true);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isInteractiveChild = Boolean(
        target?.closest('button, input, textarea, select, [role="switch"], .dt-btn, .dt-toggle, .dt-prompt, .dt-card')
      );

      const shouldPan =
        e.button === 1 ||
        e.button === 2 ||
        (e.button === 0 && (panMode || e.shiftKey || !isInteractiveChild));

      if (!shouldPan) return;

      e.preventDefault();
      ps.active = true;
      ps.lastX = e.clientX;
      ps.lastY = e.clientY;
      setIsPanning(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
    },
    [panMode]
  );

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const ps = panStateRef.current;
      if (ps.pointers.has(e.pointerId)) {
        ps.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (ps.pointers.size >= 2) {
        const pts = Array.from(ps.pointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        const dx = midX - ps.lastPinchMidX;
        const dy = midY - ps.lastPinchMidY;
        const ratio = ps.lastPinchDist > 4 && dist > 4 ? dist / ps.lastPinchDist : 1;
        ps.lastPinchDist = dist;
        ps.lastPinchMidX = midX;
        ps.lastPinchMidY = midY;
        onChangeTransform((prev) => ({
          scale: Math.max(0.35, Math.min(2.5, prev.scale * ratio)),
          x: Math.max(-900, Math.min(900, prev.x + dx)),
          y: Math.max(-700, Math.min(700, prev.y + dy))
        }));
        return;
      }

      if (!ps.active) return;
      const dx = e.clientX - ps.lastX;
      const dy = e.clientY - ps.lastY;
      ps.lastX = e.clientX;
      ps.lastY = e.clientY;
      onChangeTransform((prev) => ({
        ...prev,
        x: Math.max(-900, Math.min(900, prev.x + dx)),
        y: Math.max(-700, Math.min(700, prev.y + dy))
      }));
    },
    [onChangeTransform]
  );

  const handleStagePointerUp = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const ps = panStateRef.current;
    ps.pointers.delete(e.pointerId);
    if (ps.pointers.size < 2) ps.lastPinchDist = 0;
    if (ps.pointers.size === 0 && ps.active) {
      ps.active = false;
      setIsPanning(false);
    }
  }, []);

  const handleStageDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, input, textarea, [role="switch"], .dt-btn, .dt-toggle, .dt-prompt, .dt-card')) {
        return;
      }
      onResetView();
    },
    [onResetView]
  );

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const budget = useMemo(() => computeRuntimeBudget(finish, palette), [finish, palette]);

  const stageVars = useMemo(() => {
    const baseVars = compileFinishToCssVars(finish, palette, feel);
    return {
      ...baseVars,
      '--g-on-c1': pickReadableInk(palette.c1, palette.c3, '#0a0c10'),
      '--g-on-c2': pickReadableInk(palette.c2, palette.c3, palette.c1),
      '--g-on-c3': pickReadableInk(palette.c3, palette.c1, '#f8fafc')
    } as React.CSSProperties;
  }, [finish, palette, feel]);

  const activeChipMeta = STATE_CHIPS.find((c) => c.id === kitAgentState) || STATE_CHIPS[0];

  // Action button click cycle: idle -> thinking -> streaming -> success -> idle
  const handleButtonClick = useCallback(() => {
    clearTimers();
    setFlowRunning(false);
    const seq: Array<{ state: AgentState; delay: number }> = [
      { state: 'thinking', delay: 0 },
      { state: 'streaming', delay: 900 },
      { state: 'success', delay: 1900 },
      { state: 'idle', delay: 3250 }
    ];
    for (const step of seq) {
      const id = window.setTimeout(() => setKitAgentState(step.state), step.delay);
      timersRef.current.push(id);
    }
  }, [clearTimers, setKitAgentState]);

  // 6-State AI Signal Bar auto-flow
  const handleRunFlow = useCallback(() => {
    if (flowRunning) {
      clearTimers();
      setFlowRunning(false);
      setKitAgentState('idle');
      return;
    }
    clearTimers();
    setFlowRunning(true);
    const seq: Array<{ state: AgentState; delay: number }> = [
      { state: 'listening', delay: 0 },
      { state: 'thinking', delay: 850 },
      { state: 'searching', delay: 1950 },
      { state: 'streaming', delay: 3100 },
      { state: 'success', delay: 4450 },
      { state: 'idle', delay: 5900 }
    ];
    for (const step of seq) {
      const id = window.setTimeout(() => {
        setKitAgentState(step.state);
        if (step.state === 'idle') setFlowRunning(false);
      }, step.delay);
      timersRef.current.push(id);
    }
  }, [clearTimers, flowRunning, setKitAgentState]);

  const handleSelectChip = useCallback((state: AgentState) => {
    clearTimers();
    setFlowRunning(false);
    setKitAgentState(state);
  }, [clearTimers, setKitAgentState]);

  // Smooth 3D cursor tilt on graphic card
  const handleCardPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    handlePointerGlow(e);
    const wrap = cardWrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    wrap.classList.add('is-tilting');
    wrap.style.setProperty('--rx', `${(nx * 14).toFixed(2)}deg`);
    wrap.style.setProperty('--ry', `${(-ny * 12).toFixed(2)}deg`);
  }, []);

  const handleCardPointerLeave = useCallback(() => {
    const wrap = cardWrapRef.current;
    if (!wrap) return;
    wrap.classList.remove('is-tilting');
    wrap.style.setProperty('--rx', '0deg');
    wrap.style.setProperty('--ry', '0deg');
  }, []);

  const renderButton = (hero = false) => (
    <div className={`dt-btn-wrap ${hero ? 'is-solo' : ''}`}>
      <RegistrationMarks />
      <button
        type="button"
        className={`dt-btn dt-interactive ${hero ? 'is-hero' : ''}`}
        data-state={kitAgentState}
        onPointerMove={handlePointerGlow}
        onClick={handleButtonClick}
      >
        <SurfaceOverlays />
        <span className="dt-btn-content">
          <LiveSignalGlyph
            signal={activeSignal}
            finish={finish}
            palette={palette}
            agentState={kitAgentState}
            size={hero ? 24 : 20}
          />
          <span>{kitAgentState === 'success' ? 'Signal Live' : btnLabel || 'Deploy Signal'}</span>
        </span>
        <span className="dt-btn-badge">{kitAgentState === 'success' ? 'OK' : kitAgentState}</span>
      </button>
    </div>
  );

  const renderToggle = (hero = false) => (
    <div className="dt-toggle-wrap">
      <RegistrationMarks />
      <button
        type="button"
        role="switch"
        aria-checked={switchOn}
        className={`dt-toggle dt-interactive ${hero ? 'is-hero' : ''}`}
        onPointerMove={handlePointerGlow}
        onClick={() => setSwitchOn((v) => !v)}
      >
        <SurfaceOverlays />
        <span className="dt-toggle-track">
          <span className="dt-toggle-mark dt-toggle-mark-on">I</span>
          <span className="dt-toggle-mark">O</span>
          <span className="dt-toggle-thumb">
            <span className="dt-toggle-grip" />
          </span>
        </span>
        <span className="dt-toggle-meta">
          <span className="dt-toggle-title">
            <span className={`dt-led-pip ${switchOn ? 'is-on' : ''}`} />
            {switchOn ? 'Engaged' : 'Standby'}
          </span>
          <span className="dt-toggle-sub">
            {switchOn ? 'POL +1 · ACTIVE' : 'POL 0 · ARMED'}
          </span>
        </span>
      </button>
    </div>
  );

  const renderCard = (hero = false) => (
    <div className="dt-card-perspective">
      <div
        ref={cardWrapRef}
        className={`dt-card-wrap ${hero ? 'is-hero' : ''}`}
        onPointerMove={handleCardPointerMove}
        onPointerLeave={handleCardPointerLeave}
      >
        <RegistrationMarks />
        <article className={`dt-card dt-surface dt-interactive ${hero ? 'is-hero' : ''}`}>
          <SurfaceOverlays />
          <div className="dt-card-eyebrow">
            <span>SPECIMEN // 01</span>
            <span className="dt-card-pill">
              <span className="dt-led-pip is-on" />
              {finish.base} · {finish.screen} · {finish.post}
            </span>
          </div>

          <div className="dt-card-screen">
            <LiveSignalCanvas
              signal={activeSignal}
              finish={finish}
              palette={palette}
              feel={feel}
              agentState={kitAgentState}
            />
            <span className="dt-card-glare" aria-hidden="true" />
          </div>

          <div className="dt-card-body">
            <div>
              <h2 className="dt-card-title">{cardTitle || 'DETENT 01'}</h2>
              <p className="dt-card-sub">{cardSub || 'Graphic UI System'}</p>
            </div>
            <div className="dt-card-swatches" aria-label="Active palette swatches">
              <span className="dt-card-swatch" style={{ background: palette.c1 }} title={palette.c1} />
              <span className="dt-card-swatch" style={{ background: palette.c2 }} title={palette.c2} />
              <span className="dt-card-swatch" style={{ background: palette.c3 }} title={palette.c3} />
            </div>
          </div>

          <div className="dt-card-footer">
            <span>{activeSignal.name}</span>
            <span>{budget.contrastGrade} {budget.contrastRatio}:1 · 0 WEBGL</span>
          </div>
        </article>
      </div>
    </div>
  );

  const renderPrompt = (hero = false) => (
    <div className="dt-prompt-wrap">
      <RegistrationMarks />
      <div
        className={`dt-prompt dt-surface dt-interactive ${hero ? 'is-hero' : ''}`}
        data-state={kitAgentState}
        onPointerMove={handlePointerGlow}
      >
        <SurfaceOverlays />
        <div className="dt-prompt-bar">
          <div className="dt-prompt-glyph-box">
            <LiveSignalGlyph
              signal={activeSignal}
              finish={finish}
              palette={palette}
              agentState={kitAgentState}
              size={20}
            />
          </div>
          <input
            type="text"
            className="dt-prompt-input"
            value={promptDraft}
            onChange={(e) => setPromptDraft(e.target.value)}
            placeholder={activeChipMeta.promptCopy}
            aria-label="Agent signal command"
          />
          <button
            type="button"
            className="dt-prompt-run"
            onClick={handleRunFlow}
          >
            {flowRunning ? <Square size={10} fill="currentColor" /> : <Play size={10} fill="currentColor" />}
            <span>{flowRunning ? 'Stop' : 'Run Flow'}</span>
          </button>
        </div>

        <div className="dt-prompt-progress" aria-hidden="true">
          <div className="dt-prompt-progress-fill" />
        </div>

        <div className="dt-prompt-status-line">
          <span>{activeChipMeta.statusLine}</span>
          <span>{activeChipMeta.label.toUpperCase()}</span>
        </div>

        <div className="dt-state-chips" role="group" aria-label="Agent states">
          {STATE_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              data-chip={chip.id}
              className={`dt-state-chip ${kitAgentState === chip.id ? 'is-active' : ''}`}
              onClick={() => handleSelectChip(chip.id)}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  const stageClasses = [
    panelOpen ? 'has-panel' : '',
    panMode ? 'is-hand-mode' : '',
    isPanning ? 'is-panning' : '',
    isWheeling ? 'is-wheeling' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section
      ref={stageRef}
      id="kit-stage"
      className={stageClasses || undefined}
      data-base={finish.base}
      data-screen={finish.screen}
      data-post={finish.post}
      style={stageVars}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerUp}
      onDoubleClick={handleStageDoubleClick}
      aria-label="Detent UI Kit Stage"
    >
      {/* Subtle architectural stage crop marks when post=register */}
      <div className="dt-stage-crosshairs" aria-hidden="true">
        <span style={{ top: 0, left: 0 }}>+</span>
        <span style={{ top: 0, right: 0 }}>+</span>
        <span style={{ bottom: 0, left: 0 }}>+</span>
        <span style={{ bottom: 0, right: 0 }}>+</span>
      </div>

      <div
        className="dt-stage-viewport"
        style={{
          transform: `translate3d(${transform.x.toFixed(1)}px, ${transform.y.toFixed(1)}px, 0) scale(${transform.scale.toFixed(4)})`
        }}
      >
        {kitElement === 'kit' && (
          <div className="dt-harmony-grid">
            <div className="dt-harmony-left">
              <div className="dt-controls-row">
                {renderButton(false)}
                {renderToggle(false)}
              </div>
              {renderPrompt(false)}
            </div>
            {renderCard(false)}
          </div>
        )}

        {kitElement === 'button' && (
          <div className="dt-solo-wrap">
            {renderButton(true)}
            <div className="dt-solo-meta">
              Click button to step idle → thinking → streaming → done
            </div>
          </div>
        )}

        {kitElement === 'toggle' && (
          <div className="dt-solo-wrap">
            {renderToggle(true)}
            <div className="dt-solo-meta">
              {switchOn ? 'Detent Engaged · Polarity +1' : 'Detent Standby · Polarity 0'} · Spring {feel.springMs}ms
            </div>
          </div>
        )}

        {kitElement === 'card' && (
          <div className="dt-solo-wrap">
            {renderCard(true)}
            <div className="dt-solo-meta">
              Move cursor over card for 3D tilt · {finish.screen === 'led' ? 'LED matrix rasterizer' : 'Live vector glyph'}
            </div>
          </div>
        )}

        {kitElement === 'prompt' && (
          <div className="dt-solo-wrap">
            {renderPrompt(true)}
            <div className="dt-solo-meta">
              6-State Agent Signal Contract · {activeSignal.name}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
