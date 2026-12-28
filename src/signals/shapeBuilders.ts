import { ensureCCW, pointInPoly, safeInset, type Pt } from './gridEngine';
import type {
  PixelLayout,
  PixelPadState,
  PixelSymmetry,
  SketchStroke,
  SketchSymmetry,
  SymmetrySketchState
} from '../core/types';

// ============================================================================
// 1. PIXEL / GRID SCULPTOR ENGINE (Square | Hex Honeycomb | Iso Tri | Polar Rings)
// ============================================================================

export interface PixelGridCell {
  key: string;
  pts: Pt[];
  center: Pt;
}

export function getPixelLayoutFolds(layout: PixelLayout, size: 7 | 9): number {
  if (layout === 'hex' || layout === 'tri') return 6;
  if (layout === 'polar') return size === 9 ? 6 : 4;
  return 4;
}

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

/**
 * Generates normalized Y-up [-0.88, +0.88] polygon cells for Hex, Tri, or Polar layouts
 * (Square layout uses its fast native r:c grid and also supports unified polygon conversion).
 */
export function buildPixelGridCells(layout: PixelLayout, size: 7 | 9): PixelGridCell[] {
  const cells: PixelGridCell[] = [];

  if (layout === 'square') {
    const span = 1.72;
    const step = span / size;
    const half = step * 0.5;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cx = -span * 0.5 + (c + 0.5) * step;
        const cy = span * 0.5 - (r + 0.5) * step;
        const pts = ensureCCW([
          [cx - half, cy - half],
          [cx + half, cy - half],
          [cx + half, cy + half],
          [cx - half, cy + half]
        ]);
        cells.push({ key: `${r}:${c}`, pts, center: [cx, cy] });
      }
    }
    return cells;
  }

  if (layout === 'hex') {
    // 2 rings = 19 chunky hexes (size 7), 3 rings = 37 detailed honeycomb hexes (size 9)
    const rings = size === 7 ? 2 : 3;
    const hr = 0.87 / (rings * Math.sqrt(3) + 1.0);
    for (let q = -rings; q <= rings; q++) {
      for (let r = -rings; r <= rings; r++) {
        if (Math.abs(q + r) > rings) continue;
        const cx = hr * Math.sqrt(3) * (q + r * 0.5);
        const cy = hr * 1.5 * r;
        const pts: Pt[] = [];
        for (let k = 0; k < 6; k++) {
          const a = ((30 + 60 * k) * Math.PI) / 180;
          pts.push([cx + Math.cos(a) * hr, cy + Math.sin(a) * hr]);
        }
        cells.push({ key: `h:${q}:${r}`, pts: ensureCCW(pts), center: [cx, cy] });
      }
    }
    return cells;
  }

  if (layout === 'tri') {
    // Isometric equilateral triangle lattice inside regular hexagon
    // N=2 -> 24 bold crystal facets (size 7), N=3 -> 54 precision facets (size 9)
    const N = size === 7 ? 2 : 3;
    const s = 0.90 / N;
    const h = s * Math.sqrt(3) * 0.5;
    const toXY = (i: number, j: number): Pt => [i * s + j * (s * 0.5), j * h];
    const inHex = (i: number, j: number): boolean =>
      Math.abs(i) <= N && Math.abs(j) <= N && Math.abs(i + j) <= N;

    for (let i = -N - 1; i <= N + 1; i++) {
      for (let j = -N - 1; j <= N + 1; j++) {
        if (inHex(i, j) && inHex(i + 1, j) && inHex(i, j + 1)) {
          const p0 = toXY(i, j);
          const p1 = toXY(i + 1, j);
          const p2 = toXY(i, j + 1);
          cells.push({
            key: `t:u:${i}:${j}`,
            pts: ensureCCW([p0, p1, p2]),
            center: [(p0[0] + p1[0] + p2[0]) / 3, (p0[1] + p1[1] + p2[1]) / 3]
          });
        }
        if (inHex(i + 1, j) && inHex(i + 1, j + 1) && inHex(i, j + 1)) {
          const p0 = toXY(i + 1, j);
          const p1 = toXY(i + 1, j + 1);
          const p2 = toXY(i, j + 1);
          cells.push({
            key: `t:d:${i}:${j}`,
            pts: ensureCCW([p0, p1, p2]),
            center: [(p0[0] + p1[0] + p2[0]) / 3, (p0[1] + p1[1] + p2[1]) / 3]
          });
        }
      }
    }
    return cells;
  }

  // 'polar' — Radial concentric rings & clockwork wedges
  // size 7 -> 3 rings × 8 spokes (center disc + 16 sectors)
  // size 9 -> 4 rings × 12 spokes (center disc + 36 sectors)
  const rings = size === 7 ? 3 : 4;
  const spokes = size === 7 ? 8 : 12;
  const maxR = 0.88;
  const r0 = maxR / (rings + 0.15);
  const radii: number[] = [r0];
  for (let ri = 1; ri < rings; ri++) {
    radii.push(r0 + ((maxR - r0) * ri) / (rings - 1));
  }

  // Center hub polygon
  const hubSegs = 20;
  const hubPts: Pt[] = [];
  for (let k = 0; k < hubSegs; k++) {
    const a = (Math.PI * 2 * k) / hubSegs;
    hubPts.push([Math.cos(a) * r0, Math.sin(a) * r0]);
  }
  cells.push({ key: 'p:0:0', pts: ensureCCW(hubPts), center: [0, 0] });

  const dA = (Math.PI * 2) / spokes;
  const arcSteps = Math.max(4, Math.ceil(dA / (Math.PI / 18)));
  for (let ri = 1; ri < rings; ri++) {
    const rIn = radii[ri - 1];
    const rOut = radii[ri];
    for (let si = 0; si < spokes; si++) {
      // Offset by +PI/2 so spoke 0 starts cleanly at 12 o'clock (top) going clockwise/CCW symmetrically
      const a0 = Math.PI * 0.5 - si * dA;
      const a1 = a0 - dA;
      const pts: Pt[] = [];
      for (let s = 0; s <= arcSteps; s++) {
        const a = a1 + (dA * s) / arcSteps;
        pts.push([Math.cos(a) * rOut, Math.sin(a) * rOut]);
      }
      for (let s = arcSteps; s >= 0; s--) {
        const a = a1 + (dA * s) / arcSteps;
        pts.push([Math.cos(a) * rIn, Math.sin(a) * rIn]);
      }
      const midA = (a0 + a1) * 0.5;
      const midR = (rIn + rOut) * 0.5;
      cells.push({
        key: `p:${ri}:${si}`,
        pts: ensureCCW(pts),
        center: [Math.cos(midA) * midR, Math.sin(midA) * midR]
      });
    }
  }
  return cells;
}

export function getSymmetricGridCellKeys(
  baseCell: PixelGridCell,
  cells: PixelGridCell[],
  layout: PixelLayout,
  size: 7 | 9,
  symmetry: PixelSymmetry
): string[] {
  const out = new Set<string>([baseCell.key]);
  if (symmetry === 'off') return Array.from(out);

  const findAt = (tx: number, ty: number): string | null => {
    for (let i = 0; i < cells.length; i++) {
      if (pointInPoly(tx, ty, cells[i].pts)) return cells[i].key;
    }
    let best: string | null = null;
    let bestD2 = 0.08 * 0.08;
    for (let i = 0; i < cells.length; i++) {
      const dx = cells[i].center[0] - tx;
      const dy = cells[i].center[1] - ty;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = cells[i].key;
      }
    }
    return best;
  };

  const [bx, by] = baseCell.center;
  if (symmetry === 'mirror') {
    const mk = findAt(-bx, by);
    if (mk) out.add(mk);
    return Array.from(out);
  }

  const folds = getPixelLayoutFolds(layout, size);
  for (let k = 1; k < folds; k++) {
    const a = (Math.PI * 2 * k) / folds;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const mk = findAt(bx * ca - by * sa, bx * sa + by * ca);
    if (mk) out.add(mk);
  }
  return Array.from(out);
}

export type PixelStampId =
  // Square stamps
  | 'pinwheel'
  | 'opencode'
  | 'reticle'
  | 'diamond'
  // Hex stamps
  | 'hex-hive'
  | 'hex-triad'
  | 'hex-flower'
  | 'hex-orbit'
  // Tri stamps
  | 'tri-prism'
  | 'tri-star'
  | 'tri-turbine'
  | 'tri-chevron'
  // Polar stamps
  | 'polar-shutter'
  | 'polar-radar'
  | 'polar-dial'
  | 'polar-pulse';

export const PIXEL_LAYOUT_STAMPS: Record<PixelLayout, Array<[PixelStampId, string]>> = {
  square: [
    ['pinwheel', 'Pinwheel'],
    ['opencode', 'Block'],
    ['reticle', 'Reticle'],
    ['diamond', 'Diamond']
  ],
  hex: [
    ['hex-hive', 'Hive'],
    ['hex-triad', 'Triad'],
    ['hex-flower', 'Flower'],
    ['hex-orbit', 'Orbit']
  ],
  tri: [
    ['tri-turbine', 'Turbine'],
    ['tri-prism', 'Cube'],
    ['tri-star', 'Star'],
    ['tri-chevron', 'Shard']
  ],
  polar: [
    ['polar-shutter', 'Shutter'],
    ['polar-radar', 'Radar'],
    ['polar-dial', 'Dial'],
    ['polar-pulse', 'Rings']
  ]
};

export function getDefaultStampForLayout(layout: PixelLayout): PixelStampId {
  return PIXEL_LAYOUT_STAMPS[layout][0][0];
}

export function buildPixelStamp(
  stamp: PixelStampId,
  size: 7 | 9,
  layout: PixelLayout = 'square'
): Record<string, 'A' | 'B'> {
  const cells: Record<string, 'A' | 'B'> = {};
  const mid = Math.floor(size / 2);

  // --- HEX HONEYCOMB STAMPS ---
  if (layout === 'hex' || stamp.startsWith('hex-')) {
    const rings = size === 7 ? 2 : 3;
    const hexDist = (q: number, r: number) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));

    if (stamp === 'hex-hive') {
      for (let q = -rings; q <= rings; q++) {
        for (let r = -rings; r <= rings; r++) {
          const d = hexDist(q, r);
          if (d === rings) cells[`h:${q}:${r}`] = 'A';
          else if (d === 0 || (rings === 3 && d === 1 && (q === 0 || r === 0 || q + r === 0))) {
            cells[`h:${q}:${r}`] = 'B';
          }
        }
      }
      if (rings === 2) cells['h:0:0'] = 'B';
      return cells;
    }

    if (stamp === 'hex-triad') {
      // 3-blade kinetic honeycomb propeller
      const hexCells = buildPixelGridCells('hex', size);
      const seed = hexCells.filter((c) => {
        const [, qs, rs] = c.key.split(':');
        const q = Number(qs);
        const r = Number(rs);
        return (q === 1 && r === 0) || (q === 2 && r === 0) || (q === 2 && r === -1) || (rings === 3 && ((q === 3 && r === -1) || (q === 3 && r === -2)));
      });
      for (const base of seed) {
        const [, qs, rs] = base.key.split(':');
        const d = hexDist(Number(qs), Number(rs));
        const grp: 'A' | 'B' = d <= 1 ? 'B' : 'A';
        // 3-fold rotation (120 deg)
        for (let k = 0; k < 3; k++) {
          const a = (Math.PI * 2 * k) / 3;
          const tx = base.center[0] * Math.cos(a) - base.center[1] * Math.sin(a);
          const ty = base.center[0] * Math.sin(a) + base.center[1] * Math.cos(a);
          const hit = hexCells.find((cc) => pointInPoly(tx, ty, cc.pts));
          if (hit) cells[hit.key] = grp;
        }
      }
      cells['h:0:0'] = 'B';
      return cells;
    }

    if (stamp === 'hex-flower') {
      for (let q = -rings; q <= rings; q++) {
        for (let r = -rings; r <= rings; r++) {
          const d = hexDist(q, r);
          if (d > rings) continue;
          const isAxis = q === 0 || r === 0 || q + r === 0;
          if (d === rings && isAxis) cells[`h:${q}:${r}`] = 'A';
          else if (d === rings - 1 && !isAxis && rings === 3) cells[`h:${q}:${r}`] = 'A';
          else if (d === 1) cells[`h:${q}:${r}`] = 'B';
        }
      }
      return cells;
    }

    // 'hex-orbit' — broken opposite hex arcs + core
    for (let q = -rings; q <= rings; q++) {
      for (let r = -rings; r <= rings; r++) {
        const d = hexDist(q, r);
        if (d === rings && (q * r <= 0)) {
          cells[`h:${q}:${r}`] = 'A';
        }
      }
    }
    cells['h:0:0'] = 'B';
    cells['h:1:0'] = 'B';
    cells['h:-1:0'] = 'B';
    return cells;
  }

  // --- ISOMETRIC TRIANGLE STAMPS ---
  if (layout === 'tri' || stamp.startsWith('tri-')) {
    const triCells = buildPixelGridCells('tri', size);

    if (stamp === 'tri-turbine') {
      // 6-blade kinetic crystal pinwheel
      for (const c of triCells) {
        const r = Math.hypot(c.center[0], c.center[1]);
        const ang = ((Math.atan2(c.center[1], c.center[0]) + Math.PI * 2) % (Math.PI * 2));
        const sector = ang % (Math.PI / 3);
        if (r < 0.36) {
          cells[c.key] = 'B';
        } else if (sector < Math.PI / 5.4) {
          cells[c.key] = 'A';
        }
      }
      return cells;
    }

    if (stamp === 'tri-prism') {
      // Iconic faceted isometric cube (3 distinct 120-deg face sectors alternating A / B!)
      for (const c of triCells) {
        const r = Math.hypot(c.center[0], c.center[1]);
        if (r > 0.74 && size === 9) continue;
        const ang = Math.atan2(c.center[1], c.center[0]);
        if (ang >= Math.PI / 6 && ang <= (5 * Math.PI) / 6) {
          cells[c.key] = 'A';
        } else if (ang < -Math.PI / 2 || ang > (5 * Math.PI) / 6) {
          cells[c.key] = 'B';
        } else {
          // Bottom-right face: crisp checkerboard facet alternation
          cells[c.key] = c.key.startsWith('t:u:') ? 'A' : 'B';
        }
      }
      return cells;
    }

    if (stamp === 'tri-star') {
      // 6-point hexagram starburst
      for (const c of triCells) {
        const r = Math.hypot(c.center[0], c.center[1]);
        const ang = Math.abs(((Math.atan2(c.center[1], c.center[0]) + Math.PI * 2) % (Math.PI / 3)) - Math.PI / 6);
        if (r < 0.42) {
          cells[c.key] = 'B';
        } else if (ang > 0.20) {
          cells[c.key] = 'A';
        }
      }
      return cells;
    }

    // 'tri-chevron' — vertical twin crystal shards
    for (const c of triCells) {
      const [x, y] = c.center;
      if (Math.abs(x) < 0.46 && (y > 0.05 || Math.abs(x) > 0.16)) {
        cells[c.key] = Math.abs(x) < 0.24 && y > -0.15 ? 'B' : 'A';
      }
    }
    return cells;
  }

  // --- POLAR RADIAL RING STAMPS ---
  if (layout === 'polar' || stamp.startsWith('polar-')) {
    const rings = size === 7 ? 3 : 4;
    const spokes = size === 7 ? 8 : 12;

    if (stamp === 'polar-shutter') {
      // Stepped spiral camera shutter stepping around the rings
      const step = spokes === 12 ? 3 : 2;
      for (let ri = 1; ri < rings; ri++) {
        for (let si = 0; si < spokes; si++) {
          const m = (si + ri) % step;
          if (m === 0) cells[`p:${ri}:${si}`] = 'A';
          else if (ri === 1 && m === 1) cells[`p:${ri}:${si}`] = 'B';
        }
      }
      return cells;
    }

    if (stamp === 'polar-radar') {
      // Sweeping radar wedge + core beacon + outer blips
      cells['p:0:0'] = 'B';
      for (let ri = 1; ri < rings; ri++) {
        for (let si = 0; si < Math.ceil(spokes / 3); si++) {
          cells[`p:${ri}:${si}`] = ri === rings - 1 ? 'A' : 'B';
        }
        const opp = Math.floor(spokes / 2);
        cells[`p:${ri}:${opp}`] = 'A';
        cells[`p:${ri}:${(opp + 1) % spokes}`] = 'A';
      }
      return cells;
    }

    if (stamp === 'polar-dial') {
      // Precision clockwork bezel indices + cardinal hands
      cells['p:0:0'] = 'B';
      for (let si = 0; si < spokes; si++) {
        if (si % 2 === 0) cells[`p:${rings - 1}:${si}`] = 'A';
        if (si % (spokes / 4) === 0 && rings >= 3) {
          cells[`p:1:${si}`] = 'B';
          if (rings === 4) cells[`p:2:${si}`] = 'A';
        }
      }
      return cells;
    }

    // 'polar-pulse' — concentric broken telemetry arcs
    cells['p:0:0'] = 'B';
    for (let si = 0; si < spokes; si++) {
      if (si % (spokes / 2) !== 0) {
        cells[`p:${rings - 1}:${si}`] = 'A';
      }
      if (rings >= 3 && (si + 2) % (spokes / 2) !== 0) {
        cells[`p:1:${si}`] = 'B';
      }
    }
    return cells;
  }

  // --- SQUARE PIXEL PAD STAMPS ---
  if (stamp === 'opencode') {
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
      delete cells[`${mid - 1}:${mid - 1}`];
      cells[`${mid}:${mid}`] = 'B';
    }
    return cells;
  }

  if (stamp === 'pinwheel') {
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
    layout: 'square',
    size: 9,
    symmetry: 'radial4',
    tool: 'draw',
    activeGroup: 'A',
    cells: buildPixelStamp('pinwheel', 9, 'square'),
    savedCellsByLayout: {},
    gap: 0.022,
    depth: 0.28
  };
}

export function pixelPadToPolygons(pad: PixelPadState): { polysA: Pt[][]; polysB: Pt[][] } {
  const polysA: Pt[][] = [];
  const polysB: Pt[][] = [];
  const layout: PixelLayout = pad.layout ?? 'square';

  if (layout === 'square') {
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

  // Hex, Tri, and Polar geometric grids — exact polygon lookup + safe inward gap inset
  const gridCells = buildPixelGridCells(layout, pad.size);
  const gapInset = Math.max(0.004, pad.gap * 0.78);
  for (const cell of gridCells) {
    const grp = pad.cells[cell.key];
    if (!grp) continue;
    const inset = safeInset(cell.pts, gapInset).pts;
    if (inset.length < 3) continue;
    if (grp === 'A') polysA.push(inset);
    else polysB.push(inset);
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
