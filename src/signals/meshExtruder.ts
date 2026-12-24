import { safeInset, signedArea } from './gridEngine';

export interface MeshData {
  pos: Float32Array;
  norm: Float32Array;
  phase: Float32Array;
  idx: Uint32Array;
}

type Pt = [number, number];

function cleanLoop(raw: Pt[], eps = 1e-6): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    if (out.length === 0 || Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > eps) {
      out.push([p[0], p[1]]);
    }
  }
  while (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= eps) {
    out.pop();
  }
  return out;
}

function orient(a: Pt, b: Pt, c: Pt): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function pointInTri(p: Pt, a: Pt, b: Pt, c: Pt): boolean {
  const o1 = orient(a, b, p);
  const o2 = orient(b, c, p);
  const o3 = orient(c, a, p);
  return o1 >= -1e-9 && o2 >= -1e-9 && o3 >= -1e-9;
}

/**
 * Robust ear-clipping triangulator for simple non-convex CCW polygons (e.g. Venn crescents,
 * concave SVG imports, arched ribbons). Returns normalized CCW vertices and CCW triangle indices.
 */
export function earClip(rawPts: Pt[]): { pts: Pt[]; tris: [number, number, number][] } {
  let pts = cleanLoop(rawPts, 1e-6);
  if (pts.length < 3) return { pts: [], tris: [] };
  if (signedArea(pts) < 0) pts = pts.slice().reverse();

  // Remove exact collinear redundant vertices so thin crescent arcs don't stall ear clipping
  const filtered: Pt[] = [];
  const m = pts.length;
  for (let i = 0; i < m; i++) {
    const prev = pts[(i + m - 1) % m];
    const curr = pts[i];
    const next = pts[(i + 1) % m];
    const cr = Math.abs(orient(prev, curr, next));
    const dx1 = curr[0] - prev[0];
    const dy1 = curr[1] - prev[1];
    const dx2 = next[0] - curr[0];
    const dy2 = next[1] - curr[1];
    const dot = dx1 * dx2 + dy1 * dy2;
    if (cr < 1e-9 && dot > 0) continue;
    filtered.push(curr);
  }
  if (filtered.length >= 3) pts = filtered;

  const tris: [number, number, number][] = [];
  const ring: number[] = [];
  for (let i = 0; i < pts.length; i++) ring.push(i);

  let guard = 0;
  const maxIters = pts.length * pts.length + 128;

  while (ring.length > 3 && guard < maxIters) {
    guard++;
    const n = ring.length;
    let clipped = false;

    for (let i = 0; i < n; i++) {
      const ia = ring[(i + n - 1) % n];
      const ib = ring[i];
      const ic = ring[(i + 1) % n];
      const a = pts[ia];
      const b = pts[ib];
      const c = pts[ic];

      if (orient(a, b, c) <= 1e-10) continue;

      let containsAny = false;
      for (let j = 0; j < n; j++) {
        const ip = ring[j];
        if (ip === ia || ip === ib || ip === ic) continue;
        if (pointInTri(pts[ip], a, b, c)) {
          containsAny = true;
          break;
        }
      }
      if (!containsAny) {
        tris.push([ia, ib, ic]);
        ring.splice(i, 1);
        clipped = true;
        break;
      }
    }

    if (!clipped) {
      // Relaxed fallback: drop nearly-degenerate or zero-area ear to prevent stall on razor tips
      let bestIdx = -1;
      let bestArea = -Infinity;
      for (let i = 0; i < n; i++) {
        const ia = ring[(i + n - 1) % n];
        const ib = ring[i];
        const ic = ring[(i + 1) % n];
        const area = orient(pts[ia], pts[ib], pts[ic]);
        if (area >= -1e-7 && area > bestArea) {
          bestArea = area;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        const ia = ring[(bestIdx + n - 1) % n];
        const ib = ring[bestIdx];
        const ic = ring[(bestIdx + 1) % n];
        if (bestArea > 1e-10) tris.push([ia, ib, ic]);
        ring.splice(bestIdx, 1);
      } else {
        break;
      }
    }
  }

  if (ring.length === 3) {
    const [ia, ib, ic] = ring;
    if (orient(pts[ia], pts[ib], pts[ic]) > 1e-11) {
      tris.push([ia, ib, ic]);
    }
  }

  return { pts, tris };
}

interface MeshBuilder {
  pos: number[];
  norm: number[];
  phase: number[];
  idx: number[];
}

function createBuilder(): MeshBuilder {
  return { pos: [], norm: [], phase: [], idx: [] };
}

function pushVert(
  b: MeshBuilder,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  ph: number
): number {
  const len = Math.hypot(nx, ny, nz) || 1;
  const vIdx = b.pos.length / 3;
  b.pos.push(x, y, z);
  b.norm.push(nx / len, ny / len, nz / len);
  b.phase.push(ph);
  return vIdx;
}

function finalizeBuilder(b: MeshBuilder): MeshData {
  return {
    pos: new Float32Array(b.pos),
    norm: new Float32Array(b.norm),
    phase: new Float32Array(b.phase),
    idx: new Uint32Array(b.idx)
  };
}

/**
 * Watertight non-convex polygon extrusion with safe gap inset, rounded 2-step chamfer bevel rings,
 * front/back caps, and per-cell radial phase attribute for Cascade & Streaming waves.
 */
export function extrudePolygons(
  polygons: Pt[][],
  opts: { gap: number; depth: number; bevel: number }
): MeshData {
  if (polygons.length === 0) {
    return {
      pos: new Float32Array(0),
      norm: new Float32Array(0),
      phase: new Float32Array(0),
      idx: new Uint32Array(0)
    };
  }

  const builder = createBuilder();
  const halfD = Math.max(0.02, opts.depth * 0.5);
  const gapDist = Math.max(0, opts.gap * 0.5);
  const bevelRaw = Math.max(0, Math.min(1, opts.bevel)) * Math.min(halfD * 0.48, 0.048);

  const pushQuadSmoothEdge = (
    p0a: Pt,
    p1a: Pt,
    za: number,
    naX: number,
    naY: number,
    naZ: number,
    p0b: Pt,
    p1b: Pt,
    zb: number,
    nbX: number,
    nbY: number,
    nbZ: number,
    ph: number,
    flipWinding: boolean
  ) => {
    const v0 = pushVert(builder, p0a[0], p0a[1], za, naX, naY, naZ, ph);
    const v1 = pushVert(builder, p1a[0], p1a[1], za, naX, naY, naZ, ph);
    const v2 = pushVert(builder, p1b[0], p1b[1], zb, nbX, nbY, nbZ, ph);
    const v3 = pushVert(builder, p0b[0], p0b[1], zb, nbX, nbY, nbZ, ph);
    if (!flipWinding) {
      builder.idx.push(v0, v1, v2, v0, v2, v3);
    } else {
      builder.idx.push(v0, v2, v1, v0, v3, v2);
    }
  };

  for (let pi = 0; pi < polygons.length; pi++) {
    const cleanedRaw = cleanLoop(polygons[pi], 1e-5);
    if (cleanedRaw.length < 3 || Math.abs(signedArea(cleanedRaw)) < 1e-6) continue;
    const ccwRaw = signedArea(cleanedRaw) < 0 ? cleanedRaw.slice().reverse() : cleanedRaw;

    // Apply per-cell gap with self-intersection guard
    const gapRes = gapDist > 1e-5 ? safeInset(ccwRaw, gapDist) : { pts: ccwRaw, used: 0 };
    const outerPts = gapRes.pts;
    const n = outerPts.length;
    if (n < 3 || signedArea(outerPts) < 1e-6) continue;

    // Compute smooth per-cell phase (angular wave around emblem + subtle index scatter)
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < n; i++) {
      cx += outerPts[i][0];
      cy += outerPts[i][1];
    }
    cx /= n;
    cy /= n;
    const angPhase = ((Math.atan2(cy, cx) + Math.PI) / (Math.PI * 2)) % 1;
    const ph = (angPhase * 0.72 + (pi / Math.max(1, polygons.length)) * 0.28) % 1;

    // Apply bevel inset (1:1 vertex matched with outerPts!)
    const bevRes = bevelRaw > 1e-4 ? safeInset(outerPts, bevelRaw) : { pts: outerPts, used: 0 };
    const capPts = bevRes.pts;
    const bUsed = bevRes.used;
    const zWall = Math.max(0.005, halfD - bUsed);

    // Precompute outward edge normals of outerPts
    const edgeN: Pt[] = [];
    for (let i = 0; i < n; i++) {
      const a = outerPts[i];
      const b = outerPts[(i + 1) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      // Right-hand outward normal for CCW contour in XY plane
      edgeN.push([dy / len, -dx / len]);
    }

    // 1. Vertical outer side walls from -zWall to +zWall
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [enx, eny] = edgeN[i];
      pushQuadSmoothEdge(
        outerPts[i],
        outerPts[j],
        -zWall,
        enx,
        eny,
        0,
        outerPts[i],
        outerPts[j],
        zWall,
        enx,
        eny,
        0,
        ph,
        false
      );
    }

    // 2. Smooth 2-segment quarter-round bevel rings (front & back)
    if (bUsed > 1e-4) {
      const midLerp = 0.2928932; // 1 - cos(45 deg)
      const midZOff = 0.7071068 * bUsed; // sin(45 deg) * bUsed
      const midPts: Pt[] = [];
      for (let i = 0; i < n; i++) {
        midPts.push([
          outerPts[i][0] + (capPts[i][0] - outerPts[i][0]) * midLerp,
          outerPts[i][1] + (capPts[i][1] - outerPts[i][1]) * midLerp
        ]);
      }

      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const [enx, eny] = edgeN[i];
        const s = 0.7071068;

        // Front bevel: outer@+zWall -> mid -> cap@+halfD
        pushQuadSmoothEdge(
          outerPts[i],
          outerPts[j],
          zWall,
          enx,
          eny,
          0,
          midPts[i],
          midPts[j],
          zWall + midZOff,
          enx * s,
          eny * s,
          s,
          ph,
          false
        );
        pushQuadSmoothEdge(
          midPts[i],
          midPts[j],
          zWall + midZOff,
          enx * s,
          eny * s,
          s,
          capPts[i],
          capPts[j],
          halfD,
          0,
          0,
          1,
          ph,
          false
        );

        // Back bevel: cap@-halfD -> mid -> outer@-zWall
        pushQuadSmoothEdge(
          capPts[i],
          capPts[j],
          -halfD,
          0,
          0,
          -1,
          midPts[i],
          midPts[j],
          -(zWall + midZOff),
          enx * s,
          eny * s,
          -s,
          ph,
          false
        );
        pushQuadSmoothEdge(
          midPts[i],
          midPts[j],
          -(zWall + midZOff),
          enx * s,
          eny * s,
          -s,
          outerPts[i],
          outerPts[j],
          -zWall,
          enx,
          eny,
          0,
          ph,
          false
        );
      }
    }

    // 3. Watertight Front & Back Caps via earClip
    const capTri = earClip(bUsed > 1e-4 ? capPts : outerPts);
    if (capTri.tris.length > 0) {
      const fBase = builder.pos.length / 3;
      for (let i = 0; i < capTri.pts.length; i++) {
        pushVert(builder, capTri.pts[i][0], capTri.pts[i][1], halfD, 0, 0, 1, ph);
      }
      for (let t = 0; t < capTri.tris.length; t++) {
        const [a, b, c] = capTri.tris[t];
        builder.idx.push(fBase + a, fBase + b, fBase + c);
      }

      const bBase = builder.pos.length / 3;
      for (let i = 0; i < capTri.pts.length; i++) {
        pushVert(builder, capTri.pts[i][0], capTri.pts[i][1], -halfD, 0, 0, -1, ph);
      }
      for (let t = 0; t < capTri.tris.length; t++) {
        const [a, b, c] = capTri.tris[t];
        builder.idx.push(bBase + a, bBase + c, bBase + b);
      }
    }
  }

  return finalizeBuilder(builder);
}

// ============================================================================
// Procedural Static Sculptural Meshes
// ============================================================================

function norm3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function cross3(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): [number, number, number] {
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

export function buildTorusKnotMesh(
  p = 2,
  q = 3,
  scale = 0.255,
  tube = 0.19
): MeshData {
  const safeP = Math.max(1, Math.min(6, Math.round(p)));
  const safeQ = Math.max(1, Math.min(9, Math.round(q)));
  const uSegs = 160;
  const vSegs = 28;
  const tau = Math.PI * 2;

  const evalCurve = (u: number): [number, number, number] => {
    const cu = Math.cos(u);
    const su = Math.sin(u);
    const qu = (safeQ * u) / safeP;
    const r = (2 + Math.cos(qu)) * scale;
    return [r * cu, r * su, Math.sin(qu) * scale * 1.15];
  };

  const b = createBuilder();

  for (let i = 0; i <= uSegs; i++) {
    const uFrac = i / uSegs;
    const u = uFrac * tau * safeP;
    const pos0 = evalCurve(u);
    const pos1 = evalCurve(u + 0.002);
    const tx = pos1[0] - pos0[0];
    const ty = pos1[1] - pos0[1];
    const tz = pos1[2] - pos0[2];
    const T = norm3(tx, ty, tz);

    // Stable Frenet-style orthogonal frame using radial hint from origin
    const hint = norm3(pos0[0], pos0[1], pos0[2]);
    let N = cross3(T[0], T[1], T[2], hint[0], hint[1], hint[2]);
    const nLen = Math.hypot(N[0], N[1], N[2]);
    if (nLen < 1e-4) {
      N = cross3(T[0], T[1], T[2], 0, 0, 1);
    } else {
      N = [N[0] / nLen, N[1] / nLen, N[2] / nLen];
    }
    const B = norm3(...cross3(T[0], T[1], T[2], N[0], N[1], N[2]));

    for (let j = 0; j <= vSegs; j++) {
      const v = (j / vSegs) * tau;
      const cv = Math.cos(v);
      const sv = Math.sin(v);
      const nx = N[0] * cv + B[0] * sv;
      const ny = N[1] * cv + B[1] * sv;
      const nz = N[2] * cv + B[2] * sv;
      pushVert(
        b,
        pos0[0] + nx * tube,
        pos0[1] + ny * tube,
        pos0[2] + nz * tube,
        nx,
        ny,
        nz,
        uFrac % 1
      );
    }
  }

  const stride = vSegs + 1;
  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < vSegs; j++) {
      const a = i * stride + j;
      const bIdx = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      b.idx.push(a, d, c, a, c, bIdx);
    }
  }

  return finalizeBuilder(b);
}

export function buildRingMesh(R = 0.86, tube = 0.042, arcSweep = 1.0): MeshData {
  const sweep = Math.max(0.12, Math.min(1.0, arcSweep));
  const isClosed = sweep >= 0.995;
  const uSegs = Math.max(20, Math.round(96 * sweep));
  const vSegs = 20;
  const tau = Math.PI * 2;
  const totalAng = isClosed ? tau : tau * sweep;
  const startAng = isClosed ? 0 : -totalAng * 0.5;
  const b = createBuilder();

  for (let i = 0; i <= uSegs; i++) {
    const uFrac = i / uSegs;
    const u = startAng + uFrac * totalAng;
    const cu = Math.cos(u);
    const su = Math.sin(u);
    const cx = cu * R;
    const cy = su * R;

    for (let j = 0; j <= vSegs; j++) {
      const v = (j / vSegs) * tau;
      const cv = Math.cos(v);
      const sv = Math.sin(v);
      const nx = cu * cv;
      const ny = su * cv;
      const nz = sv;
      pushVert(b, cx + nx * tube, cy + ny * tube, nz * tube, nx, ny, nz, uFrac % 1);
    }
  }

  const stride = vSegs + 1;
  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < vSegs; j++) {
      const a = i * stride + j;
      const bIdx = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      b.idx.push(a, bIdx, c, a, c, d);
    }
  }

  // Watertight smooth hemispherical capsule endcaps for open kinetic arc rings
  if (!isClosed) {
    const capRings = 5;
    const addCap = (u: number, dirSign: 1 | -1, ph: number) => {
      const cu = Math.cos(u);
      const su = Math.sin(u);
      const cx = cu * R;
      const cy = su * R;
      // Tangent along ring at u is (-su, cu, 0)
      const tx = -su * dirSign;
      const ty = cu * dirSign;

      const baseRingIdx = b.pos.length / 3;
      for (let r = 0; r <= capRings; r++) {
        const theta = (r / capRings) * (Math.PI * 0.5);
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        for (let j = 0; j <= vSegs; j++) {
          const v = (j / vSegs) * tau;
          const cv = Math.cos(v);
          const sv = Math.sin(v);
          // Smooth hemispherical normal blending from radial tube normal -> tangent apex
          const rx = cu * cv;
          const ry = su * cv;
          const rz = sv;
          const nx = rx * cosT + tx * sinT;
          const ny = ry * cosT + ty * sinT;
          const nz = rz * cosT;
          pushVert(b, cx + nx * tube, cy + ny * tube, nz * tube, nx, ny, nz, ph);
        }
      }

      const capStride = vSegs + 1;
      for (let r = 0; r < capRings; r++) {
        for (let j = 0; j < vSegs; j++) {
          const a = baseRingIdx + r * capStride + j;
          const bIdx = baseRingIdx + (r + 1) * capStride + j;
          const c = baseRingIdx + (r + 1) * capStride + (j + 1);
          const d = baseRingIdx + r * capStride + (j + 1);
          if (dirSign === 1) {
            b.idx.push(a, bIdx, c, a, c, d);
          } else {
            b.idx.push(a, c, bIdx, a, d, c);
          }
        }
      }
    };
    addCap(startAng, -1, 0);
    addCap(startAng + totalAng, 1, 1);
  }

  return finalizeBuilder(b);
}

export function buildSphereMesh(radius = 0.38): MeshData {
  const latSegs = 32;
  const lonSegs = 44;
  const tau = Math.PI * 2;
  const b = createBuilder();

  for (let iy = 0; iy <= latSegs; iy++) {
    const v = iy / latSegs;
    const phi = v * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    for (let ix = 0; ix <= lonSegs; ix++) {
      const u = ix / lonSegs;
      const theta = u * tau;
      const nx = sinP * Math.cos(theta);
      const ny = cosP;
      const nz = sinP * Math.sin(theta);
      pushVert(b, nx * radius, ny * radius, nz * radius, nx, ny, nz, v);
    }
  }

  const stride = lonSegs + 1;
  for (let iy = 0; iy < latSegs; iy++) {
    for (let ix = 0; ix < lonSegs; ix++) {
      const a = iy * stride + ix;
      const bIdx = a + 1;
      const c = (iy + 1) * stride + ix + 1;
      const d = (iy + 1) * stride + ix;
      b.idx.push(a, bIdx, c, a, c, d);
    }
  }

  return finalizeBuilder(b);
}

export function buildBeadsMesh(count = 6, R = 0.82, br = 0.068): MeshData {
  const latSegs = 14;
  const lonSegs = 18;
  const tau = Math.PI * 2;
  const b = createBuilder();
  const safeCount = Math.max(1, Math.round(count));

  for (let bi = 0; bi < safeCount; bi++) {
    const ang = (tau * bi) / safeCount;
    const ox = Math.cos(ang) * R;
    const oy = Math.sin(ang) * R;
    const ph = bi / safeCount;
    const baseV = b.pos.length / 3;

    for (let iy = 0; iy <= latSegs; iy++) {
      const phi = (iy / latSegs) * Math.PI;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      for (let ix = 0; ix <= lonSegs; ix++) {
        const theta = (ix / lonSegs) * tau;
        const nx = sinP * Math.cos(theta);
        const ny = cosP;
        const nz = sinP * Math.sin(theta);
        pushVert(b, ox + nx * br, oy + ny * br, nz * br, nx, ny, nz, ph);
      }
    }

    const stride = lonSegs + 1;
    for (let iy = 0; iy < latSegs; iy++) {
      for (let ix = 0; ix < lonSegs; ix++) {
        const a = baseV + iy * stride + ix;
        const bIdx = a + 1;
        const c = baseV + (iy + 1) * stride + ix + 1;
        const d = baseV + (iy + 1) * stride + ix;
        b.idx.push(a, bIdx, c, a, c, d);
      }
    }
  }

  return finalizeBuilder(b);
}
