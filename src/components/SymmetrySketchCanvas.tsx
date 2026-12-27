import React, { useCallback, useRef } from 'react';
import type { PaletteSpec, SymmetrySketchState } from '../core/types';
import { getSymmetricStrokeCopies, smoothStrokePoints } from '../signals/shapeBuilders';

interface SymmetrySketchCanvasProps {
  sketch: SymmetrySketchState;
  palette: PaletteSpec;
  onPushUndo: () => void;
  onChangeSketch: React.Dispatch<React.SetStateAction<SymmetrySketchState>>;
}

function ptsToSvgPath(pts: [number, number][]): string {
  if (!pts.length) return '';
  if (pts.length === 1) {
    // Micro zero-length segment renders a crisp round dot with strokeLinecap="round"
    const [x, y] = pts[0];
    return `M ${x.toFixed(3)} ${(-y).toFixed(3)} L ${(x + 0.001).toFixed(3)} ${(-y).toFixed(3)}`;
  }
  let d = `M ${pts[0][0].toFixed(3)} ${(-pts[0][1]).toFixed(3)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${pts[i][0].toFixed(3)} ${(-pts[i][1]).toFixed(3)}`;
  }
  return d;
}

export const SymmetrySketchCanvas: React.FC<SymmetrySketchCanvasProps> = ({
  sketch,
  palette,
  onPushUndo,
  onChangeSketch
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const activeStrokeIdRef = useRef<string | null>(null);
  const lastPtRef = useRef<[number, number] | null>(null);

  const clientToNormalized = useCallback((clientX: number, clientY: number): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const rect = svg.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -(((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1); // Y-up
    const clampedX = Math.max(-0.88, Math.min(0.88, nx));
    const clampedY = Math.max(-0.88, Math.min(0.88, ny));
    return [Number(clampedX.toFixed(3)), Number(clampedY.toFixed(3))];
  }, []);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = clientToNormalized(e.clientX, e.clientY);
    const id = `sk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    activeStrokeIdRef.current = id;
    lastPtRef.current = pt;
    onPushUndo();
    onChangeSketch((prev) => ({
      ...prev,
      strokes: [
        ...prev.strokes,
        {
          id,
          group: prev.activeGroup,
          width: prev.strokeWidth,
          pts: [pt]
        }
      ]
    }));
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const activeId = activeStrokeIdRef.current;
    if (!activeId) return;
    const pt = clientToNormalized(e.clientX, e.clientY);
    const prevPt = lastPtRef.current;
    if (prevPt && Math.hypot(pt[0] - prevPt[0], pt[1] - prevPt[1]) < 0.042) return;
    lastPtRef.current = pt;

    onChangeSketch((prev) => ({
      ...prev,
      strokes: prev.strokes.map((st) =>
        st.id === activeId && st.pts.length < 72 ? { ...st, pts: [...st.pts, pt] } : st
      )
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    activeStrokeIdRef.current = null;
    lastPtRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Symmetry guide spokes
  const guideLines: Array<[number, number, number, number]> = [];
  if (sketch.symmetry === 'mirror') {
    guideLines.push([0, -0.94, 0, 0.94]);
  } else {
    const folds = sketch.symmetry === 'rot4' ? 4 : sketch.symmetry === 'rot6' ? 6 : 8;
    for (let k = 0; k < folds; k++) {
      const a = (Math.PI * 2 * k) / folds;
      guideLines.push([0, 0, Math.cos(a) * 0.94, Math.sin(a) * 0.94]);
    }
  }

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
        id="symmetry-sketch-canvas"
        viewBox="-1 -1 2 2"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="w-full h-full block touch-none cursor-crosshair select-none"
        role="application"
        aria-label="Symmetry Sketch freehand drawing pad"
      >
        {/* Subtle concentric reference rings */}
        <circle cx="0" cy="0" r="0.42" fill="none" stroke="var(--st-grid-line1)" strokeWidth="0.008" strokeDasharray="0.03 0.03" />
        <circle cx="0" cy="0" r="0.82" fill="none" stroke="var(--st-grid-line1)" strokeWidth="0.008" />

        {/* Kaleidoscope symmetry spokes */}
        {guideLines.map(([x1, y1, x2, y2], idx) => (
          <line
            key={idx}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="var(--st-grid-line2)"
            strokeWidth="0.008"
            opacity="0.65"
          />
        ))}
        <circle cx="0" cy="0" r="0.025" fill="var(--st-muted)" opacity="0.55" />

        {/* Rendered mirrored/rotated strokes */}
        {sketch.strokes.map((st) => {
          const smooth = smoothStrokePoints(st.pts);
          const copies = getSymmetricStrokeCopies(smooth, sketch.symmetry);
          const col = st.group === 'A' ? palette.c1 : palette.c2;
          return (
            <g key={st.id}>
              {copies.map((copy, ci) => (
                <path
                  key={ci}
                  d={ptsToSvgPath(copy)}
                  fill="none"
                  stroke={col}
                  strokeWidth={st.width}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </g>
          );
        })}
      </svg>

      {sketch.strokes.length === 0 && (
        <div
          className="pointer-events-none absolute inset-0 flex items-end justify-center pb-2.5 text-[10.5px] font-medium"
          style={{ color: 'var(--st-muted)' }}
        >
          Draw anywhere — mirrors live in 3D
        </div>
      )}
    </div>
  );
};
