import React, { useEffect, useRef, useState } from 'react';
import {
  pointInPoly,
  safeInset,
  sampleArcChain,
  polylineToRibbon,
  getSymmetricCellKeys,
  type GridBuildResult,
  type GridCell
} from '../signals/gridEngine';
import type { GridState, PaletteSpec } from '../core/types';

interface Grid2DCanvasProps {
  grid: GridState;
  built: GridBuildResult;
  palette: PaletteSpec;
  dark: boolean;
  onChangeGrid: (updater: (prev: GridState) => GridState) => void;
  onPushUndo: () => void;
}

function gridToPx(x: number, y: number, sz: number): [number, number] {
  const pad = sz * 0.08;
  const sc = (sz - pad * 2) * 0.5;
  return [sz * 0.5 + x * sc, sz * 0.5 - y * sc];
}

function pxToGrid(px: number, py: number, sz: number): [number, number] {
  const pad = sz * 0.08;
  const sc = (sz - pad * 2) * 0.5;
  return [(px - sz * 0.5) / sc, (sz * 0.5 - py) / sc];
}

export const Grid2DCanvas: React.FC<Grid2DCanvasProps> = ({
  grid,
  built,
  palette,
  dark,
  onChangeGrid,
  onPushUndo
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hoverKeys, setHoverKeys] = useState<string[]>([]);
  const [hoverSnap, setHoverSnap] = useState<[number, number] | null>(null);
  const [activeArc, setActiveArc] = useState<[number, number][]>([]);

  const paintRef = useRef<{ active: boolean; mode: 'fill' | 'erase'; seen: Set<string> }>({
    active: false,
    mode: 'fill',
    seen: new Set()
  });

  // Clear active arc if tool switches away from 'arc'
  useEffect(() => {
    if (grid.tool !== 'arc' && activeArc.length) setActiveArc([]);
  }, [grid.tool, activeArc.length]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = cv.getBoundingClientRect();
    const sz = Math.max(200, Math.round(rect.width * dpr));
    if (cv.width !== sz || cv.height !== sz) {
      cv.width = sz;
      cv.height = sz;
    }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, sz, sz);

    const cs = getComputedStyle(document.body);
    const l1 = cs.getPropertyValue('--st-grid-line1').trim();
    const l2 = cs.getPropertyValue('--st-grid-line2').trim();

    for (const c of built.cells) {
      const grp = grid.filled[c.key];
      const hov = grid.tool === 'cells' && hoverKeys.includes(c.key);
      const pts = grp && grid.gap > 0.002 ? safeInset(c.pts, grid.gap * 0.55).pts : c.pts;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const [px, py] = gridToPx(pts[i][0], pts[i][1], sz);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      if (grp === 'A') {
        ctx.fillStyle = palette.c1;
        ctx.fill();
      } else if (grp === 'B') {
        ctx.fillStyle = palette.c2;
        ctx.fill();
      } else if (hov) {
        ctx.fillStyle = `${grid.activeGroup === 'B' ? palette.c2 : palette.c1}44`;
        ctx.fill();
      }
      ctx.strokeStyle = grp || hov ? (dark ? '#ffffff' : '#111318') : l1;
      ctx.lineWidth = grp || hov ? 1.2 * dpr : 0.85 * dpr;
      ctx.stroke();
    }

    if (grid.mode === 'dual' && built.guides.circles2.length) {
      const sc = (sz - sz * 0.16) * 0.5;
      ctx.save();
      ctx.strokeStyle = l2;
      ctx.lineWidth = 1.0 * dpr;
      ctx.setLineDash([4 * dpr, 4 * dpr]);
      for (const c2 of built.guides.circles2) {
        const [cx, cy] = gridToPx(c2.cx, c2.cy, sz);
        ctx.beginPath();
        ctx.arc(cx, cy, c2.r * sc, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Committed Arc Pen strokes
    for (const st of grid.arcStrokes) {
      const sampled = sampleArcChain(st.knots);
      const poly = st.fillMode === 'fill' && sampled.length >= 3 ? sampled : polylineToRibbon(sampled, st.width * 0.5);
      if (!poly) continue;
      ctx.beginPath();
      for (let i = 0; i < poly.length; i++) {
        const [px, py] = gridToPx(poly[i][0], poly[i][1], sz);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = st.group === 'B' ? palette.c2 : palette.c1;
      ctx.fill();
      ctx.strokeStyle = dark ? '#ffffff' : '#111318';
      ctx.lineWidth = 1.2 * dpr;
      ctx.stroke();
    }

    // Arc Pen smart snap points & live curve preview
    if (grid.tool === 'arc') {
      for (const sp of built.snapPoints) {
        const [px, py] = gridToPx(sp[0], sp[1], sz);
        ctx.beginPath();
        ctx.arc(px, py, 2.0 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = dark ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.28)';
        ctx.fill();
      }
      if (activeArc.length) {
        const preview = hoverSnap ? [...activeArc, hoverSnap] : activeArc;
        const sampled = sampleArcChain(preview);
        ctx.beginPath();
        for (let i = 0; i < sampled.length; i++) {
          const [px, py] = gridToPx(sampled[i][0], sampled[i][1], sz);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 2.4 * dpr;
        ctx.stroke();

        for (const k of activeArc) {
          const [px, py] = gridToPx(k[0], k[1], sz);
          ctx.beginPath();
          ctx.arc(px, py, 4.0 * dpr, 0, Math.PI * 2);
          ctx.fillStyle = '#f472b6';
          ctx.fill();
        }
      }
      if (hoverSnap) {
        const [px, py] = gridToPx(hoverSnap[0], hoverSnap[1], sz);
        ctx.beginPath();
        ctx.arc(px, py, 5.2 * dpr, 0, Math.PI * 2);
        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 1.7 * dpr;
        ctx.stroke();
      }
    }
  }, [built, grid, palette, dark, hoverKeys, hoverSnap, activeArc]);

  const coordsFromEvent = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const cv = canvasRef.current!;
    const rect = cv.getBoundingClientRect();
    const dpr = cv.width / rect.width;
    return pxToGrid((e.clientX - rect.left) * dpr, (e.clientY - rect.top) * dpr, cv.width);
  };

  const findCell = (gx: number, gy: number): GridCell | null => {
    for (let i = built.cells.length - 1; i >= 0; i--) {
      if (pointInPoly(gx, gy, built.cells[i].pts)) return built.cells[i];
    }
    return null;
  };

  const findSnap = (gx: number, gy: number): [number, number] => {
    let best: [number, number] = [gx, gy];
    let bestD = 0.14;
    for (const p of built.snapPoints) {
      const d = Math.hypot(p[0] - gx, p[1] - gy);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  };

  const commitArc = (knots: [number, number][]) => {
    if (knots.length < 2) {
      setActiveArc([]);
      return;
    }
    onPushUndo();
    onChangeGrid((prev) => ({
      ...prev,
      arcStrokes: [
        ...prev.arcStrokes,
        { group: prev.activeGroup, knots, width: prev.arcWidth, fillMode: prev.arcFillMode }
      ]
    }));
    setActiveArc([]);
  };

  const paintCell = (cell: GridCell | null) => {
    if (!cell) return;
    const keys = getSymmetricCellKeys(cell, built.cells, grid);
    const p = paintRef.current;
    const fresh = keys.filter((k) => !p.seen.has(k));
    if (!fresh.length) return;
    fresh.forEach((k) => p.seen.add(k));
    onChangeGrid((prev) => {
      const nextFilled = { ...prev.filled };
      for (const k of fresh) {
        if (p.mode === 'erase') delete nextFilled[k];
        else nextFilled[k] = prev.activeGroup;
      }
      return { ...prev, filled: nextFilled };
    });
  };

  return (
    <div
      className="relative w-full aspect-square rounded-2xl overflow-hidden touch-none"
      style={{ background: 'var(--st-grid-bg)', border: '1px solid var(--st-rim)' }}
    >
      <canvas
        ref={canvasRef}
        id="detent-grid-canvas"
        className="w-full h-full block cursor-crosshair"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          const [gx, gy] = coordsFromEvent(e);
          if (grid.tool === 'arc') {
            const pt = findSnap(gx, gy);
            if (activeArc.length >= 2 && Math.hypot(pt[0] - activeArc[0][0], pt[1] - activeArc[0][1]) < 0.04) {
              commitArc([...activeArc, [...activeArc[0]] as [number, number]]);
              return;
            }
            setActiveArc((prev) => [...prev, pt]);
            return;
          }
          const c = findCell(gx, gy);
          if (!c) return;
          onPushUndo();
          paintRef.current = {
            active: true,
            mode: e.button === 2 || grid.filled[c.key] === grid.activeGroup ? 'erase' : 'fill',
            seen: new Set()
          };
          e.currentTarget.setPointerCapture(e.pointerId);
          paintCell(c);
        }}
        onPointerMove={(e) => {
          const [gx, gy] = coordsFromEvent(e);
          if (grid.tool === 'arc') {
            setHoverSnap(findSnap(gx, gy));
            return;
          }
          const c = findCell(gx, gy);
          setHoverKeys(c ? getSymmetricCellKeys(c, built.cells, grid) : []);
          if (paintRef.current.active && c) paintCell(c);
        }}
        onPointerUp={(e) => {
          if (paintRef.current.active) {
            paintRef.current.active = false;
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerLeave={() => {
          setHoverKeys([]);
          setHoverSnap(null);
        }}
        onDoubleClick={() => {
          if (grid.tool === 'arc' && activeArc.length >= 2) commitArc(activeArc);
        }}
      />

      {grid.tool === 'arc' && activeArc.length >= 2 && (
        <button
          type="button"
          id="btn-finish-arc"
          onClick={() => commitArc(activeArc)}
          className="tactile absolute bottom-2 right-2 px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer"
          style={{ background: '#f472b6', color: '#090a0d' }}
        >
          Finish Arc ✓
        </button>
      )}
    </div>
  );
};
