import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { PaletteSpec, PixelLayout, PixelPadState } from '../core/types';
import { pointInPoly, safeInset } from '../signals/gridEngine';
import {
  buildPixelGridCells,
  getSymmetricGridCellKeys,
  getSymmetricPixelCoords,
  type PixelGridCell
} from '../signals/shapeBuilders';

interface PixelPadCanvasProps {
  pad: PixelPadState;
  palette: PaletteSpec;
  onPushUndo: () => void;
  onChangePad: React.Dispatch<React.SetStateAction<PixelPadState>>;
}

function ptsToSvgPolygon(pts: [number, number][]): string {
  return pts.map(([x, y]) => `${x.toFixed(3)},${(-y).toFixed(3)}`).join(' ');
}

export const PixelPadCanvas: React.FC<PixelPadCanvasProps> = ({
  pad,
  palette,
  onPushUndo,
  onChangePad
}) => {
  const layout: PixelLayout = pad.layout ?? 'square';
  const isEraseTool = (pad.tool ?? 'draw') === 'erase';

  const boxRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const paintModeRef = useRef<'paint' | 'erase' | null>(null);
  const lastCellRef = useRef<string | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);

  // Precompute polygon cells + inset display polygons for Hex / Tri / Polar layouts
  const polyCells = useMemo(() => {
    if (layout === 'square') return [];
    const raw = buildPixelGridCells(layout, pad.size);
    const visualInset = layout === 'polar' ? 0.015 : layout === 'tri' ? 0.016 : 0.018;
    return raw.map((cell) => ({
      ...cell,
      drawPts: safeInset(cell.pts, visualInset).pts
    }));
  }, [layout, pad.size]);

  const hitTestSquareCell = useCallback(
    (clientX: number, clientY: number): [number, number] | null => {
      const el = boxRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const padInset = 8;
      const innerW = Math.max(1, rect.width - padInset * 2);
      const innerH = Math.max(1, rect.height - padInset * 2);
      const nx = (clientX - rect.left - padInset) / innerW;
      const ny = (clientY - rect.top - padInset) / innerH;
      if (nx < 0 || nx >= 1 || ny < 0 || ny >= 1) return null;
      const c = Math.min(pad.size - 1, Math.max(0, Math.floor(nx * pad.size)));
      const r = Math.min(pad.size - 1, Math.max(0, Math.floor(ny * pad.size)));
      return [r, c];
    },
    [pad.size]
  );

  const hitTestPolyCell = useCallback(
    (clientX: number, clientY: number): PixelGridCell | null => {
      const svg = svgRef.current;
      if (!svg || polyCells.length === 0) return null;
      const rect = svg.getBoundingClientRect();
      const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = -(((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
      for (let i = 0; i < polyCells.length; i++) {
        if (pointInPoly(nx, ny, polyCells[i].pts)) return polyCells[i];
      }
      // Small nearest-center forgiveness if pointer lands right on a thin gap
      let best: PixelGridCell | null = null;
      let bestD2 = 0.14 * 0.14;
      for (let i = 0; i < polyCells.length; i++) {
        const dx = polyCells[i].center[0] - nx;
        const dy = polyCells[i].center[1] - ny;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = polyCells[i];
        }
      }
      return best;
    },
    [polyCells]
  );

  const applySquareCell = useCallback(
    (r: number, c: number, mode: 'paint' | 'erase') => {
      const k = `${r}:${c}`;
      if (lastCellRef.current === k) return;
      lastCellRef.current = k;
      const coords = getSymmetricPixelCoords(r, c, pad.size, pad.symmetry);
      onChangePad((prev) => {
        const next = { ...prev.cells };
        for (const [sr, sc] of coords) {
          const sk = `${sr}:${sc}`;
          if (mode === 'erase') {
            delete next[sk];
          } else {
            next[sk] = prev.activeGroup;
          }
        }
        return { ...prev, cells: next };
      });
    },
    [pad.size, pad.symmetry, onChangePad]
  );

  const applyPolyCell = useCallback(
    (cell: PixelGridCell, mode: 'paint' | 'erase') => {
      if (lastCellRef.current === cell.key) return;
      lastCellRef.current = cell.key;
      const keys = getSymmetricGridCellKeys(cell, polyCells, layout, pad.size, pad.symmetry);
      onChangePad((prev) => {
        const next = { ...prev.cells };
        for (const k of keys) {
          if (mode === 'erase') {
            delete next[k];
          } else {
            next[k] = prev.activeGroup;
          }
        }
        return { ...prev, cells: next };
      });
    },
    [polyCells, layout, pad.size, pad.symmetry, onChangePad]
  );

  // --- SQUARE POINTER HANDLERS ---
  const handleSquareDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    const hit = hitTestSquareCell(e.clientX, e.clientY);
    if (!hit) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [r, c] = hit;
    const existing = pad.cells[`${r}:${c}`];
    const mode: 'paint' | 'erase' =
      isEraseTool || e.button === 2
        ? 'erase'
        : existing === pad.activeGroup
          ? 'erase'
          : 'paint';
    paintModeRef.current = mode;
    lastCellRef.current = null;
    onPushUndo();
    applySquareCell(r, c, mode);
  };

  const handleSquareMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const hit = hitTestSquareCell(e.clientX, e.clientY);
    if (paintModeRef.current && hit) {
      applySquareCell(hit[0], hit[1], paintModeRef.current);
      return;
    }
    if (e.pointerType !== 'touch') {
      setHoverKey(hit ? `${hit[0]}:${hit[1]}` : null);
    }
  };

  // --- VECTOR POLYGON (HEX / TRI / POLAR) POINTER HANDLERS ---
  const handlePolyDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    const hit = hitTestPolyCell(e.clientX, e.clientY);
    if (!hit) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const existing = pad.cells[hit.key];
    const mode: 'paint' | 'erase' =
      isEraseTool || e.button === 2
        ? 'erase'
        : existing === pad.activeGroup
          ? 'erase'
          : 'paint';
    paintModeRef.current = mode;
    lastCellRef.current = null;
    onPushUndo();
    applyPolyCell(hit, mode);
  };

  const handlePolyMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const hit = hitTestPolyCell(e.clientX, e.clientY);
    if (paintModeRef.current && hit) {
      applyPolyCell(hit, paintModeRef.current);
      return;
    }
    if (e.pointerType !== 'touch') {
      setHoverKey(hit ? hit.key : null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<Element>) => {
    paintModeRef.current = null;
    lastCellRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Highlight symmetric preview cells on desktop hover
  const previewSet = new Set<string>();
  if (hoverKey) {
    if (layout === 'square') {
      const [hr, hc] = hoverKey.split(':').map(Number);
      if (Number.isInteger(hr) && Number.isInteger(hc)) {
        for (const [sr, sc] of getSymmetricPixelCoords(hr, hc, pad.size, pad.symmetry)) {
          previewSet.add(`${sr}:${sc}`);
        }
      }
    } else {
      const baseCell = polyCells.find((c) => c.key === hoverKey);
      if (baseCell) {
        for (const k of getSymmetricGridCellKeys(baseCell, polyCells, layout, pad.size, pad.symmetry)) {
          previewSet.add(k);
        }
      }
    }
  }

  // Render interactive vector pad for Hex, Tri, and Polar grids
  if (layout !== 'square') {
    return (
      <div
        className="relative w-full max-w-[178px] md:max-w-[236px] mx-auto aspect-square rounded-2xl overflow-hidden"
        style={{
          background: 'var(--st-grid-bg)',
          border: '1px solid var(--st-rim)'
        }}
      >
        <svg
          ref={svgRef}
          id="pixel-pad-canvas"
          data-px-active-layout={layout}
          viewBox="-1 -1 2 2"
          onPointerDown={handlePolyDown}
          onPointerMove={handlePolyMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => setHoverKey(null)}
          onContextMenu={(e) => e.preventDefault()}
          className="w-full h-full block touch-none cursor-crosshair select-none"
          role="application"
          aria-label={`${layout} geometric grid builder`}
        >
          {polyCells.map((cell) => {
            const grp = pad.cells[cell.key];
            const isPreview = previewSet.has(cell.key);
            const fill =
              grp === 'A'
                ? palette.c1
                : grp === 'B'
                  ? palette.c2
                  : isPreview
                    ? isEraseTool
                      ? 'rgba(244, 63, 94, 0.16)'
                      : 'var(--st-subtle-hover)'
                    : 'var(--st-subtle)';
            const stroke =
              isPreview && isEraseTool
                ? '#f43f5e'
                : grp
                  ? 'rgba(0,0,0,0.28)'
                  : isPreview
                    ? 'var(--st-rim-bright)'
                    : 'var(--st-rim)';
            const strokeW = isPreview && isEraseTool ? 0.022 : 0.012;

            return (
              <polygon
                key={cell.key}
                data-px-cell={cell.key}
                points={ptsToSvgPolygon(cell.drawPts)}
                fill={fill}
                stroke={stroke}
                strokeWidth={strokeW}
                strokeLinejoin="round"
              />
            );
          })}
          <circle cx="0" cy="0" r="0.024" fill="var(--st-muted)" opacity="0.45" className="pointer-events-none" />
        </svg>
      </div>
    );
  }

  const mid = Math.floor(pad.size / 2);

  return (
    <div
      ref={boxRef}
      id="pixel-pad-canvas"
      data-px-active-layout="square"
      onPointerDown={handleSquareDown}
      onPointerMove={handleSquareMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => setHoverKey(null)}
      onContextMenu={(e) => e.preventDefault()}
      className="relative w-full max-w-[178px] md:max-w-[236px] mx-auto aspect-square rounded-2xl p-1.5 md:p-2 touch-none cursor-crosshair select-none"
      style={{
        background: 'var(--st-grid-bg)',
        border: '1px solid var(--st-rim)'
      }}
      role="application"
      aria-label="Pixel Pad shape builder"
    >
      <div
        className="w-full h-full grid gap-[3px]"
        style={{
          gridTemplateColumns: `repeat(${pad.size}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${pad.size}, minmax(0, 1fr))`
        }}
      >
        {Array.from({ length: pad.size * pad.size }, (_, idx) => {
          const r = Math.floor(idx / pad.size);
          const c = idx % pad.size;
          const key = `${r}:${c}`;
          const grp = pad.cells[key];
          const isPreview = previewSet.has(key);
          const isCenter = r === mid && c === mid;

          return (
            <div
              key={key}
              data-px-cell={key}
              className="rounded-[4px] relative flex items-center justify-center transition-transform duration-75"
              style={{
                backgroundColor:
                  grp === 'A'
                    ? palette.c1
                    : grp === 'B'
                      ? palette.c2
                      : isPreview
                        ? isEraseTool
                          ? 'rgba(244, 63, 94, 0.14)'
                          : 'var(--st-subtle-hover)'
                        : 'var(--st-subtle)',
                border:
                  isPreview && isEraseTool
                    ? '1.5px solid #f43f5e'
                    : grp
                      ? '1px solid rgba(0,0,0,0.22)'
                      : isPreview
                        ? '1px solid var(--st-rim-bright)'
                        : '1px solid var(--st-rim)',
                transform: grp ? 'scale(0.96)' : 'scale(1)'
              }}
            >
              {isCenter && !grp && (
                <span
                  className="w-1 h-1 rounded-full pointer-events-none"
                  style={{ background: 'var(--st-muted)', opacity: 0.5 }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
