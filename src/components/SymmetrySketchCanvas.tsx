import React, { useCallback, useRef, useState } from 'react';
import type { PaletteSpec, SymmetrySketchState } from '../core/types';
import {
  eraseSketchStrokes,
  getSymmetricStrokeCopies,
  smoothStrokePoints
} from '../signals/shapeBuilders';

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
  const erasingRef = useRef<boolean>(false);
  const erasedThisDragRef = useRef<boolean>(false);
  const lastPtRef = useRef<[number, number] | null>(null);
  const strokesRef = useRef(sketch.strokes);
  strokesRef.current = sketch.strokes;

  const [hoverPt, setHoverPt] = useState<[number, number] | null>(null);

  const isEraseTool = (sketch.tool ?? 'draw') === 'erase';
  const eraseRadius = Math.max(0.06, sketch.strokeWidth * 1.15);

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

  const applyEraseSegment = useCallback(
    (fromPt: [number, number], toPt: [number, number]) => {
      const res = eraseSketchStrokes(
        strokesRef.current,
        fromPt,
        toPt,
        eraseRadius,
        sketch.symmetry
      );
      if (!res.changed) return;
      if (!erasedThisDragRef.current) {
        erasedThisDragRef.current = true;
        onPushUndo();
      }
      strokesRef.current = res.strokes;
      onChangeSketch((prev) => ({ ...prev, strokes: res.strokes }));
    },
    [eraseRadius, sketch.symmetry, onPushUndo, onChangeSketch]
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = clientToNormalized(e.clientX, e.clientY);
    lastPtRef.current = pt;

    // Explicit Eraser tool OR right-click quick-erase
    if (isEraseTool || e.button === 2) {
      activeStrokeIdRef.current = null;
      erasingRef.current = true;
      erasedThisDragRef.current = false;
      applyEraseSegment(pt, pt);
      return;
    }

    erasingRef.current = false;
    const id = `sk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    activeStrokeIdRef.current = id;
    onPushUndo();
    onChangeSketch((prev) => {
      const nextStrokes = [
        ...prev.strokes,
        {
          id,
          group: prev.activeGroup,
          width: prev.strokeWidth,
          pts: [pt]
        }
      ];
      strokesRef.current = nextStrokes;
      return { ...prev, strokes: nextStrokes };
    });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToNormalized(e.clientX, e.clientY);
    if (e.pointerType !== 'touch') {
      setHoverPt(pt);
    }

    if (erasingRef.current) {
      const prevPt = lastPtRef.current || pt;
      lastPtRef.current = pt;
      applyEraseSegment(prevPt, pt);
      return;
    }

    const activeId = activeStrokeIdRef.current;
    if (!activeId) return;
    const prevPt = lastPtRef.current;
    if (prevPt && Math.hypot(pt[0] - prevPt[0], pt[1] - prevPt[1]) < 0.026) return;
    lastPtRef.current = pt;

    onChangeSketch((prev) => {
      const nextStrokes = prev.strokes.map((st) =>
        st.id === activeId && st.pts.length < 140 ? { ...st, pts: [...st.pts, pt] } : st
      );
      strokesRef.current = nextStrokes;
      return { ...prev, strokes: nextStrokes };
    });
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    activeStrokeIdRef.current = null;
    erasingRef.current = false;
    erasedThisDragRef.current = false;
    lastPtRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Symmetry guide spokes (skip spokes in single mode — use Tian-zi-ge calligraphy guide instead)
  const guideLines: Array<[number, number, number, number]> = [];
  if (sketch.symmetry === 'mirror') {
    guideLines.push([0, -0.94, 0, 0.94]);
  } else if (sketch.symmetry !== 'single') {
    const folds = sketch.symmetry === 'rot4' ? 4 : sketch.symmetry === 'rot6' ? 6 : 8;
    for (let k = 0; k < folds; k++) {
      const a = (Math.PI * 2 * k) / folds;
      guideLines.push([0, 0, Math.cos(a) * 0.94, Math.sin(a) * 0.94]);
    }
  }

  const previewCursors = hoverPt
    ? getSymmetricStrokeCopies([hoverPt], sketch.symmetry).map((c) => c[0])
    : [];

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
        onPointerLeave={() => setHoverPt(null)}
        onContextMenu={(e) => e.preventDefault()}
        className="w-full h-full block touch-none cursor-crosshair select-none"
        role="application"
        aria-label={isEraseTool ? 'Sketch eraser pad' : 'Sketch freehand drawing pad'}
      >
        {/* Reference guides: Tian-zi-ge character box in Single mode, concentric rings + spokes in Symmetry modes */}
        {sketch.symmetry === 'single' ? (
          <g opacity="0.72">
            <rect
              x="-0.82"
              y="-0.82"
              width="1.64"
              height="1.64"
              rx="0.06"
              fill="none"
              stroke="var(--st-grid-line1)"
              strokeWidth="0.009"
            />
            <line
              x1="-0.82"
              y1="0"
              x2="0.82"
              y2="0"
              stroke="var(--st-grid-line2)"
              strokeWidth="0.008"
              strokeDasharray="0.035 0.035"
              opacity="0.65"
            />
            <line
              x1="0"
              y1="-0.82"
              x2="0"
              y2="0.82"
              stroke="var(--st-grid-line2)"
              strokeWidth="0.008"
              strokeDasharray="0.035 0.035"
              opacity="0.65"
            />
          </g>
        ) : (
          <g>
            <circle cx="0" cy="0" r="0.42" fill="none" stroke="var(--st-grid-line1)" strokeWidth="0.008" strokeDasharray="0.03 0.03" />
            <circle cx="0" cy="0" r="0.82" fill="none" stroke="var(--st-grid-line1)" strokeWidth="0.008" />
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
          </g>
        )}
        <circle cx="0" cy="0" r="0.022" fill="var(--st-muted)" opacity="0.45" />

        {/* Rendered freehand or mirrored/rotated strokes */}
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

        {/* Live Brush / Eraser Cursor Preview */}
        {previewCursors.length > 0 && (
          <g className="pointer-events-none">
            {previewCursors.map(([cx, cy], idx) =>
              isEraseTool ? (
                <circle
                  key={idx}
                  cx={cx}
                  cy={-cy}
                  r={eraseRadius}
                  fill="rgba(244, 63, 94, 0.14)"
                  stroke="#f43f5e"
                  strokeWidth="0.014"
                  strokeDasharray="0.03 0.025"
                  opacity={idx === 0 ? 0.95 : 0.45}
                />
              ) : (
                <circle
                  key={idx}
                  cx={cx}
                  cy={-cy}
                  r={sketch.strokeWidth * 0.5}
                  fill={sketch.activeGroup === 'A' ? palette.c1 : palette.c2}
                  opacity={idx === 0 ? 0.42 : 0.2}
                />
              )
            )}
          </g>
        )}
      </svg>

      {sketch.strokes.length === 0 && (
        <div
          className="pointer-events-none absolute inset-0 flex items-end justify-center pb-2.5 text-[10.5px] font-medium"
          style={{ color: 'var(--st-muted)' }}
        >
          {sketch.symmetry === 'single'
            ? 'Write or draw freehand — live in 3D'
            : 'Draw anywhere — mirrors live in 3D'}
        </div>
      )}
    </div>
  );
};
