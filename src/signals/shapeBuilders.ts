import { ensureCCW, type Pt } from './gridEngine';
import type {
  PixelPadState,
  PixelSymmetry,
  SketchStroke,
  SketchSymmetry,
  SymmetrySketchState
} from '../core/types';

// ============================================================================
// 1. PIXEL PAD ENGINE (7x7 / 9x9 Symmetric Matrix Block Sculptor)
// ============================================================================

export function getSymmetricPixelCoords(
  r: number,
  c: number,
  size: number,
  symmetry: PixelSymmetry
): Array<[number, number]> {
  const out: Array<[number, number]> = [[r, c]];
  const seen = new Set<string>([`${r}:${c}`]);
  const push = (rr: number, cc: number) => {
    if (rr < 0 || rr >= size || cc < 0 || cc >= size) return;
    const k = `${rr}:${cc}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push([rr, cc]);
    }
  };

  if (symmetry === 'mirror') {
    push(r, size - 1 - c);
  } else if (symmetry === 'radial4') {
    push(c, size - 1 - r);
    push(size - 1 - r, size - 1 - c);
    push(size - 1 - c, r);
  }
  return out;
}

export type PixelStampId = 'opencode' | 'pinwheel' | 'reticle' | 'diamond';

export function buildPixelStamp(stamp: PixelStampId, size: 7 | 9): Record<string, 'A' | 'B'> {
  const cells: Record<string, 'A' | 'B'> = {};
  const mid = Math.floor(size / 2);

  if (stamp === 'opencode') {
    // OpenCode / Anomaly-inspired nested architectural block frame + solid inner core
    for (let r = 1; r < size - 1; r++) {
      for (let c = 1; c < size - 1; c++) {
        const onOuter = r === 1 || r === size - 2 || c === 1 || c === size - 2;
        if (onOuter) cells[`${r}:${c}`] = 'A';
      }
    }
    for (let r = mid - 1; r <= mid + 1; r++) {
      for (let c = mid - 1; c <= mid + 1; c++) {
        if (size === 9 || (r === mid && c === mid)) {
          cells[`${r}:${c}`] = 'B';
        }
      }
    }
    if (size === 9) {
      // Crisp lower-right architectural notch
      delete cells[`${mid - 1}:${mid - 1}`];
      cells[`${mid}:${mid}`] = 'B';
    }
    return cells;
  }

  if (stamp === 'pinwheel') {
    // 4-blade kinetic shutter pinwheel
    const arm: Array<[number, number, 'A' | 'B']> =
      size === 9
        ? [
            [1, 3, 'A'], [1, 4, 'A'], [1, 5, 'A'],
            [2, 2, 'A'], [2, 3, 'A'], [2, 4, 'B'],
            [3, 2, 'B']
          ]
        : [
            [0, 2, 'A'], [0, 3, 'A'], [0, 4, 'A'],
            [1, 2, 'B'], [1, 3, 'A']
          ];
    for (const [r, c, grp] of arm) {
      for (const [sr, sc] of getSymmetricPixelCoords(r, c, size, 'radial4')) {
        cells[`${sr}:${sc}`] = grp;
      }
    }
    return cells;
  }

  if (stamp === 'reticle') {
    // Crosshair HUD reticle with corner brackets
    for (let i = 0; i < size; i++) {
      if (Math.abs(i - mid) >= 2) {
        cells[`${mid}:${i}`] = 'A';
        cells[`${i}:${mid}`] = 'A';
      }
    }
    cells[`${mid}:${mid}`] = 'B';
    const corners: Array<[number, number]> = [
      [1, 1], [1, 2], [2, 1]
    ];
    for (const [r, c] of corners) {
      for (const [sr, sc] of getSymmetricPixelCoords(r, c, size, 'radial4')) {
        cells[`${sr}:${sc}`] = 'B';
      }
    }
    return cells;
  }

  // 'diamond'
  const rad = mid - 1;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const dist = Math.abs(r - mid) + Math.abs(c - mid);
      if (dist === rad || dist === rad + 1) {
        cells[`${r}:${c}`] = 'A';
      } else if (dist <= 1) {
        cells[`${r}:${c}`] = 'B';
      }
    }
  }
  return cells;
}

export function createDefaultPixelPad(): PixelPadState {
  return {
    size: 9,
    symmetry: 'radial4',
    tool: 'draw',
    activeGroup: 'A',
    cells: buildPixelStamp('pinwheel', 9),
    gap: 0.022,
    depth: 0.28
  };
}

export function pixelPadToPolygons(pad: PixelPadState): { polysA: Pt[][]; polysB: Pt[][] } {
  const polysA: Pt[][] = [];
  const polysB: Pt[][] = [];
  const n = pad.size;
  const span = 1.72; // [-0.86, +0.86]
  const step = span / n;
  const padGap = Math.min(step * 0.34, Math.max(0.004, pad.gap * 0.95));
  const half = step * 0.5 - padGap;
  if (half <= 0.004) return { polysA, polysB };

  for (const [key, grp] of Object.entries(pad.cells)) {
    const [rs, cs] = key.split(':');
    const r = Number(rs);
    const c = Number(cs);
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= n || c < 0 || c >= n) continue;

    const cx = -span * 0.5 + (c + 0.5) * step;
    const cy = span * 0.5 - (r + 0.5) * step; // Y-up

    // Pure 4-vertex square lets extrudePolygons wrap a crisp, defect-free quarter-round bevel around every corner
    const poly = ensureCCW([
      [cx - half, cy - half],
      [cx + half, cy - half],
      [cx + half, cy + half],
      [cx - half, cy + half]
    ]);

    if (grp === 'A') polysA.push(poly);
    else polysB.push(poly);
  }

  return { polysA, polysB };
}

// ============================================================================
// 2. SYMMETRY SKETCH ENGINE (Freehand Kaleidoscope Ribbon Extruder)
// ============================================================================

/** One-pass Chaikin corner-cutting smooth for silky hand-drawn strokes */
export function smoothStrokePoints(raw: Pt[]): Pt[] {
  if (raw.length < 3) return raw;
  const out: Pt[] = [raw[0]];
  for (let i = 0; i < raw.length - 1; i++) {
    const p0 = raw[i];
    const p1 = raw[i + 1];
    out.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25]);
    out.push([p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75]);
  }
  out.push(raw[raw.length - 1]);
  return out;
}

function buildDotPolygon(cx: number, cy: number, r: number, segs = 16): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (Math.PI * 2 * i) / segs;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return ensureCCW(pts);
}

/**
 * Converts an open polyline stroke into a clean closed CCW ribbon polygon
 * with semicircular end-caps and clamped miter joins so it extrudes cleanly into 3D.
 */
export function buildRibbonPolygon(rawPts: Pt[], halfW: number): Pt[] {
  if (rawPts.length === 0) return [];
  if (rawPts.length === 1) {
    return buildDotPolygon(rawPts[0][0], rawPts[0][1], halfW);
  }

  // Deduplicate tiny adjacent jumps
  const pts: Pt[] = [rawPts[0]];
  for (let i = 1; i < rawPts.length; i++) {
    const prev = pts[pts.length - 1];
    if (Math.hypot(rawPts[i][0] - prev[0], rawPts[i][1] - prev[1]) > 0.012) {
      pts.push(rawPts[i]);
    }
  }
  if (pts.length === 1) {
    return buildDotPolygon(pts[0][0], pts[0][1], halfW);
  }

  const n = pts.length;
  const leftSide: Pt[] = [];
  const rightSide: Pt[] = [];

  for (let i = 0; i < n; i++) {
    let tx = 0;
    let ty = 0;
    if (i === 0) {
      tx = pts[1][0] - pts[0][0];
      ty = pts[1][1] - pts[0][1];
    } else if (i === n - 1) {
      tx = pts[n - 1][0] - pts[n - 2][0];
      ty = pts[n - 1][1] - pts[n - 2][1];
    } else {
      const dx1 = pts[i][0] - pts[i - 1][0];
      const dy1 = pts[i][1] - pts[i - 1][1];
      const l1 = Math.hypot(dx1, dy1) || 1;
      const dx2 = pts[i + 1][0] - pts[i][0];
      const dy2 = pts[i + 1][1] - pts[i][1];
      const l2 = Math.hypot(dx2, dy2) || 1;
      tx = dx1 / l1 + dx2 / l2;
      ty = dy1 / l1 + dy2 / l2;
      if (Math.hypot(tx, ty) < 1e-3) {
        tx = dx2 / l2;
        ty = dy2 / l2;
      }
    }
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    // Left normal (-ty, tx)
    const nx = -ty;
    const ny = tx;
    leftSide.push([pts[i][0] + nx * halfW, pts[i][1] + ny * halfW]);
    rightSide.push([pts[i][0] - nx * halfW, pts[i][1] - ny * halfW]);
  }

  const out: Pt[] = [];
  const capSegs = 6;

  // Start cap (around pts[0], from rightSide[0] -> leftSide[0] going backwards around tail)
  const startTanX = pts[1][0] - pts[0][0];
  const startTanY = pts[1][1] - pts[0][1];
  const aStartBase = Math.atan2(startTanY, startTanX) - Math.PI * 0.5;
  for (let s = 0; s <= capSegs; s++) {
    const a = aStartBase - (Math.PI * s) / capSegs;
    out.push([pts[0][0] + Math.cos(a) * halfW, pts[0][1] + Math.sin(a) * halfW]);
  }

  // Forward along left side
  for (let i = 1; i < n - 1; i++) {
    out.push(leftSide[i]);
  }

  // End cap (around pts[n-1], from leftSide[n-1] -> rightSide[n-1])
  const endTanX = pts[n - 1][0] - pts[n - 2][0];
  const endTanY = pts[n - 1][1] - pts[n - 2][1];
  const aEndBase = Math.atan2(endTanY, endTanX) + Math.PI * 0.5;
  for (let s = 0; s <= capSegs; s++) {
    const a = aEndBase - (Math.PI * s) / capSegs;
    out.push([pts[n - 1][0] + Math.cos(a) * halfW, pts[n - 1][1] + Math.sin(a) * halfW]);
  }

  // Backward along right side
  for (let i = n - 2; i >= 1; i--) {
    out.push(rightSide[i]);
  }

  return ensureCCW(out);
}

export function getSymmetricStrokeCopies(pts: Pt[], symmetry: SketchSymmetry): Pt[][] {
  if (symmetry === 'single') {
    return [pts];
  }
  if (symmetry === 'mirror') {
    return [
      pts,
      pts.map(([x, y]) => [-x, y] as Pt)
    ];
  }
  const folds = symmetry === 'rot4' ? 4 : symmetry === 'rot6' ? 6 : 8;
  const out: Pt[][] = [];
  for (let k = 0; k < folds; k++) {
    const a = (Math.PI * 2 * k) / folds;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    out.push(pts.map(([x, y]) => [x * ca - y * sa, x * sa + y * ca] as Pt));
  }
  return out;
}

function distPtToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-8) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function densifyStroke(pts: Pt[], maxStep = 0.026): Pt[] {
  if (pts.length <= 1) return pts;
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d > maxStep) {
      const steps = Math.ceil(d / maxStep);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        out.push([
          Number((a[0] + (b[0] - a[0]) * t).toFixed(3)),
          Number((a[1] + (b[1] - a[1]) * t).toFixed(3))
        ]);
      }
    }
    out.push(b);
  }
  return out;
}

let eraseFragSeq = 0;

/**
 * True brush eraser for Sketch mode: carves away only the portion of any stroke
 * swept by the circular eraser segment [fromPt -> toPt], splitting remaining runs cleanly.
 * Automatically mirrors/rotates the eraser across symmetry folds when symmetry !== 'single'.
 */
export function eraseSketchStrokes(
  strokes: SketchStroke[],
  fromPt: Pt,
  toPt: Pt,
  eraseRadius: number,
  symmetry: SketchSymmetry
): { strokes: SketchStroke[]; changed: boolean } {
  const segCopies = getSymmetricStrokeCopies([fromPt, toPt], symmetry);
  let changed = false;
  const next: SketchStroke[] = [];

  for (const st of strokes) {
    if (!st.pts.length) continue;
    const hitR = eraseRadius + st.width * 0.28;

    // Single dot stroke
    if (st.pts.length === 1) {
      const p = st.pts[0];
      const hit = segCopies.some(([a, b]) => distPtToSegment(p, a, b) <= hitR);
      if (hit) {
        changed = true;
      } else {
        next.push(st);
      }
      continue;
    }

    const dense = densifyStroke(st.pts);
    let hitAny = false;
    const runs: Pt[][] = [];
    let curRun: Pt[] = [];

    for (const p of dense) {
      const hit = segCopies.some(([a, b]) => distPtToSegment(p, a, b) <= hitR);
      if (hit) {
        hitAny = true;
        if (curRun.length >= 2) {
          runs.push(curRun);
        }
        curRun = [];
      } else {
        curRun.push(p);
      }
    }
    if (curRun.length >= 2) {
      runs.push(curRun);
    }

    if (!hitAny) {
      next.push(st);
    } else {
      changed = true;
      for (const run of runs) {
        eraseFragSeq += 1;
        next.push({
          id: `${st.id}-e${eraseFragSeq}`,
          group: st.group,
          width: st.width,
          pts: run
        });
      }
    }
  }

  return { strokes: changed ? next : strokes, changed };
}

export type SketchStarterId = 'petals' | 'turbine' | 'orbits';

export function buildSketchStarter(starter: SketchStarterId): {
  symmetry: SketchSymmetry;
  strokes: SketchStroke[];
} {
  if (starter === 'petals') {
    const arc: Pt[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const a = -0.15 + t * 0.92;
      const r = 0.30 + Math.sin(t * Math.PI) * 0.44 + t * 0.14;
      arc.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return {
      symmetry: 'rot6',
      strokes: [
        { id: 'sk-petal-a', group: 'A', width: 0.082, pts: arc },
        { id: 'sk-petal-b', group: 'B', width: 0.068, pts: [[0.56, 0.24]] }
      ]
    };
  }

  if (starter === 'orbits') {
    const outerArc: Pt[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = 0.14 + (i / 10) * 1.12;
      outerArc.push([Math.cos(a) * 0.78, Math.sin(a) * 0.78]);
    }
    const innerArc: Pt[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = -0.35 + (i / 8) * 0.85;
      innerArc.push([Math.cos(a) * 0.40, Math.sin(a) * 0.40]);
    }
    return {
      symmetry: 'rot4',
      strokes: [
        { id: 'sk-orb-a', group: 'A', width: 0.075, pts: outerArc },
        { id: 'sk-orb-b', group: 'B', width: 0.070, pts: innerArc }
      ]
    };
  }

  // 'turbine' — crisp 8-blade kinetic swoosh
  const blade: Pt[] = [];
  for (let i = 0; i <= 9; i++) {
    const t = i / 9;
    const r = 0.30 + t * 0.56;
    const a = t * 0.52;
    blade.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return {
    symmetry: 'rot8',
    strokes: [
      { id: 'sk-turb-a', group: 'A', width: 0.076, pts: blade },
      { id: 'sk-turb-b', group: 'B', width: 0.062, pts: [[0.26, -0.06]] }
    ]
  };
}

export function createDefaultSymmetrySketch(): SymmetrySketchState {
  const starter = buildSketchStarter('turbine');
  return {
    symmetry: starter.symmetry,
    tool: 'draw',
    activeGroup: 'A',
    strokeWidth: 0.078,
    depth: 0.28,
    strokes: starter.strokes
  };
}

export function sketchToPolygons(sketch: SymmetrySketchState): { polysA: Pt[][]; polysB: Pt[][] } {
  const polysA: Pt[][] = [];
  const polysB: Pt[][] = [];

  for (const stroke of sketch.strokes) {
    if (!stroke.pts.length) continue;
    const smooth = smoothStrokePoints(stroke.pts);
    const copies = getSymmetricStrokeCopies(smooth, sketch.symmetry);
    const halfW = Math.max(0.018, Math.min(0.16, stroke.width * 0.5));
    for (const copy of copies) {
      const poly = buildRibbonPolygon(copy, halfW);
      if (poly.length >= 3) {
        if (stroke.group === 'A') polysA.push(poly);
        else polysB.push(poly);
      }
    }
  }

  return { polysA, polysB };
}
