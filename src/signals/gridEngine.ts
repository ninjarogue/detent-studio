import type { GridState } from '../core/types';

export interface GridCell {
  key: string;
  pts: [number, number][];
  pt: [number, number];
  area: number;
}

export interface GridBuildResult {
  cells: GridCell[];
  snapPoints: [number, number][];
  guides: { circles2: Array<{ cx: number; cy: number; r: number }> };
}

export type Pt = [number, number];

const EPS = 1e-6;
const TAU = Math.PI * 2;

export function signedArea(pts: Pt[]): number {
  const n = pts.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum * 0.5;
}

export function pointInPoly(px: number, py: number, pts: Pt[]): boolean {
  const n = pts.length;
  if (n < 3) return false;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    const intersects = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-18) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function ensureCCW(pts: Pt[]): Pt[] {
  return signedArea(pts) < 0 ? pts.slice().reverse() : pts.slice();
}

function cleanPoly(raw: Pt[], eps = 1e-6): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    if (out.length === 0) {
      out.push([p[0], p[1]]);
    } else {
      const prev = out[out.length - 1];
      if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) > eps) {
        out.push([p[0], p[1]]);
      }
    }
  }
  while (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= eps) {
      out.pop();
    } else {
      break;
    }
  }
  return out;
}

function polyBounds(pts: Pt[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0];
    const y = pts[i][1];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

function deepInteriorPoint(pts: Pt[]): Pt {
  const n = pts.length;
  const { minX, minY, maxX, maxY } = polyBounds(pts);
  let bestLen = -1;
  let bestPt: Pt = [(minX + maxX) * 0.5, (minY + maxY) * 0.5];
  const samples = 17;

  for (let s = 1; s < samples; s++) {
    const y = minY + ((maxY - minY) * s) / samples;
    const xs: number[] = [];
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const yi = pts[i][1];
      const yj = pts[j][1];
      if ((yi > y) !== (yj > y)) {
        const t = (y - yi) / (yj - yi);
        xs.push(pts[i][0] + t * (pts[j][0] - pts[i][0]));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const len = xs[k + 1] - xs[k];
      if (len > bestLen) {
        bestLen = len;
        bestPt = [(xs[k] + xs[k + 1]) * 0.5, y];
      }
    }
  }

  for (let s = 1; s < samples; s++) {
    const x = minX + ((maxX - minX) * s) / samples;
    const ys: number[] = [];
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = pts[i][0];
      const xj = pts[j][0];
      if ((xi > x) !== (xj > x)) {
        const t = (x - xi) / (xj - xi);
        ys.push(pts[i][1] + t * (pts[j][1] - pts[i][1]));
      }
    }
    ys.sort((a, b) => a - b);
    for (let k = 0; k + 1 < ys.length; k += 2) {
      const len = ys[k + 1] - ys[k];
      if (len > bestLen) {
        bestLen = len;
        bestPt = [x, (ys[k] + ys[k + 1]) * 0.5];
      }
    }
  }

  return bestPt;
}

function orient2d(a: Pt, b: Pt, c: Pt): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a: Pt, b: Pt, p: Pt): boolean {
  return (
    Math.min(a[0], b[0]) - EPS <= p[0] &&
    p[0] <= Math.max(a[0], b[0]) + EPS &&
    Math.min(a[1], b[1]) - EPS <= p[1] &&
    p[1] <= Math.max(a[1], b[1]) + EPS
  );
}

function segmentsProperlyIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o1 = orient2d(a, b, c);
  const o2 = orient2d(a, b, d);
  const o3 = orient2d(c, d, a);
  const o4 = orient2d(c, d, b);
  if ((o1 > 1e-10 && o2 < -1e-10 || o1 < -1e-10 && o2 > 1e-10) &&
      (o3 > 1e-10 && o4 < -1e-10 || o3 < -1e-10 && o4 > 1e-10)) {
    return true;
  }
  if (Math.abs(o1) <= 1e-10 && onSegment(a, b, c)) return true;
  if (Math.abs(o2) <= 1e-10 && onSegment(a, b, d)) return true;
  if (Math.abs(o3) <= 1e-10 && onSegment(c, d, a)) return true;
  if (Math.abs(o4) <= 1e-10 && onSegment(c, d, b)) return true;
  return false;
}

function hasSelfIntersection(pts: Pt[]): boolean {
  const n = pts.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = pts[j];
      const d = pts[(j + 1) % n];
      if (segmentsProperlyIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

function buildOffsetPoly(ccwPts: Pt[], d: number): Pt[] {
  const n = ccwPts.length;
  const edgeDirs: Pt[] = [];
  const edgeNormals: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = ccwPts[i];
    const b = ccwPts[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    edgeDirs.push([dx / len, dy / len]);
    // Inward normal for CCW polygon is left-hand normal (-dy, dx)
    edgeNormals.push([-dy / len, dx / len]);
  }

  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = (i + n - 1) % n;
    const p = ccwPts[i];
    const d1 = edgeDirs[prev];
    const d2 = edgeDirs[i];
    const n1 = edgeNormals[prev];
    const n2 = edgeNormals[i];

    // Bisector normal (normalized)
    let bx = n1[0] + n2[0];
    let by = n1[1] + n2[1];
    const blen = Math.hypot(bx, by);
    if (blen < 1e-6) {
      // Hairpin turn (180 deg) — push along inward normal with cap
      out.push([p[0] + n2[0] * d, p[1] + n2[1] * d]);
      continue;
    }
    bx /= blen;
    by /= blen;

    const denom = bx * n2[0] + by * n2[1];
    let miterLen = denom > 1e-4 ? d / denom : d * 2.5;
    // Clamp extreme crescent-tip miter spikes while remaining faithful on smooth corners
    const maxMiter = d * 2.6;
    if (miterLen > maxMiter) miterLen = maxMiter;
    if (miterLen < -maxMiter) miterLen = -maxMiter;

    // Also try line-line intersection if well-conditioned
    const cross = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(cross) > 0.25) {
      const a1x = ccwPts[prev][0] + n1[0] * d;
      const a1y = ccwPts[prev][1] + n1[1] * d;
      const a2x = p[0] + n2[0] * d;
      const a2y = p[1] + n2[1] * d;
      const t = ((a2x - a1x) * d2[1] - (a2y - a1y) * d2[0]) / cross;
      const ix = a1x + d1[0] * t;
      const iy = a1y + d1[1] * t;
      if (Math.hypot(ix - p[0], iy - p[1]) <= maxMiter) {
        out.push([ix, iy]);
        continue;
      }
    }

    out.push([p[0] + bx * miterLen, p[1] + by * miterLen]);
  }
  return out;
}

/**
 * Self-intersection guarded polygon inward offset.
 * Always preserves 1:1 vertex count with the CCW-normalized input so mesh bevel rings stitch cleanly.
 */
export function safeInset(pts: Pt[], dist: number): { pts: Pt[]; used: number } {
  const ccw = ensureCCW(pts);
  if (ccw.length < 3 || dist <= 1e-6) {
    return { pts: ccw, used: 0 };
  }

  const origArea = signedArea(ccw);
  if (origArea <= 1e-7) {
    return { pts: ccw, used: 0 };
  }

  const isValid = (cand: Pt[]): boolean => {
    const area = signedArea(cand);
    if (area <= Math.max(1e-7, origArea * 0.08)) return false;
    if (hasSelfIntersection(cand)) return false;
    // Check that candidate didn't invert an entire long edge
    for (let i = 0; i < ccw.length; i++) {
      const j = (i + 1) % ccw.length;
      const ox = ccw[j][0] - ccw[i][0];
      const oy = ccw[j][1] - ccw[i][1];
      const olen = Math.hypot(ox, oy);
      if (olen < 0.03) continue; // Allow very short smooth arc segments near tight tips
      const nx = cand[j][0] - cand[i][0];
      const ny = cand[j][1] - cand[i][1];
      if (ox * nx + oy * ny < -1e-6) return false;
    }
    return true;
  };

  const fullCand = buildOffsetPoly(ccw, dist);
  if (isValid(fullCand)) {
    return { pts: fullCand, used: dist };
  }

  let lo = 0;
  let hi = dist;
  let bestPts = ccw;
  let bestD = 0;
  for (let iter = 0; iter < 12; iter++) {
    const mid = (lo + hi) * 0.5;
    const cand = buildOffsetPoly(ccw, mid);
    if (isValid(cand)) {
      bestPts = cand;
      bestD = mid;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return { pts: bestPts, used: bestD };
}

// ============================================================================
// Exact Planar Half-Edge Arrangement for 'dual' Overlapping Concentric Circles
// ============================================================================

interface PrimCircle {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
}

interface PrimLine {
  kind: 'line';
  y: number;
  minX: number;
  maxX: number;
}

type Primitive = PrimCircle | PrimLine;

interface UndirEdge {
  u: number;
  v: number;
  isArc: boolean;
  cx: number;
  cy: number;
  r: number;
  thetaU: number;
  thetaV: number;
  ccwSweep: number; // > 0 moving u -> v along CCW arc
}

interface HalfEdge {
  id: number;
  u: number;
  v: number;
  twin: number;
  outAngle: number;
  curv: number;
  edgeIdx: number;
  forward: boolean;
}

function normAngle(a: number): number {
  let r = a % TAU;
  if (r < 0) r += TAU;
  if (r >= TAU - 1e-10) r = 0;
  return r;
}

function intersectCircleCircle(a: PrimCircle, b: PrimCircle): Pt[] {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6 || d > a.r + b.r + 1e-6 || d < Math.abs(a.r - b.r) - 1e-6) return [];
  if (d >= a.r + b.r - 1e-6 || d <= Math.abs(a.r - b.r) + 1e-6) {
    const ux = dx / d;
    const uy = dy / d;
    return [[a.cx + ux * a.r, a.cy + uy * a.r]];
  }
  const ex = (a.r * a.r - b.r * b.r + d * d) / (2 * d);
  const hSq = Math.max(0, a.r * a.r - ex * ex);
  const h = Math.sqrt(hSq);
  const xm = a.cx + (ex * dx) / d;
  const ym = a.cy + (ex * dy) / d;
  const rx = (-dy * h) / d;
  const ry = (dx * h) / d;
  if (h < 1e-6) return [[xm, ym]];
  return [
    [xm + rx, ym + ry],
    [xm - rx, ym - ry]
  ];
}

function intersectCircleLine(c: PrimCircle, line: PrimLine): Pt[] {
  const dy = line.y - c.cy;
  if (Math.abs(dy) > c.r + 1e-6) return [];
  const dxSq = Math.max(0, c.r * c.r - dy * dy);
  const dx = Math.sqrt(dxSq);
  if (dx < 1e-6) return [[c.cx, line.y]];
  return [
    [c.cx - dx, line.y],
    [c.cx + dx, line.y]
  ];
}

function buildDualGrid(grid: GridState): GridBuildResult {
  const nRings = Math.max(2, Math.min(6, Math.round(grid.dualRings)));
  const off = Math.max(0, Math.min(0.62, grid.dualOffset));
  const rMax = 0.68;

  const radii: number[] = [];
  for (let k = 1; k <= nRings; k++) {
    radii.push((rMax * k) / nRings);
  }

  const circles: PrimCircle[] = [];
  const guides: Array<{ cx: number; cy: number; r: number }> = [];
  for (const r of radii) {
    circles.push({ kind: 'circle', cx: -off, cy: 0, r });
    guides.push({ cx: -off, cy: 0, r });
  }
  if (off > 1e-4) {
    for (const r of radii) {
      circles.push({ kind: 'circle', cx: off, cy: 0, r });
      guides.push({ cx: off, cy: 0, r });
    }
  } else {
    for (const r of radii) {
      guides.push({ cx: 0, cy: 0, r });
    }
  }

  const line: PrimLine = { kind: 'line', y: 0, minX: -off - rMax, maxX: off + rMax };
  const prims: Primitive[] = [...circles, line];

  // Canonical deduplicated vertex table
  const verts: Pt[] = [];
  const getVert = (x: number, y: number): number => {
    const yy = Math.abs(y) < 1e-7 ? 0 : y;
    const xx = Math.abs(x) < 1e-7 ? 0 : x;
    for (let i = 0; i < verts.length; i++) {
      if (Math.hypot(verts[i][0] - xx, verts[i][1] - yy) < 2e-5) {
        return i;
      }
    }
    verts.push([xx, yy]);
    return verts.length - 1;
  };

  // Track intersection vertex IDs per primitive
  const primVerts: number[][] = prims.map(() => []);
  const addPrimVert = (pi: number, vid: number) => {
    const arr = primVerts[pi];
    if (!arr.includes(vid)) arr.push(vid);
  };

  for (let i = 0; i < prims.length; i++) {
    for (let j = i + 1; j < prims.length; j++) {
      const a = prims[i];
      const b = prims[j];
      let hits: Pt[] = [];
      if (a.kind === 'circle' && b.kind === 'circle') {
        hits = intersectCircleCircle(a, b);
      } else if (a.kind === 'circle' && b.kind === 'line') {
        hits = intersectCircleLine(a, b);
      }
      for (const h of hits) {
        const vid = getVert(h[0], h[1]);
        addPrimVert(i, vid);
        addPrimVert(j, vid);
      }
    }
  }

  // Split primitives into undirected edges
  const edges: UndirEdge[] = [];
  for (let pi = 0; pi < prims.length; pi++) {
    const prim = prims[pi];
    const vids = primVerts[pi];
    if (prim.kind === 'circle') {
      if (vids.length < 2) continue;
      const angled = vids
        .map((vid) => ({
          vid,
          a: normAngle(Math.atan2(verts[vid][1] - prim.cy, verts[vid][0] - prim.cx))
        }))
        .sort((p, q) => p.a - q.a);

      // Deduplicate identical angles
      const unique: Array<{ vid: number; a: number }> = [];
      for (const item of angled) {
        if (unique.length === 0 || (item.a - unique[unique.length - 1].a > 1e-5 && item.vid !== unique[unique.length - 1].vid)) {
          unique.push(item);
        }
      }
      if (unique.length >= 2 && TAU - unique[unique.length - 1].a + unique[0].a <= 1e-5) {
        unique.pop();
      }

      for (let k = 0; k < unique.length; k++) {
        const p0 = unique[k];
        const p1 = unique[(k + 1) % unique.length];
        if (p0.vid === p1.vid) continue;
        let sweep = p1.a - p0.a;
        if (sweep <= 0) sweep += TAU;
        if (sweep < 1e-5) continue;
        edges.push({
          u: p0.vid,
          v: p1.vid,
          isArc: true,
          cx: prim.cx,
          cy: prim.cy,
          r: prim.r,
          thetaU: p0.a,
          thetaV: p1.a,
          ccwSweep: sweep
        });
      }
    } else {
      const sorted = vids.slice().sort((a, b) => verts[a][0] - verts[b][0]);
      for (let k = 0; k + 1 < sorted.length; k++) {
        const u = sorted[k];
        const v = sorted[k + 1];
        if (u === v) continue;
        if (Math.hypot(verts[v][0] - verts[u][0], verts[v][1] - verts[u][1]) < 2e-5) continue;
        edges.push({
          u,
          v,
          isArc: false,
          cx: 0,
          cy: 0,
          r: 0,
          thetaU: 0,
          thetaV: 0,
          ccwSweep: 0
        });
      }
    }
  }

  // Create directed half-edges
  const halfEdges: HalfEdge[] = [];
  const outgoing: number[][] = verts.map(() => []);

  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei];
    const id1 = halfEdges.length;
    const id2 = id1 + 1;
    let ang1: number;
    let ang2: number;
    let curv1: number;
    let curv2: number;

    if (e.isArc) {
      ang1 = normAngle(e.thetaU + Math.PI * 0.5); // CCW tangent at u
      ang2 = normAngle(e.thetaV - Math.PI * 0.5); // CW tangent at v
      curv1 = 1 / e.r;
      curv2 = -1 / e.r;
    } else {
      const dx = verts[e.v][0] - verts[e.u][0];
      const dy = verts[e.v][1] - verts[e.u][1];
      ang1 = normAngle(Math.atan2(dy, dx));
      ang2 = normAngle(ang1 + Math.PI);
      curv1 = 0;
      curv2 = 0;
    }

    halfEdges.push({ id: id1, u: e.u, v: e.v, twin: id2, outAngle: ang1, curv: curv1, edgeIdx: ei, forward: true });
    halfEdges.push({ id: id2, u: e.v, v: e.u, twin: id1, outAngle: ang2, curv: curv2, edgeIdx: ei, forward: false });
    outgoing[e.u].push(id1);
    outgoing[e.v].push(id2);
  }

  // Sort outgoing half-edges at every vertex ascending by (angle, curvature)
  // Ties in tangent angle (tangencies) break by signed curvature so sweeping CW picks highest CCW curvature first!
  const snapZero = (a: number) => (a < 1e-5 || a > TAU - 1e-5 ? 0 : a);
  const rank = new Int32Array(halfEdges.length);
  for (let vi = 0; vi < verts.length; vi++) {
    const list = outgoing[vi];
    list.sort((a, b) => {
      const ha = halfEdges[a];
      const hb = halfEdges[b];
      const aa = snapZero(ha.outAngle);
      const ab = snapZero(hb.outAngle);
      const diff = aa - ab;
      if (Math.abs(diff) > 1e-4) return diff;
      return ha.curv - hb.curv;
    });
    for (let k = 0; k < list.length; k++) {
      rank[list[k]] = k;
    }
  }

  // Trace minimal faces (face lies to the LEFT of every half-edge)
  const visited = new Uint8Array(halfEdges.length);
  const cells: GridCell[] = [];
  const usedKeys = new Set<string>();

  const ringIndex = (dist: number): number => {
    for (let k = 0; k < radii.length; k++) {
      if (dist < radii[k] - 1e-6) return k;
    }
    return radii.length;
  };

  for (let start = 0; start < halfEdges.length; start++) {
    if (visited[start]) continue;
    const poly: Pt[] = [];
    let cur = start;
    let guard = 0;
    while (!visited[cur] && guard < halfEdges.length + 4) {
      visited[cur] = 1;
      guard++;
      const h = halfEdges[cur];
      const e = edges[h.edgeIdx];

      if (e.isArc) {
        const steps = Math.max(4, Math.ceil(e.ccwSweep / (Math.PI / 28)));
        if (h.forward) {
          for (let s = 0; s < steps; s++) {
            const a = e.thetaU + (e.ccwSweep * s) / steps;
            poly.push([e.cx + Math.cos(a) * e.r, e.cy + Math.sin(a) * e.r]);
          }
        } else {
          for (let s = 0; s < steps; s++) {
            const a = e.thetaU + e.ccwSweep * (1 - s / steps);
            poly.push([e.cx + Math.cos(a) * e.r, e.cy + Math.sin(a) * e.r]);
          }
        }
      } else {
        poly.push([verts[h.u][0], verts[h.u][1]]);
      }

      const list = outgoing[h.v];
      const deg = list.length;
      if (deg === 0) break;
      const twinPos = rank[h.twin];
      cur = list[(twinPos - 1 + deg) % deg];
      if (cur === start) break;
    }

    const cleaned = cleanPoly(poly, 1e-5);
    const area = signedArea(cleaned);
    // Keep strictly bounded CCW interior faces (unbounded outer face is CW with negative area)
    if (area < 1e-4 || cleaned.length < 3) continue;

    const pt = deepInteriorPoint(cleaned);
    const dL = Math.hypot(pt[0] + off, pt[1]);
    const dR = Math.hypot(pt[0] - off, pt[1]);
    const r1 = ringIndex(dL);
    const r2 = ringIndex(dR);
    const sy = pt[1] >= 0 ? '1' : '0';

    let key = `d:${r1}:${r2}:${sy}`;
    if (usedKeys.has(key)) {
      let suffix = 2;
      while (usedKeys.has(`${key}:${suffix}`)) suffix++;
      key = `${key}:${suffix}`;
    }
    usedKeys.add(key);

    cells.push({ key, pts: cleaned, pt, area });
  }

  // Deduplicated snap points (all intersection vertices + circle centers)
  const snapPoints: Pt[] = [...verts];
  const addSnap = (x: number, y: number) => {
    for (const s of snapPoints) {
      if (Math.hypot(s[0] - x, s[1] - y) < 1e-4) return;
    }
    snapPoints.push([x, y]);
  };
  addSnap(0, 0);
  addSnap(-off, 0);
  addSnap(off, 0);

  return { cells, snapPoints, guides: { circles2: guides } };
}

// ============================================================================
// Polar, Iso, Hex, Swiss Grids
// ============================================================================

function buildPolarGrid(grid: GridState): GridBuildResult {
  const rings = Math.max(2, Math.min(7, Math.round(grid.polarRings)));
  const spokes = Math.max(4, Math.min(24, Math.round(grid.polarSpokes)));
  const rMax = 0.88;
  const radii: number[] = [];
  const guides: Array<{ cx: number; cy: number; r: number }> = [];
  for (let i = 1; i <= rings; i++) {
    const r = (rMax * i) / rings;
    radii.push(r);
    guides.push({ cx: 0, cy: 0, r });
  }

  const cells: GridCell[] = [];
  const snapPoints: Pt[] = [[0, 0]];

  // Center disc (p:0:0)
  const r0 = radii[0];
  const centerSegs = Math.max(24, spokes * 3);
  const centerPts: Pt[] = [];
  for (let k = 0; k < centerSegs; k++) {
    const a = (TAU * k) / centerSegs;
    centerPts.push([Math.cos(a) * r0, Math.sin(a) * r0]);
  }
  cells.push({ key: 'p:0:0', pts: centerPts, pt: [0, 0], area: signedArea(centerPts) });

  // Outer annular sectors
  const dA = TAU / spokes;
  for (let ri = 1; ri < rings; ri++) {
    const rIn = radii[ri - 1];
    const rOut = radii[ri];
    const arcSteps = Math.max(4, Math.ceil(dA / (Math.PI / 20)));
    for (let si = 0; si < spokes; si++) {
      const a0 = si * dA;
      const a1 = (si + 1) * dA;
      const pts: Pt[] = [];
      for (let s = 0; s <= arcSteps; s++) {
        const a = a0 + (dA * s) / arcSteps;
        pts.push([Math.cos(a) * rOut, Math.sin(a) * rOut]);
      }
      for (let s = arcSteps; s >= 0; s--) {
        const a = a0 + (dA * s) / arcSteps;
        pts.push([Math.cos(a) * rIn, Math.sin(a) * rIn]);
      }
      const cleaned = cleanPoly(pts, 1e-5);
      const midA = (a0 + a1) * 0.5;
      const midR = (rIn + rOut) * 0.5;
      cells.push({
        key: `p:${ri}:${si}`,
        pts: cleaned,
        pt: [Math.cos(midA) * midR, Math.sin(midA) * midR],
        area: signedArea(cleaned)
      });
    }
  }

  for (let i = 0; i < radii.length; i++) {
    const r = radii[i];
    for (let si = 0; si < spokes; si++) {
      const a = si * dA;
      snapPoints.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  }

  return { cells, snapPoints, guides: { circles2: guides } };
}

function buildIsoGrid(grid: GridState): GridBuildResult {
  const N = Math.max(2, Math.min(6, Math.round(grid.isoSize)));
  const s = 0.9 / N;
  const h = (s * Math.sqrt(3)) * 0.5;

  const toXY = (i: number, j: number): Pt => [i * s + j * (s * 0.5), j * h];
  const inHex = (i: number, j: number): boolean =>
    Math.abs(i) <= N && Math.abs(j) <= N && Math.abs(i + j) <= N;

  const cells: GridCell[] = [];
  const snapPoints: Pt[] = [];

  for (let i = -N - 1; i <= N + 1; i++) {
    for (let j = -N - 1; j <= N + 1; j++) {
      if (inHex(i, j)) {
        snapPoints.push(toXY(i, j));
      }

      // Up equilateral triangle
      if (inHex(i, j) && inHex(i + 1, j) && inHex(i, j + 1)) {
        const p0 = toXY(i, j);
        const p1 = toXY(i + 1, j);
        const p2 = toXY(i, j + 1);
        const pts = ensureCCW([p0, p1, p2]);
        cells.push({
          key: `t:u:${i}:${j}`,
          pts,
          pt: [(p0[0] + p1[0] + p2[0]) / 3, (p0[1] + p1[1] + p2[1]) / 3],
          area: signedArea(pts)
        });
      }

      // Down equilateral triangle
      if (inHex(i + 1, j) && inHex(i + 1, j + 1) && inHex(i, j + 1)) {
        const p0 = toXY(i + 1, j);
        const p1 = toXY(i + 1, j + 1);
        const p2 = toXY(i, j + 1);
        const pts = ensureCCW([p0, p1, p2]);
        cells.push({
          key: `t:d:${i}:${j}`,
          pts,
          pt: [(p0[0] + p1[0] + p2[0]) / 3, (p0[1] + p1[1] + p2[1]) / 3],
          area: signedArea(pts)
        });
      }
    }
  }

  return { cells, snapPoints, guides: { circles2: [] } };
}

function buildHexGrid(grid: GridState): GridBuildResult {
  const rings = Math.max(1, Math.min(5, Math.round(grid.hexRings)));
  const hr = 0.86 / (rings * Math.sqrt(3) + 1.0);
  const cells: GridCell[] = [];
  const snapPoints: Pt[] = [];

  const addSnap = (x: number, y: number) => {
    for (const s of snapPoints) {
      if (Math.hypot(s[0] - x, s[1] - y) < 1e-4) return;
    }
    snapPoints.push([x, y]);
  };

  for (let q = -rings; q <= rings; q++) {
    for (let r = -rings; r <= rings; r++) {
      if (Math.abs(q + r) > rings) continue;
      const cx = hr * Math.sqrt(3) * (q + r * 0.5);
      const cy = hr * 1.5 * r;
      const pts: Pt[] = [];
      for (let k = 0; k < 6; k++) {
        const a = ((30 + 60 * k) * Math.PI) / 180;
        const px = cx + Math.cos(a) * hr;
        const py = cy + Math.sin(a) * hr;
        pts.push([px, py]);
        addSnap(px, py);
      }
      addSnap(cx, cy);
      cells.push({
        key: `h:${q}:${r}`,
        pts: ensureCCW(pts),
        pt: [cx, cy],
        area: signedArea(pts)
      });
    }
  }

  return { cells, snapPoints, guides: { circles2: [] } };
}

function buildSwissGrid(grid: GridState): GridBuildResult {
  const n = Math.max(2, Math.min(9, Math.round(grid.swissSize)));
  const span = 1.68;
  const half = span * 0.5;
  const step = span / n;
  const cells: GridCell[] = [];
  const snapPoints: Pt[] = [];

  for (let iy = 0; iy <= n; iy++) {
    for (let ix = 0; ix <= n; ix++) {
      snapPoints.push([-half + ix * step, -half + iy * step]);
    }
  }

  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      const x0 = -half + ix * step;
      const y0 = -half + iy * step;
      const x1 = x0 + step;
      const y1 = y0 + step;
      const bl: Pt = [x0, y0];
      const br: Pt = [x1, y0];
      const tr: Pt = [x1, y1];
      const tl: Pt = [x0, y1];

      if (!grid.swissDiag) {
        const pts: Pt[] = [bl, br, tr, tl];
        cells.push({
          key: `s:${ix}:${iy}`,
          pts,
          pt: [(x0 + x1) * 0.5, (y0 + y1) * 0.5],
          area: signedArea(pts)
        });
      } else {
        const c: Pt = [(x0 + x1) * 0.5, (y0 + y1) * 0.5];
        snapPoints.push(c);
        const tris: Pt[][] = [
          [bl, br, c],
          [br, tr, c],
          [tr, tl, c],
          [tl, bl, c]
        ];
        for (let t = 0; t < 4; t++) {
          const pts = ensureCCW(tris[t]);
          cells.push({
            key: `s:${ix}:${iy}:${t}`,
            pts,
            pt: [
              (pts[0][0] + pts[1][0] + pts[2][0]) / 3,
              (pts[0][1] + pts[1][1] + pts[2][1]) / 3
            ],
            area: signedArea(pts)
          });
        }
      }
    }
  }

  return { cells, snapPoints, guides: { circles2: [] } };
}

export function generateGridCells(grid: GridState): GridBuildResult {
  switch (grid.mode) {
    case 'dual':
      return buildDualGrid(grid);
    case 'polar':
      return buildPolarGrid(grid);
    case 'iso':
      return buildIsoGrid(grid);
    case 'hex':
      return buildHexGrid(grid);
    case 'swiss':
      return buildSwissGrid(grid);
  }
}

export function getSymmetricCellKeys(baseCell: GridCell | null, cells: GridCell[], grid: GridState): string[] {
  if (!baseCell) return [];
  const result = new Set<string>([baseCell.key]);
  if (grid.symmetry === 'off') return Array.from(result);

  const findMatch = (tx: number, ty: number): string | null => {
    for (let i = 0; i < cells.length; i++) {
      if (pointInPoly(tx, ty, cells[i].pts)) return cells[i].key;
    }
    let bestKey: string | null = null;
    let bestDist = 0.09 * 0.09;
    for (let i = 0; i < cells.length; i++) {
      const dx = cells[i].pt[0] - tx;
      const dy = cells[i].pt[1] - ty;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDist) {
        bestDist = d2;
        bestKey = cells[i].key;
      }
    }
    return bestKey;
  };

  const [bx, by] = baseCell.pt;

  if (grid.symmetry === 'mirror') {
    const mk = findMatch(-bx, by);
    if (mk) result.add(mk);
    return Array.from(result);
  }

  // 'radial' symmetry matched to lattice fold count
  let folds = 4;
  if (grid.mode === 'iso' || grid.mode === 'hex') {
    folds = 6;
  } else if (grid.mode === 'polar') {
    if (grid.polarSpokes % 6 === 0) folds = 6;
    else if (grid.polarSpokes % 4 === 0) folds = 4;
    else folds = Math.max(2, Math.floor(grid.polarSpokes / 2));
  } else if (grid.mode === 'dual') {
    // Dihedral 4-way reflection preserves horizontal/vertical dual-circle symmetry
    const candidates: Pt[] = [
      [-bx, by],
      [-bx, -by],
      [bx, -by]
    ];
    for (const [cx, cy] of candidates) {
      const mk = findMatch(cx, cy);
      if (mk) result.add(mk);
    }
    return Array.from(result);
  }

  for (let k = 1; k < folds; k++) {
    const a = (TAU * k) / folds;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const tx = bx * ca - by * sa;
    const ty = bx * sa + by * ca;
    const mk = findMatch(tx, ty);
    if (mk) result.add(mk);
  }
  return Array.from(result);
}

// ============================================================================
// G1 Tangent-Continuous Circular Arc Chain & Ribbon Builder
// ============================================================================

export function sampleArcChain(knots: Pt[]): Pt[] {
  if (knots.length <= 1) return knots.map((p) => [p[0], p[1]]);
  if (knots.length === 2) {
    const p0 = knots[0];
    const p1 = knots[1];
    return [
      [p0[0], p0[1]],
      [p1[0], p1[1]]
    ];
  }

  // Choose initial tangent at knots[0] from circumcircle through first 3 knots if non-collinear
  let tx = knots[1][0] - knots[0][0];
  let ty = knots[1][1] - knots[0][1];
  const initLen = Math.hypot(tx, ty) || 1;
  tx /= initLen;
  ty /= initLen;

  const a = knots[0];
  const b = knots[1];
  const c = knots[2];
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) > 1e-4) {
    const a2 = a[0] * a[0] + a[1] * a[1];
    const b2 = b[0] * b[0] + b[1] * b[1];
    const c2 = c[0] * c[0] + c[1] * c[1];
    const ux = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d;
    const uy = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d;
    const rx = a[0] - ux;
    const ry = a[1] - uy;
    const rLen = Math.hypot(rx, ry);
    if (rLen > 1e-4) {
      // Tangent perpendicular to radius aligned toward b
      const lx = -ry / rLen;
      const ly = rx / rLen;
      const dot = lx * (b[0] - a[0]) + ly * (b[1] - a[1]);
      tx = dot >= 0 ? lx : -lx;
      ty = dot >= 0 ? ly : -ly;
    }
  }

  const out: Pt[] = [[knots[0][0], knots[0][1]]];
  for (let i = 0; i < knots.length - 1; i++) {
    const p0 = knots[i];
    const p1 = knots[i + 1];
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const L = Math.hypot(dx, dy);
    if (L < 1e-5) continue;

    const ux = dx / L;
    const uy = dy / L;
    const cosA = Math.max(-1, Math.min(1, tx * ux + ty * uy));
    const sinA = tx * uy - ty * ux;

    if (Math.abs(sinA) < 1e-3 || Math.abs(Math.atan2(sinA, cosA)) > Math.PI * 0.82) {
      // Near-collinear or extreme loop-back: clean linear segment
      out.push([p1[0], p1[1]]);
      tx = ux;
      ty = uy;
      continue;
    }

    const alpha = Math.atan2(sinA, cosA);
    const sweep = 2 * alpha;
    const R = L / (2 * sinA);
    // Center along left normal (-ty, tx) scaled by signed R
    const cx = p0[0] + R * -ty;
    const cy = p0[1] + R * tx;
    const startAng = Math.atan2(p0[1] - cy, p0[0] - cx);
    const steps = Math.max(8, Math.ceil(Math.abs(sweep) / (Math.PI / 18)));
    const absR = Math.abs(R);

    for (let s = 1; s <= steps; s++) {
      const ang = startAng + (sweep * s) / steps;
      out.push([cx + Math.cos(ang) * absR, cy + Math.sin(ang) * absR]);
    }

    // Rotate tangent by full arc sweep for exact G1 continuity into next span
    const cs = Math.cos(sweep);
    const sn = Math.sin(sweep);
    const ntx = cs * tx - sn * ty;
    const nty = sn * tx + cs * ty;
    const nlen = Math.hypot(ntx, nty) || 1;
    tx = ntx / nlen;
    ty = nty / nlen;
  }

  return out;
}

export function polylineToRibbon(rawPts: Pt[], halfW: number): Pt[] | null {
  const pts = cleanPoly(rawPts, 1e-5);
  if (pts.length < 2 || halfW <= 1e-5) return null;

  const segNormals: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dy) || 1;
    segNormals.push([-dy / len, dx / len]);
  }

  const left: Pt[] = [];
  const right: Pt[] = [];

  for (let i = 0; i < pts.length; i++) {
    let nx: number;
    let ny: number;
    let miter = halfW;

    if (i === 0) {
      nx = segNormals[0][0];
      ny = segNormals[0][1];
    } else if (i === pts.length - 1) {
      nx = segNormals[segNormals.length - 1][0];
      ny = segNormals[segNormals.length - 1][1];
    } else {
      const n0 = segNormals[i - 1];
      const n1 = segNormals[i];
      let bx = n0[0] + n1[0];
      let by = n0[1] + n1[1];
      const blen = Math.hypot(bx, by);
      if (blen < 1e-5) {
        nx = n1[0];
        ny = n1[1];
      } else {
        nx = bx / blen;
        ny = by / blen;
        const dot = nx * n1[0] + ny * n1[1];
        miter = dot > 0.35 ? Math.min(halfW / dot, halfW * 2.2) : halfW * 2.2;
      }
    }

    left.push([pts[i][0] + nx * miter, pts[i][1] + ny * miter]);
    right.push([pts[i][0] - nx * miter, pts[i][1] - ny * miter]);
  }

  const out: Pt[] = [...left];

  // Rounded end cap at end of polyline
  const end = pts[pts.length - 1];
  const endN = segNormals[segNormals.length - 1];
  const endStart = Math.atan2(endN[1], endN[0]);
  const capSteps = 7;
  for (let s = 1; s < capSteps; s++) {
    const a = endStart - (Math.PI * s) / capSteps;
    out.push([end[0] + Math.cos(a) * halfW, end[1] + Math.sin(a) * halfW]);
  }

  // Right side backwards
  for (let i = right.length - 1; i >= 0; i--) {
    out.push(right[i]);
  }

  // Rounded start cap at beginning of polyline
  const start = pts[0];
  const startN = segNormals[0];
  const startAng = Math.atan2(-startN[1], -startN[0]);
  for (let s = 1; s < capSteps; s++) {
    const a = startAng - (Math.PI * s) / capSteps;
    out.push([start[0] + Math.cos(a) * halfW, start[1] + Math.sin(a) * halfW]);
  }

  const cleaned = ensureCCW(cleanPoly(out, 1e-5));
  return cleaned.length >= 3 && Math.abs(signedArea(cleaned)) > 1e-7 ? cleaned : null;
}

// ============================================================================
// Presets & Group Polygon Extraction
// ============================================================================

export type GridPresetId = 'venn' | 'iris' | 'prism' | 'hex-reactor' | 'swiss-totem';

export function getPresetGridFill(formId: GridPresetId): {
  gridPatch: Partial<GridState>;
  filled: Record<string, 'A' | 'B'>;
} {
  const filled: Record<string, 'A' | 'B'> = {};

  if (formId === 'hex-reactor') {
    const gridPatch: Partial<GridState> = {
      mode: 'hex',
      symmetry: 'radial',
      hexRings: 2,
      depth: 0.30,
      bevel: 0.80,
      gap: 0.022
    };
    // Center core
    filled['h:0:0'] = 'B';
    // 3 inner spokes nestled between the outer chevron shields (60°, 180°, 300°)
    filled['h:0:1'] = 'A';
    filled['h:-1:0'] = 'A';
    filled['h:1:-1'] = 'A';
    // 3 symmetrical outer chevron shields (centered at 0°, 120°, 240°)
    filled['h:2:-1'] = 'A';
    filled['h:2:0'] = 'B';
    filled['h:1:1'] = 'A';

    filled['h:-1:2'] = 'A';
    filled['h:-2:2'] = 'B';
    filled['h:-2:1'] = 'A';

    filled['h:-1:-1'] = 'A';
    filled['h:0:-2'] = 'B';
    filled['h:1:-2'] = 'A';

    return { gridPatch, filled };
  }

  if (formId === 'swiss-totem') {
    const gridPatch: Partial<GridState> = {
      mode: 'swiss',
      symmetry: 'radial',
      swissSize: 5,
      swissDiag: false,
      depth: 0.30,
      bevel: 0.78,
      gap: 0.028
    };
    // Floating focal core block
    filled['s:2:2'] = 'B';
    // 4 cardinal accent keystones
    filled['s:2:4'] = 'B';
    filled['s:4:2'] = 'B';
    filled['s:2:0'] = 'B';
    filled['s:0:2'] = 'B';
    // 8 crisp chamfered Swiss frame blocks around an open architectural ring
    const frameA: Array<[number, number]> = [
      [1, 4], [3, 4],
      [4, 3], [4, 1],
      [3, 0], [1, 0],
      [0, 1], [0, 3]
    ];
    for (const [ix, iy] of frameA) {
      filled[`s:${ix}:${iy}`] = 'A';
    }

    return { gridPatch, filled };
  }

  if (formId === 'venn') {
    const gridPatch: Partial<GridState> = {
      mode: 'dual',
      symmetry: 'mirror',
      dualOffset: 0.30,
      dualRings: 4,
      depth: 0.28,
      bevel: 0.80,
      gap: 0.022
    };
    const dummy: GridState = {
      mode: 'dual',
      tool: 'cells',
      symmetry: 'mirror',
      activeGroup: 'A',
      dualOffset: 0.30,
      dualRings: 4,
      polarRings: 4,
      polarSpokes: 12,
      isoSize: 3,
      hexRings: 2,
      swissSize: 5,
      swissDiag: true,
      depth: 0.28,
      bevel: 0.80,
      gap: 0.022,
      arcWidth: 0.085,
      arcFillMode: 'stroke',
      filled: {},
      arcStrokes: []
    };
    const built = buildDualGrid(dummy);
    for (const c of built.cells) {
      const parts = c.key.split(':');
      const r1 = Number(parts[1]);
      const r2 = Number(parts[2]);
      // Central glowing vesica piscis lens (bold core that stays lively as dualOffset morphs!)
      if (r1 <= 2 && r2 <= 2 && !(r1 === 2 && r2 === 2)) {
        filled[c.key] = 'B';
      } else if ((r1 === 2 || r1 === 3) && r2 >= 3) {
        // Bold left outer crescent sweeps
        filled[c.key] = 'A';
      } else if ((r2 === 2 || r2 === 3) && r1 >= 3) {
        // Bold right outer crescent sweeps
        filled[c.key] = 'A';
      }
    }
    return { gridPatch, filled };
  }

  if (formId === 'iris') {
    const gridPatch: Partial<GridState> = {
      mode: 'polar',
      symmetry: 'radial',
      polarRings: 4,
      polarSpokes: 12,
      depth: 0.26,
      bevel: 0.78,
      gap: 0.022
    };
    filled['p:0:0'] = 'B';
    for (let si = 0; si < 12; si++) {
      if (si % 2 === 0) {
        filled[`p:1:${si}`] = 'A';
        filled[`p:2:${(si + 1) % 12}`] = 'A';
        filled[`p:3:${(si + 2) % 12}`] = 'A';
      } else if (si % 4 === 1) {
        filled[`p:3:${si}`] = 'B';
      }
    }
    return { gridPatch, filled };
  }

  // 'prism'
  const gridPatch: Partial<GridState> = {
    mode: 'iso',
    symmetry: 'radial',
    isoSize: 3,
    depth: 0.32,
    bevel: 0.76,
    gap: 0.020
  };
  const dummyIso: GridState = {
    mode: 'iso',
    tool: 'cells',
    symmetry: 'radial',
    activeGroup: 'A',
    dualOffset: 0.30,
    dualRings: 4,
    polarRings: 4,
    polarSpokes: 12,
    isoSize: 3,
    hexRings: 2,
    swissSize: 5,
    swissDiag: true,
    depth: 0.32,
    bevel: 0.76,
    gap: 0.020,
    arcWidth: 0.085,
    arcFillMode: 'stroke',
    filled: {},
    arcStrokes: []
  };
  const builtIso = buildIsoGrid(dummyIso);
  for (const c of builtIso.cells) {
    const r = Math.hypot(c.pt[0], c.pt[1]);
    const ang = normAngle(Math.atan2(c.pt[1], c.pt[0]));
    const sector = Math.floor((ang + Math.PI / 6) / (TAU / 6)) % 6;
    if (r < 0.25) {
      filled[c.key] = 'B';
    } else if (r >= 0.25 && r < 0.56 && sector % 2 === 0) {
      filled[c.key] = 'A';
    } else if (r >= 0.56 && r < 0.85 && sector % 2 === 1) {
      filled[c.key] = 'A';
    }
  }
  return { gridPatch, filled };
}

export function getGroupPolygons(groupKey: 'A' | 'B', cells: GridCell[], grid: GridState): Pt[][] {
  const polys: Pt[][] = [];
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (grid.filled[c.key] === groupKey) {
      polys.push(ensureCCW(c.pts));
    }
  }

  for (let i = 0; i < grid.arcStrokes.length; i++) {
    const st = grid.arcStrokes[i];
    if (st.group !== groupKey) continue;
    const sampled = sampleArcChain(st.knots);
    if (st.fillMode === 'fill' && sampled.length >= 3) {
      const cleaned = ensureCCW(cleanPoly(sampled, 1e-5));
      if (cleaned.length >= 3 && signedArea(cleaned) > 1e-6) {
        polys.push(cleaned);
      }
    } else {
      const ribbon = polylineToRibbon(sampled, Math.max(0.01, st.width * 0.5));
      if (ribbon) polys.push(ribbon);
    }
  }

  return polys;
}

// ============================================================================
// Lightweight SVG -> Normalized Y-Up Polygons Parser
// ============================================================================

function sampleQuadBezier(p0: Pt, p1: Pt, p2: Pt, steps = 8): Pt[] {
  const pts: Pt[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push([
      mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0],
      mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1]
    ]);
  }
  return pts;
}

function sampleCubicBezier(p0: Pt, p1: Pt, p2: Pt, p3: Pt, steps = 10): Pt[] {
  const pts: Pt[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push([
      mt * mt * mt * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t * t * t * p3[0],
      mt * mt * mt * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t * t * t * p3[1]
    ]);
  }
  return pts;
}

function sampleSvgArc(
  x1: number,
  y1: number,
  rxRaw: number,
  ryRaw: number,
  xAxisRotDeg: number,
  largeArcFlag: number,
  sweepFlag: number,
  x2: number,
  y2: number
): Pt[] {
  let rx = Math.abs(rxRaw);
  let ry = Math.abs(ryRaw);
  if (rx < 1e-6 || ry < 1e-6 || Math.hypot(x2 - x1, y2 - y1) < 1e-6) return [[x2, y2]];

  const phi = (xAxisRotDeg * Math.PI) / 180;
  const cPhi = Math.cos(phi);
  const sPhi = Math.sin(phi);

  const dx = (x1 - x2) * 0.5;
  const dy = (y1 - y2) * 0.5;
  const x1p = cPhi * dx + sPhi * dy;
  const y1p = -sPhi * dx + cPhi * dy;

  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) {
    const s = Math.sqrt(lam);
    rx *= s;
    ry *= s;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const x1p2 = x1p * x1p;
  const y1p2 = y1p * y1p;
  const sign = largeArcFlag === sweepFlag ? -1 : 1;
  const num = Math.max(0, rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2);
  const den = rx2 * y1p2 + ry2 * x1p2 || 1e-12;
  const coef = sign * Math.sqrt(num / den);

  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * (-(ry * x1p) / rx);
  const cx = cPhi * cxp - sPhi * cyp + (x1 + x2) * 0.5;
  const cy = sPhi * cxp + cPhi * cyp + (y1 + y2) * 0.5;

  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const mag = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1;
    const ang = Math.acos(Math.max(-1, Math.min(1, dot / mag)));
    return ux * vy - uy * vx < 0 ? -ang : ang;
  };

  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = angle(
    (x1p - cxp) / rx,
    (y1p - cyp) / ry,
    (-x1p - cxp) / rx,
    (-y1p - cyp) / ry
  );
  if (sweepFlag === 0 && dTheta > 0) dTheta -= TAU;
  if (sweepFlag === 1 && dTheta < 0) dTheta += TAU;

  const steps = Math.max(6, Math.ceil(Math.abs(dTheta) / (Math.PI / 12)));
  const out: Pt[] = [];
  for (let i = 1; i <= steps; i++) {
    const th = theta1 + (dTheta * i) / steps;
    const ex = Math.cos(th) * rx;
    const ey = Math.sin(th) * ry;
    out.push([cPhi * ex - sPhi * ey + cx, sPhi * ex + cPhi * ey + cy]);
  }
  return out;
}

function parseSvgPathD(d: string): Pt[][] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return [];

  const subpaths: Pt[][] = [];
  let curPoly: Pt[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastCmd = '';
  let lastCtrlX = 0;
  let lastCtrlY = 0;

  let idx = 0;
  const isCmd = (s: string) => /^[a-zA-Z]$/.test(s);
  const nextNum = (): number => parseFloat(tokens[idx++] || '0');
  const finishSub = () => {
    if (curPoly.length >= 3) subpaths.push(curPoly);
    curPoly = [];
  };

  let cmd = '';
  while (idx < tokens.length) {
    if (isCmd(tokens[idx])) {
      cmd = tokens[idx++];
    } else if (cmd === 'M') {
      cmd = 'L';
    } else if (cmd === 'm') {
      cmd = 'l';
    }

    switch (cmd) {
      case 'M': {
        finishSub();
        cx = nextNum();
        cy = nextNum();
        sx = cx;
        sy = cy;
        curPoly.push([cx, cy]);
        lastCmd = cmd;
        break;
      }
      case 'm': {
        finishSub();
        cx += nextNum();
        cy += nextNum();
        sx = cx;
        sy = cy;
        curPoly.push([cx, cy]);
        lastCmd = cmd;
        break;
      }
      case 'L': {
        cx = nextNum();
        cy = nextNum();
        curPoly.push([cx, cy]);
        lastCmd = cmd;
        break;
      }
      case 'l': {
        cx += nextNum();
        cy += nextNum();
        curPoly.push([cx, cy]);
        lastCmd = cmd;
        break;
      }
      case 'H': {
        cx = nextNum();
        curPoly.push([cx, cy]);
        lastCmd = cmd;
        break;
      }
      case 'h': {
        cx += nextNum();
        curPoly.push([cx, cy]);
        lastCmd = cmd;
        break;
      }
      case 'V': {
        cy = nextNum();
        curPoly.push([cx, cy]);
        lastCmd = cmd;
        break;
      }
      case 'v': {
        cy += nextNum();
        curPoly.push([cx, cy]);
        lastCmd = cmd;
        break;
      }
      case 'Q': {
        const x1 = nextNum();
        const y1 = nextNum();
        const x2 = nextNum();
        const y2 = nextNum();
        curPoly.push(...sampleQuadBezier([cx, cy], [x1, y1], [x2, y2]));
        lastCtrlX = x1;
        lastCtrlY = y1;
        cx = x2;
        cy = y2;
        lastCmd = cmd;
        break;
      }
      case 'q': {
        const x1 = cx + nextNum();
        const y1 = cy + nextNum();
        const x2 = cx + nextNum();
        const y2 = cy + nextNum();
        curPoly.push(...sampleQuadBezier([cx, cy], [x1, y1], [x2, y2]));
        lastCtrlX = x1;
        lastCtrlY = y1;
        cx = x2;
        cy = y2;
        lastCmd = cmd;
        break;
      }
      case 'T': {
        const isQ = lastCmd === 'Q' || lastCmd === 'q' || lastCmd === 'T' || lastCmd === 't';
        const x1 = isQ ? 2 * cx - lastCtrlX : cx;
        const y1 = isQ ? 2 * cy - lastCtrlY : cy;
        const x2 = nextNum();
        const y2 = nextNum();
        curPoly.push(...sampleQuadBezier([cx, cy], [x1, y1], [x2, y2]));
        lastCtrlX = x1;
        lastCtrlY = y1;
        cx = x2;
        cy = y2;
        lastCmd = cmd;
        break;
      }
      case 't': {
        const isQ = lastCmd === 'Q' || lastCmd === 'q' || lastCmd === 'T' || lastCmd === 't';
        const x1 = isQ ? 2 * cx - lastCtrlX : cx;
        const y1 = isQ ? 2 * cy - lastCtrlY : cy;
        const x2 = cx + nextNum();
        const y2 = cy + nextNum();
        curPoly.push(...sampleQuadBezier([cx, cy], [x1, y1], [x2, y2]));
        lastCtrlX = x1;
        lastCtrlY = y1;
        cx = x2;
        cy = y2;
        lastCmd = cmd;
        break;
      }
      case 'C': {
        const x1 = nextNum();
        const y1 = nextNum();
        const x2 = nextNum();
        const y2 = nextNum();
        const x3 = nextNum();
        const y3 = nextNum();
        curPoly.push(...sampleCubicBezier([cx, cy], [x1, y1], [x2, y2], [x3, y3]));
        lastCtrlX = x2;
        lastCtrlY = y2;
        cx = x3;
        cy = y3;
        lastCmd = cmd;
        break;
      }
      case 'c': {
        const x1 = cx + nextNum();
        const y1 = cy + nextNum();
        const x2 = cx + nextNum();
        const y2 = cy + nextNum();
        const x3 = cx + nextNum();
        const y3 = cy + nextNum();
        curPoly.push(...sampleCubicBezier([cx, cy], [x1, y1], [x2, y2], [x3, y3]));
        lastCtrlX = x2;
        lastCtrlY = y2;
        cx = x3;
        cy = y3;
        lastCmd = cmd;
        break;
      }
      case 'S': {
        const isC = lastCmd === 'C' || lastCmd === 'c' || lastCmd === 'S' || lastCmd === 's';
        const x1 = isC ? 2 * cx - lastCtrlX : cx;
        const y1 = isC ? 2 * cy - lastCtrlY : cy;
        const x2 = nextNum();
        const y2 = nextNum();
        const x3 = nextNum();
        const y3 = nextNum();
        curPoly.push(...sampleCubicBezier([cx, cy], [x1, y1], [x2, y2], [x3, y3]));
        lastCtrlX = x2;
        lastCtrlY = y2;
        cx = x3;
        cy = y3;
        lastCmd = cmd;
        break;
      }
      case 's': {
        const isC = lastCmd === 'C' || lastCmd === 'c' || lastCmd === 'S' || lastCmd === 's';
        const x1 = isC ? 2 * cx - lastCtrlX : cx;
        const y1 = isC ? 2 * cy - lastCtrlY : cy;
        const x2 = cx + nextNum();
        const y2 = cy + nextNum();
        const x3 = cx + nextNum();
        const y3 = cy + nextNum();
        curPoly.push(...sampleCubicBezier([cx, cy], [x1, y1], [x2, y2], [x3, y3]));
        lastCtrlX = x2;
        lastCtrlY = y2;
        cx = x3;
        cy = y3;
        lastCmd = cmd;
        break;
      }
      case 'A': {
        const rx = nextNum();
        const ry = nextNum();
        const rot = nextNum();
        const large = nextNum();
        const sweep = nextNum();
        const x2 = nextNum();
        const y2 = nextNum();
        curPoly.push(...sampleSvgArc(cx, cy, rx, ry, rot, large, sweep, x2, y2));
        cx = x2;
        cy = y2;
        lastCmd = cmd;
        break;
      }
      case 'a': {
        const rx = nextNum();
        const ry = nextNum();
        const rot = nextNum();
        const large = nextNum();
        const sweep = nextNum();
        const x2 = cx + nextNum();
        const y2 = cy + nextNum();
        curPoly.push(...sampleSvgArc(cx, cy, rx, ry, rot, large, sweep, x2, y2));
        cx = x2;
        cy = y2;
        lastCmd = cmd;
        break;
      }
      case 'Z':
      case 'z': {
        cx = sx;
        cy = sy;
        finishSub();
        lastCmd = cmd;
        break;
      }
      default: {
        idx++;
        break;
      }
    }
  }
  finishSub();
  return subpaths;
}

type Affine = [number, number, number, number, number, number]; // [a, b, c, d, e, f]

function mulAffine(m1: Affine, m2: Affine): Affine {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
  ];
}

function parseTransform(attr: string | null): Affine {
  let m: Affine = [1, 0, 0, 1, 0, 0];
  if (!attr) return m;
  const re = /(translate|scale|rotate|matrix)\(([^)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(attr)) !== null) {
    const fn = match[1];
    const nums = match[2].match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g)?.map(parseFloat) || [];
    if (fn === 'translate') {
      m = mulAffine(m, [1, 0, 0, 1, nums[0] || 0, nums[1] || 0]);
    } else if (fn === 'scale') {
      const sx = nums[0] ?? 1;
      const sy = nums[1] ?? sx;
      m = mulAffine(m, [sx, 0, 0, sy, 0, 0]);
    } else if (fn === 'rotate') {
      const deg = nums[0] || 0;
      const rad = (deg * Math.PI) / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      if (nums.length >= 3) {
        const rx = nums[1];
        const ry = nums[2];
        m = mulAffine(m, [1, 0, 0, 1, rx, ry]);
        m = mulAffine(m, [c, s, -s, c, 0, 0]);
        m = mulAffine(m, [1, 0, 0, 1, -rx, -ry]);
      } else {
        m = mulAffine(m, [c, s, -s, c, 0, 0]);
      }
    } else if (fn === 'matrix' && nums.length >= 6) {
      m = mulAffine(m, [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]]);
    }
  }
  return m;
}

function applyAffine(p: Pt, m: Affine): Pt {
  return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
}

function parsePointsList(attr: string): Pt[] {
  const nums = attr.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!nums) return [];
  const pts: Pt[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    pts.push([parseFloat(nums[i]), parseFloat(nums[i + 1])]);
  }
  return pts;
}

export function parseSvgToPolygons(svgText: string): Pt[][] {
  if (!svgText || !svgText.trim()) return [];
  const rawPolys: Pt[][] = [];

  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, 'image/svg+xml');
    const skipTags = new Set(['defs', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'style', 'title', 'desc']);

    const root = doc.documentElement;
    const vbAttr = root?.getAttribute('viewBox') || '';
    const vbNums = vbAttr.match(/[-+]?(?:\d+\.?\d*|\.\d+)/g)?.map(parseFloat) || [];
    const vbW = vbNums.length >= 4 ? vbNums[2] : parseFloat(root?.getAttribute('width') || '0') || 0;
    const vbH = vbNums.length >= 4 ? vbNums[3] : parseFloat(root?.getAttribute('height') || '0') || 0;

    const walk = (el: Element, xf: Affine) => {
      const tag = el.localName || el.tagName.toLowerCase();
      if (skipTags.has(tag)) return;
      const curXf = mulAffine(xf, parseTransform(el.getAttribute('transform')));

      if (tag === 'polygon' || tag === 'polyline') {
        const pts = parsePointsList(el.getAttribute('points') || '');
        if (pts.length >= 3) rawPolys.push(pts.map((p) => applyAffine(p, curXf)));
      } else if (tag === 'rect') {
        const x = parseFloat(el.getAttribute('x') || '0');
        const y = parseFloat(el.getAttribute('y') || '0');
        const w = parseFloat(el.getAttribute('width') || '0');
        const h = parseFloat(el.getAttribute('height') || '0');
        const fillAttr = (el.getAttribute('fill') || '').trim().toLowerCase();
        const isFullCanvasBg =
          vbW > 0 &&
          vbH > 0 &&
          w >= vbW * 0.92 &&
          h >= vbH * 0.92 &&
          (fillAttr === 'none' || fillAttr === 'transparent' || fillAttr === '#fff' || fillAttr === '#ffffff' || fillAttr === 'white' || root.querySelectorAll('path,polygon,circle,ellipse').length > 0);
        if (w > 0 && h > 0 && !isFullCanvasBg) {
          const rx = Math.min(w * 0.5, parseFloat(el.getAttribute('rx') || el.getAttribute('ry') || '0') || 0);
          const ry = Math.min(h * 0.5, parseFloat(el.getAttribute('ry') || el.getAttribute('rx') || '0') || 0);
          if (rx > 0 && ry > 0) {
            const rpts: Pt[] = [];
            const corners: Array<[number, number, number]> = [
              [x + w - rx, y + ry, -Math.PI * 0.5],
              [x + w - rx, y + h - ry, 0],
              [x + rx, y + h - ry, Math.PI * 0.5],
              [x + rx, y + ry, Math.PI]
            ];
            for (const [ccx, ccy, sa] of corners) {
              for (let s = 0; s <= 4; s++) {
                const a = sa + (Math.PI * 0.5 * s) / 4;
                rpts.push(applyAffine([ccx + Math.cos(a) * rx, ccy + Math.sin(a) * ry], curXf));
              }
            }
            rawPolys.push(rpts);
          } else {
            rawPolys.push([
              applyAffine([x, y], curXf),
              applyAffine([x + w, y], curXf),
              applyAffine([x + w, y + h], curXf),
              applyAffine([x, y + h], curXf)
            ]);
          }
        }
      } else if (tag === 'circle') {
        const cx = parseFloat(el.getAttribute('cx') || '0');
        const cy = parseFloat(el.getAttribute('cy') || '0');
        const r = parseFloat(el.getAttribute('r') || '0');
        if (r > 0) {
          const cpts: Pt[] = [];
          const segs = 36;
          for (let i = 0; i < segs; i++) {
            const a = (TAU * i) / segs;
            cpts.push(applyAffine([cx + Math.cos(a) * r, cy + Math.sin(a) * r], curXf));
          }
          rawPolys.push(cpts);
        }
      } else if (tag === 'ellipse') {
        const cx = parseFloat(el.getAttribute('cx') || '0');
        const cy = parseFloat(el.getAttribute('cy') || '0');
        const rx = parseFloat(el.getAttribute('rx') || '0');
        const ry = parseFloat(el.getAttribute('ry') || '0');
        if (rx > 0 && ry > 0) {
          const epts: Pt[] = [];
          const segs = 36;
          for (let i = 0; i < segs; i++) {
            const a = (TAU * i) / segs;
            epts.push(applyAffine([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry], curXf));
          }
          rawPolys.push(epts);
        }
      } else if (tag === 'path') {
        const d = el.getAttribute('d') || '';
        const subs = parseSvgPathD(d);
        for (const sub of subs) {
          rawPolys.push(sub.map((p) => applyAffine(p, curXf)));
        }
      }

      for (let i = 0; i < el.children.length; i++) {
        walk(el.children[i], curXf);
      }
    };

    if (root && root.tagName.toLowerCase() !== 'parsererror') {
      walk(root, [1, 0, 0, 1, 0, 0]);
    }
  } else {
    // Regex fallback for non-DOM environments
    const polyRe = /<polygon[^>]*points="([^"]+)"/gi;
    let m: RegExpExecArray | null;
    while ((m = polyRe.exec(svgText)) !== null) {
      const pts = parsePointsList(m[1]);
      if (pts.length >= 3) rawPolys.push(pts);
    }
    const pathRe = /<path[^>]*d="([^"]+)"/gi;
    while ((m = pathRe.exec(svgText)) !== null) {
      rawPolys.push(...parseSvgPathD(m[1]));
    }
  }

  if (rawPolys.length === 0) return [];

  // Normalize uniformly into [-0.85, 0.85] centered at (0, 0) with Y-up!
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const poly of rawPolys) {
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  const w = maxX - minX;
  const h = maxY - minY;
  const maxDim = Math.max(w, h);
  if (!Number.isFinite(maxDim) || maxDim <= 1e-6) return [];

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const scale = 1.7 / maxDim; // fits into [-0.85, +0.85]

  const out: Pt[][] = [];
  for (const poly of rawPolys) {
    const norm = cleanPoly(
      poly.map(([x, y]) => [(x - cx) * scale, -(y - cy) * scale] as Pt),
      1e-5
    );
    if (norm.length >= 3 && Math.abs(signedArea(norm)) > 1e-5) {
      out.push(ensureCCW(norm));
    }
  }
  return out;
}

export function polygonsToGlyphPaths(polys: Pt[][]): string[] {
  const fmt = (v: number) => v.toFixed(2).replace(/\.?0+$/, '');
  const paths: string[] = [];
  for (let i = 0; i < polys.length; i++) {
    const poly = polys[i];
    if (poly.length < 3) continue;
    let d = `M${fmt(12 + poly[0][0] * 9.5)} ${fmt(12 - poly[0][1] * 9.5)}`;
    for (let j = 1; j < poly.length; j++) {
      d += `L${fmt(12 + poly[j][0] * 9.5)} ${fmt(12 - poly[j][1] * 9.5)}`;
    }
    d += 'Z';
    paths.push(d);
  }
  return paths;
}
