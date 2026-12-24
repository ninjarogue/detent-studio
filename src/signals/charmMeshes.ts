import { ensureCCW, safeInset, signedArea, type Pt } from './gridEngine';
import type { MeshData } from './meshExtruder';

export type CharmShapeId = 'hex' | 'clover' | 'pentagon' | 'pick' | 'coin';

export const CHARM_ORDER: CharmShapeId[] = ['hex', 'clover', 'pentagon', 'pick', 'coin'];

export const CHARM_META: Record<CharmShapeId, { name: string; short: string }> = {
  hex:      { name: 'Beveled Hex',      short: 'Hex' },
  clover:   { name: 'Four-Leaf Clover', short: 'Clover' },
  pentagon: { name: 'Rounded Pentagon', short: 'Penta' },
  pick:     { name: 'Soft Triangle',    short: 'Pick' },
  coin:     { name: 'Medallion Coin',   short: 'Coin' }
};

interface Builder {
  pos: number[];
  norm: number[];
  phase: number[];
  idx: number[];
}

function createBuilder(): Builder {
  return { pos: [], norm: [], phase: [], idx: [] };
}

function pushV(
  b: Builder,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  ph: number
): number {
  const l = Math.hypot(nx, ny, nz) || 1;
  const id = b.pos.length / 3;
  b.pos.push(x, y, z);
  b.norm.push(nx / l, ny / l, nz / l);
  b.phase.push(ph);
  return id;
}

function finalize(b: Builder): MeshData {
  return {
    pos: new Float32Array(b.pos),
    norm: new Float32Array(b.norm),
    phase: new Float32Array(b.phase),
    idx: new Uint32Array(b.idx)
  };
}

/**
 * Generates a rounded regular N-gon contour (CCW, centered at origin) with silky corner arcs.
 */
function buildRoundedPolygon(sides: number, radius: number, cornerRadius: number, rotOffsetRad: number, arcSegs = 9): Pt[] {
  const corners: Pt[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotOffsetRad + (Math.PI * 2 * i) / sides;
    corners.push([Math.cos(a) * radius, Math.sin(a) * radius]);
  }

  const pts: Pt[] = [];
  for (let i = 0; i < sides; i++) {
    const prev = corners[(i - 1 + sides) % sides];
    const curr = corners[i];
    const next = corners[(i + 1) % sides];

    const v1x = prev[0] - curr[0];
    const v1y = prev[1] - curr[1];
    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const u1x = v1x / l1;
    const u1y = v1y / l1;
    const u2x = v2x / l2;
    const u2y = v2y / l2;

    const dot = Math.max(-0.999, Math.min(0.999, u1x * u2x + u1y * u2y));
    const halfAng = Math.acos(dot) * 0.5;
    const maxOffset = Math.min(l1, l2) * 0.44;
    const offset = Math.min(maxOffset, cornerRadius / Math.max(0.15, Math.tan(halfAng)));
    const actualR = offset * Math.tan(halfAng);

    // Bisector points inward toward polygon center
    let bx = u1x + u2x;
    let by = u1y + u2y;
    const bl = Math.hypot(bx, by) || 1;
    bx /= bl;
    by /= bl;

    const distToCenter = actualR / Math.max(0.15, Math.sin(halfAng));
    const cx = curr[0] + bx * distToCenter;
    const cy = curr[1] + by * distToCenter;

    const pStart: Pt = [curr[0] + u1x * offset, curr[1] + u1y * offset];
    const pEnd: Pt = [curr[0] + u2x * offset, curr[1] + u2y * offset];
    const aStart = Math.atan2(pStart[1] - cy, pStart[0] - cx);
    let aEnd = Math.atan2(pEnd[1] - cy, pEnd[0] - cx);
    let delta = aEnd - aStart;
    while (delta <= -Math.PI) delta += Math.PI * 2;
    while (delta > Math.PI) delta -= Math.PI * 2;

    for (let s = 0; s <= arcSegs; s++) {
      const a = aStart + (delta * s) / arcSegs;
      pts.push([cx + Math.cos(a) * actualR, cy + Math.sin(a) * actualR]);
    }
  }
  return ensureCCW(pts);
}

/**
 * Generates a plush 4-leaf clover (quatrefoil) silhouette with 4 distinct plump rounded petals.
 */
function buildCloverContour(segs = 96): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < segs; i++) {
    const t = (Math.PI * 2 * i) / segs;
    // 4 distinct rounded clover petals oriented diagonally (45, 135, 225, 315 deg)
    const a = t - Math.PI * 0.25;
    const c4 = Math.cos(4 * a);
    const petal = Math.pow(0.5 + 0.5 * c4, 0.72);
    const r = 0.50 + 0.44 * petal;
    pts.push([Math.cos(t) * r, Math.sin(t) * r]);
  }
  return ensureCCW(pts);
}

/**
 * Generates a chunky rounded guitar-pick / soft Reuleaux triangle silhouette.
 */
function buildPickContour(): Pt[] {
  // Slightly wider organic pick sitting balanced around Y=0
  const raw = buildRoundedPolygon(3, 1.06, 0.34, Math.PI * 0.5, 14);
  // Subtle centering adjustment for visual centroid balance
  return raw.map(([x, y]) => [x * 0.96, (y - 0.10) * 0.96] as Pt);
}

/**
 * Generates a crisp circular medallion coin contour.
 */
function buildCoinContour(segs = 72): Pt[] {
  const pts: Pt[] = [];
  const r = 0.88;
  for (let i = 0; i < segs; i++) {
    const a = (Math.PI * 2 * i) / segs;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return ensureCCW(pts);
}

function centerContour(pts: Pt[]): Pt[] {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  return pts.map(([x, y]) => [x - cx, y - cy] as Pt);
}

export function getCharmContour(kind: CharmShapeId): Pt[] {
  switch (kind) {
    case 'hex':
      return centerContour(buildRoundedPolygon(6, 0.96, 0.20, 0, 9));
    case 'clover':
      return centerContour(buildCloverContour(96));
    case 'pentagon':
      return centerContour(buildRoundedPolygon(5, 0.96, 0.25, Math.PI * 0.5, 10));
    case 'pick':
      return centerContour(buildPickContour());
    case 'coin':
      return centerContour(buildCoinContour(72));
  }
}

/**
 * Computes outward 2D vertex normals for a smooth CCW closed loop.
 */
function computeLoopNormals(pts: Pt[]): Pt[] {
  const n = pts.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    const tx = next[0] - prev[0];
    const ty = next[1] - prev[1];
    // Right-hand perpendicular of CCW tangent points outward
    const len = Math.hypot(tx, ty) || 1;
    out.push([ty / len, -tx / len]);
  }
  return out;
}

/**
 * Builds a dual-mesh collectible beveled charm:
 * - `rim` (Group A): wide sculpted chamfered outer bezel + rounded side walls + subtle center detent pip
 * - `face` (Group B): front & back slightly inset graphic face plates that catch iridescent gradients,
 *   diagonal glass reflections, or mottled clay cel bands while Sobel edges draw a single crisp inner bevel line!
 */
export function buildCharmMeshes(kind: CharmShapeId): { rim: MeshData; face: MeshData } {
  const outer = getCharmContour(kind);
  const n = outer.length;
  const halfD = 0.22;
  const bevelW = kind === 'clover' ? 0.095 : 0.142;
  const bevelZ = 0.088;

  // Build 4 concentric inset rings from outer silhouette -> inner face seam (1:1 matched vertex count!)
  const ringProfile: Array<{ fracIn: number; z: number; nz: number; nr: number }> = [
    { fracIn: 0.00, z: halfD - bevelZ,        nz: 0.15, nr: 0.988 },
    { fracIn: 0.30, z: halfD - bevelZ * 0.42, nz: 0.62, nr: 0.785 },
    { fracIn: 0.72, z: halfD - bevelZ * 0.08, nz: 0.88, nr: 0.475 },
    { fracIn: 1.00, z: halfD,                 nz: 0.66, nr: 0.750 }
  ];

  const rings: Pt[][] = ringProfile.map((rp) => {
    if (rp.fracIn <= 1e-4) return outer;
    return safeInset(outer, bevelW * rp.fracIn).pts;
  });

  // Inner plate meets the bevel crest directly (single razor-crisp Sobel normal crease — zero double-line!)
  const innerPlatePts = rings[rings.length - 1];
  const outerNorms = computeLoopNormals(outer);

  const rimB = createBuilder();

  const stitchRingStrip = (
    b: Builder,
    r0: Pt[],
    z0: number,
    nr0: number,
    nz0: number,
    r1: Pt[],
    z1: number,
    nr1: number,
    nz1: number,
    flip: boolean
  ) => {
    const base0 = b.pos.length / 3;
    for (let i = 0; i < n; i++) {
      const ph = i / n;
      const [ox, oy] = outerNorms[i];
      pushV(b, r0[i][0], r0[i][1], z0, ox * nr0, oy * nr0, nz0, ph);
    }
    const base1 = b.pos.length / 3;
    for (let i = 0; i < n; i++) {
      const ph = i / n;
      const [ox, oy] = outerNorms[i];
      pushV(b, r1[i][0], r1[i][1], z1, ox * nr1, oy * nr1, nz1, ph);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = base0 + i;
      const c = base0 + j;
      const d = base1 + j;
      const e = base1 + i;
      if (!flip) {
        b.idx.push(a, c, d, a, d, e);
      } else {
        b.idx.push(a, d, c, a, e, d);
      }
    }
  };

  // Side wall (outer extruded band between back and front bevel shoulders)
  const zShoulder = halfD - bevelZ;
  stitchRingStrip(rimB, rings[0], -zShoulder, 1.0, 0.0, rings[0], zShoulder, 1.0, 0.0, false);

  // Front chamfered bevel rings (3 smooth bands from outer edge -> bezel crest)
  for (let k = 0; k < ringProfile.length - 1; k++) {
    const p0 = ringProfile[k];
    const p1 = ringProfile[k + 1];
    stitchRingStrip(rimB, rings[k], p0.z, p0.nr, p0.nz, rings[k + 1], p1.z, p1.nr, p1.nz, false);
  }

  // Back chamfered bevel rings (mirrored Z, flipped winding)
  for (let k = 0; k < ringProfile.length - 1; k++) {
    const p0 = ringProfile[k];
    const p1 = ringProfile[k + 1];
    stitchRingStrip(rimB, rings[k], -p0.z, p0.nr, -p0.nz, rings[k + 1], -p1.z, p1.nr, -p1.nz, true);
  }

  const faceZ = halfD;
  const domeLift = 0.016;

  // Subtle center detent micro-stud on front & back faces (visible tactile dot on beveled hex!)
  if (kind === 'hex') {
    const addDetentDot = (zSign: 1 | -1) => {
      const segs = 16;
      const dotR = 0.028;
      const zBase = zSign * (faceZ + domeLift - 0.002);
      const zTip = zSign * (faceZ + domeLift + 0.016);
      const cIdx = pushV(rimB, 0, 0, zTip, 0, 0, zSign, 0.5);
      const baseRing = rimB.pos.length / 3;
      for (let s = 0; s < segs; s++) {
        const a = (Math.PI * 2 * s) / segs;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        pushV(rimB, ca * dotR, sa * dotR, zBase, ca * 0.9, sa * 0.9, zSign * 0.42, s / segs);
      }
      for (let s = 0; s < segs; s++) {
        const next = (s + 1) % segs;
        if (zSign === 1) {
          rimB.idx.push(cIdx, baseRing + s, baseRing + next);
        } else {
          rimB.idx.push(cIdx, baseRing + next, baseRing + s);
        }
      }
    };
    addDetentDot(1);
    addDetentDot(-1);
  }

  // Build Group B: Smooth slightly-domed front & back graphic face plates
  const faceB = createBuilder();
  const buildFacePlate = (zSign: 1 | -1) => {
    const midPts = innerPlatePts.map(([x, y]) => [x * 0.52, y * 0.52] as Pt);

    const centerIdx = pushV(faceB, 0, 0, zSign * (faceZ + domeLift), 0, 0, zSign, 0.0);
    const midBase = faceB.pos.length / 3;
    for (let i = 0; i < n; i++) {
      const [mx, my] = midPts[i];
      pushV(faceB, mx, my, zSign * (faceZ + domeLift * 0.65), mx * 0.06, my * 0.06, zSign, i / n);
    }
    const edgeBase = faceB.pos.length / 3;
    for (let i = 0; i < n; i++) {
      const [ex, ey] = innerPlatePts[i];
      pushV(faceB, ex, ey, zSign * faceZ, ex * 0.11, ey * 0.11, zSign, i / n);
    }

    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (zSign === 1) {
        faceB.idx.push(centerIdx, midBase + i, midBase + j);
        faceB.idx.push(midBase + i, edgeBase + i, edgeBase + j);
        faceB.idx.push(midBase + i, edgeBase + j, midBase + j);
      } else {
        faceB.idx.push(centerIdx, midBase + j, midBase + i);
        faceB.idx.push(midBase + i, edgeBase + j, edgeBase + i);
        faceB.idx.push(midBase + i, midBase + j, edgeBase + j);
      }
    }
  };

  if (Math.abs(signedArea(innerPlatePts)) > 1e-5) {
    buildFacePlate(1);
    buildFacePlate(-1);
  }

  return {
    rim: finalize(rimB),
    face: finalize(faceB)
  };
}

/**
 * Generates crisp 0..24 SVG glyph paths for a Beveled Charm (outer chamfer silhouette + inner plate)
 * for instant handoff into the 0-WebGL Detent UI Kit.
 */
export function charmToGlyphPaths(kind: CharmShapeId): { a: string[]; b: string[] } {
  const fmt = (v: number) => v.toFixed(2).replace(/\.?0+$/, '');
  const toPath = (pts: Pt[], scale: number): string => {
    if (pts.length < 3) return '';
    // Downsample slightly for compact SVG string while preserving silky curves
    const step = Math.max(1, Math.floor(pts.length / 36));
    let d = `M${fmt(12 + pts[0][0] * scale)} ${fmt(12 - pts[0][1] * scale)}`;
    for (let i = step; i < pts.length; i += step) {
      d += `L${fmt(12 + pts[i][0] * scale)} ${fmt(12 - pts[i][1] * scale)}`;
    }
    return `${d}Z`;
  };

  const outer = getCharmContour(kind);
  const inner = safeInset(outer, kind === 'clover' ? 0.17 : 0.21).pts;
  return {
    a: [toPath(outer, 9.6)],
    b: [toPath(inner, 9.6)]
  };
}
