import { ensureCCW, safeInset, signedArea, type Pt } from './gridEngine';
import type { MeshData } from './meshExtruder';

export type CharmShapeId = 'keycap' | 'knob' | 'capsule' | 'starburst' | 'shield';

export const CHARM_ORDER: CharmShapeId[] = ['keycap', 'knob', 'capsule', 'starburst', 'shield'];

export const CHARM_META: Record<CharmShapeId, { name: string; short: string }> = {
  keycap:    { name: 'Squircle Keycap',  short: 'Keycap' },
  knob:      { name: 'Rotary Knob',      short: 'Knob' },
  capsule:   { name: 'Pill Capsule',     short: 'Capsule' },
  starburst: { name: 'Starburst Detent', short: 'Detent' },
  shield:    { name: 'Aperture Shield',  short: 'Shield' }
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
 * Rounds an arbitrary CCW polygon's corners with smooth circular fillets.
 */
function roundPolygonCorners(corners: Pt[], cornerRadius: number, arcSegs = 9): Pt[] {
  const n = corners.length;
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = corners[(i - 1 + n) % n];
    const curr = corners[i];
    const next = corners[(i + 1) % n];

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
    const aEnd = Math.atan2(pEnd[1] - cy, pEnd[0] - cx);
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
 * 1. Squircle Keycap — architectural superellipse (n=3.8) tactile mechanical keycap.
 */
function buildKeycapContour(segs = 80): Pt[] {
  const pts: Pt[] = [];
  const exp = 2 / 3.8;
  const r = 0.87;
  for (let i = 0; i < segs; i++) {
    const a = (Math.PI * 2 * i) / segs;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const x = Math.sign(ca) * Math.pow(Math.abs(ca), exp) * r;
    const y = Math.sign(sa) * Math.pow(Math.abs(sa), exp) * r;
    pts.push([x, y]);
  }
  return ensureCCW(pts);
}

/**
 * 2. Rotary Knob — 12-flute precision scalloped encoder dial.
 */
function buildKnobContour(segs = 96): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (Math.PI * 2 * i) / segs;
    const r = 0.84 + 0.052 * Math.cos(12 * a);
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return ensureCCW(pts);
}

/**
 * 3. Pill Capsule — sleek horizontal hardware stadium capsule.
 */
function buildCapsuleContour(arcSegs = 28): Pt[] {
  const pts: Pt[] = [];
  const halfSpan = 0.38;
  const capR = 0.56;
  // Right semicircle (-PI/2 -> +PI/2)
  for (let i = 0; i <= arcSegs; i++) {
    const a = -Math.PI * 0.5 + (Math.PI * i) / arcSegs;
    pts.push([halfSpan + Math.cos(a) * capR, Math.sin(a) * capR]);
  }
  // Left semicircle (+PI/2 -> +3PI/2)
  for (let i = 0; i <= arcSegs; i++) {
    const a = Math.PI * 0.5 + (Math.PI * i) / arcSegs;
    pts.push([-halfSpan + Math.cos(a) * capR, Math.sin(a) * capR]);
  }
  return ensureCCW(pts);
}

/**
 * 4. Starburst Detent — 8-lobe tactile ratchet starburst.
 */
function buildStarburstContour(segs = 96): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (Math.PI * 2 * i) / segs;
    const lobe = Math.pow(0.5 + 0.5 * Math.cos(8 * a), 0.78);
    const r = 0.67 + 0.24 * lobe;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return ensureCCW(pts);
}

/**
 * 5. Aperture Shield — chamfered hardware badge crest.
 */
function buildShieldContour(): Pt[] {
  const corners: Pt[] = [
    [0.0, 0.90],
    [-0.78, 0.62],
    [-0.72, -0.22],
    [0.0, -0.92],
    [0.72, -0.22],
    [0.78, 0.62]
  ];
  return roundPolygonCorners(corners, 0.22, 9);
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
    case 'keycap':
      return centerContour(buildKeycapContour(80));
    case 'knob':
      return centerContour(buildKnobContour(96));
    case 'capsule':
      return centerContour(buildCapsuleContour(28));
    case 'starburst':
      return centerContour(buildStarburstContour(96));
    case 'shield':
      return centerContour(buildShieldContour());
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
    const len = Math.hypot(tx, ty) || 1;
    out.push([ty / len, -tx / len]);
  }
  return out;
}

function addDetentPip(
  b: Builder,
  cx: number,
  cy: number,
  radius: number,
  zBaseAbs: number,
  zTipAbs: number,
  zSign: 1 | -1
): void {
  const segs = 16;
  const zBase = zSign * zBaseAbs;
  const zTip = zSign * zTipAbs;
  const cIdx = pushV(b, cx, cy, zTip, 0, 0, zSign, 0.5);
  const baseRing = b.pos.length / 3;
  for (let s = 0; s < segs; s++) {
    const a = (Math.PI * 2 * s) / segs;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    pushV(b, cx + ca * radius, cy + sa * radius, zBase, ca * 0.9, sa * 0.9, zSign * 0.42, s / segs);
  }
  for (let s = 0; s < segs; s++) {
    const next = (s + 1) % segs;
    if (zSign === 1) {
      b.idx.push(cIdx, baseRing + s, baseRing + next);
    } else {
      b.idx.push(cIdx, baseRing + next, baseRing + s);
    }
  }
}

/**
 * Builds a dual-mesh DETENT Hardware Token:
 * - `rim` (Group A): wide sculpted chamfered outer bezel + rounded side walls + tactile hardware detent pips
 * - `face` (Group B): front & back slightly domed graphic face plates meeting the bevel crest cleanly
 *   with a single razor-sharp Sobel ink crease!
 */
export function buildCharmMeshes(kind: CharmShapeId): { rim: MeshData; face: MeshData } {
  const outer = getCharmContour(kind);
  const n = outer.length;
  const halfD = 0.22;
  const bevelW =
    kind === 'starburst' ? 0.095 : kind === 'knob' ? 0.112 : kind === 'capsule' ? 0.132 : 0.142;
  const bevelZ = 0.088;

  const ringProfile: Array<{ fracIn: number; z: number; nz: number; nr: number }> = [
    { fracIn: 0.0, z: halfD - bevelZ, nz: 0.15, nr: 0.988 },
    { fracIn: 0.3, z: halfD - bevelZ * 0.42, nz: 0.62, nr: 0.785 },
    { fracIn: 0.72, z: halfD - bevelZ * 0.08, nz: 0.88, nr: 0.475 },
    { fracIn: 1.0, z: halfD, nz: 0.66, nr: 0.75 }
  ];

  const rings: Pt[][] = ringProfile.map((rp) => {
    if (rp.fracIn <= 1e-4) return outer;
    return safeInset(outer, bevelW * rp.fracIn).pts;
  });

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

  const zShoulder = halfD - bevelZ;
  stitchRingStrip(rimB, rings[0], -zShoulder, 1.0, 0.0, rings[0], zShoulder, 1.0, 0.0, false);

  for (let k = 0; k < ringProfile.length - 1; k++) {
    const p0 = ringProfile[k];
    const p1 = ringProfile[k + 1];
    stitchRingStrip(rimB, rings[k], p0.z, p0.nr, p0.nz, rings[k + 1], p1.z, p1.nr, p1.nz, false);
  }

  for (let k = 0; k < ringProfile.length - 1; k++) {
    const p0 = ringProfile[k];
    const p1 = ringProfile[k + 1];
    stitchRingStrip(rimB, rings[k], -p0.z, p0.nr, -p0.nz, rings[k + 1], -p1.z, p1.nr, -p1.nz, true);
  }

  const faceZ = halfD;
  const domeLift = 0.016;
  const pipBase = faceZ + domeLift - 0.002;
  const pipTip = faceZ + domeLift + 0.018;

  // Signature tactile hardware detents per silhouette
  if (kind === 'keycap') {
    // Tactile homing dot near bottom of keycap face (like mechanical keyboard homing bump)
    addDetentPip(rimB, 0, -0.34, 0.036, pipBase, pipTip, 1);
    addDetentPip(rimB, 0, -0.34, 0.036, pipBase, pipTip, -1);
  } else if (kind === 'knob') {
    // Encoder pointer indicator dot at 12 o'clock
    addDetentPip(rimB, 0, 0.44, 0.044, pipBase, pipTip, 1);
    addDetentPip(rimB, 0, 0.44, 0.044, pipBase, pipTip, -1);
  } else if (kind === 'capsule') {
    // Dual opposing detent pips at capsule foci
    addDetentPip(rimB, -0.38, 0, 0.034, pipBase, pipTip, 1);
    addDetentPip(rimB, 0.38, 0, 0.034, pipBase, pipTip, 1);
    addDetentPip(rimB, -0.38, 0, 0.034, pipBase, pipTip, -1);
    addDetentPip(rimB, 0.38, 0, 0.034, pipBase, pipTip, -1);
  } else if (kind === 'starburst') {
    // Central ratchet axle stud
    addDetentPip(rimB, 0, 0, 0.052, pipBase, pipTip + 0.004, 1);
    addDetentPip(rimB, 0, 0, 0.052, pipBase, pipTip + 0.004, -1);
  }

  // Group B: Smooth slightly-domed front & back graphic face plates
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
 * Generates crisp 0..24 SVG glyph paths for a Hardware Token (outer chamfer silhouette + inner plate)
 * for instant handoff into the 0-WebGL Detent UI Kit.
 */
export function charmToGlyphPaths(kind: CharmShapeId): { a: string[]; b: string[] } {
  const fmt = (v: number) => v.toFixed(2).replace(/\.?0+$/, '');
  const toPath = (pts: Pt[], scale: number): string => {
    if (pts.length < 3) return '';
    const step = Math.max(1, Math.floor(pts.length / 36));
    let d = `M${fmt(12 + pts[0][0] * scale)} ${fmt(12 - pts[0][1] * scale)}`;
    for (let i = step; i < pts.length; i += step) {
      d += `L${fmt(12 + pts[i][0] * scale)} ${fmt(12 - pts[i][1] * scale)}`;
    }
    return `${d}Z`;
  };

  const outer = getCharmContour(kind);
  const insetW = kind === 'starburst' ? 0.16 : kind === 'knob' ? 0.18 : 0.21;
  const inner = safeInset(outer, insetW).pts;
  return {
    a: [toPath(outer, 9.6)],
    b: [toPath(inner, 9.6)]
  };
}
