import React, { useCallback, useRef, useState } from 'react';
import type { PaletteSpec, PixelPadState } from '../core/types';
import { getSymmetricPixelCoords } from '../signals/shapeBuilders';

interface PixelPadCanvasProps {
  pad: PixelPadState;
  palette: PaletteSpec;
  onPushUndo: () => void;
  onChangePad: React.Dispatch<React.SetStateAction<PixelPadState>>;
}

export const PixelPadCanvas: React.FC<PixelPadCanvasProps> = ({
  pad,
  palette,
  onPushUndo,
  onChangePad
}) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const paintModeRef = useRef<'paint' | 'erase' | null>(null);
  const lastCellRef = useRef<string | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);

  const hitTestCell = useCallback(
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

  const applyCell = useCallback(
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

  const isEraseTool = (pad.tool ?? 'draw') === 'erase';

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    const hit = hitTestCell(e.clientX, e.clientY);
    if (!hit) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [r, c] = hit;
    const key = `${r}:${c}`;
    const existing = pad.cells[key];
    const mode: 'paint' | 'erase' =
      isEraseTool || e.button === 2
        ? 'erase'
        : existing === pad.activeGroup
          ? 'erase'
          : 'paint';
    paintModeRef.current = mode;
    lastCellRef.current = null;
    onPushUndo();
    applyCell(r, c, mode);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const hit = hitTestCell(e.clientX, e.clientY);
    if (paintModeRef.current && hit) {
      applyCell(hit[0], hit[1], paintModeRef.current);
      return;
    }
    if (e.pointerType !== 'touch') {
      setHoverKey(hit ? `${hit[0]}:${hit[1]}` : null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    paintModeRef.current = null;
    lastCellRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Highlight symmetric preview cells on desktop hover
  const previewSet = new Set<string>();
  if (hoverKey) {
    const [hr, hc] = hoverKey.split(':').map(Number);
    for (const [sr, sc] of getSymmetricPixelCoords(hr, hc, pad.size, pad.symmetry)) {
      previewSet.add(`${sr}:${sc}`);
    }
  }

  const mid = Math.floor(pad.size / 2);

  return (
    <div
      ref={boxRef}
      id="pixel-pad-canvas"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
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
