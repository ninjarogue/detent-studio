import type { ScreenOperator } from '../core/types';
import type { MeshData } from './meshExtruder';

export interface DiodeCloudData {
  pos: Float32Array;
  norm: Float32Array;
  phase: Float32Array;
  count: number;
}

export interface DiodeLatticeConfig {
  key: string;
  pitchX: number;
  pitchY: number;
  pitchZ: number;
  quadW: number;
  quadH: number;
  isHex: boolean;
}

export function isDiscreteMatrixScreen(screen: ScreenOperator): boolean {
  return (
    screen === 'led' ||
    screen === 'sqled' ||
    screen === 'hexgrid' ||
    screen === 'louvers' ||
    screen === 'cross' ||
    screen === 'blocks' ||
    screen === 'braille'
  );
}

/**
 * Computes object-space 3D lattice spacing calibrated so default density=58 yields
 * ~44 crisp whole LED diodes across a standard 1.88-unit emblem (matching the iconic
 * hardware OLED display feel while locking every diode tightly to the 3D object).
 */
export function getDiodeLatticeConfig(
  screen: ScreenOperator,
  density: number
): DiodeLatticeConfig {
  const d = Math.round(Math.max(20, Math.min(92, density)));
  const densT = (d - 20) / 72;
  const basePitch = 0.082 * Math.pow(0.020 / 0.082, densT);

  if (screen === 'hexgrid') {
    const pitchX = basePitch * 1.12;
    const pitchY = pitchX * 0.8660254;
    const pitchZ = basePitch * 1.06;
    return {
      key: `hex:${d}`,
      pitchX,
      pitchY,
      pitchZ,
      quadW: pitchX * 1.04,
      quadH: pitchX * 1.18,
      isHex: true
    };
  }

  if (screen === 'louvers') {
    const pitchX = basePitch * 1.56;
    const pitchY = basePitch * 0.78;
    const pitchZ = basePitch * 0.88;
    return {
      key: `vfd:${d}`,
      pitchX,
      pitchY,
      pitchZ,
      quadW: pitchX * 1.02,
      quadH: pitchY * 1.02,
      isHex: false
    };
  }

  if (screen === 'braille') {
    const pitchX = basePitch * 1.18;
    const pitchY = basePitch * 1.88;
    const pitchZ = basePitch * 1.12;
    return {
      key: `brl:${d}`,
      pitchX,
      pitchY,
      pitchZ,
      quadW: pitchX * 1.02,
      quadH: pitchY * 1.02,
      isHex: false
    };
  }

  return {
    key: `sq:${d}`,
    pitchX: basePitch,
    pitchY: basePitch,
    pitchZ: basePitch,
    quadW: basePitch * 1.02,
    quadH: basePitch * 1.02,
    isHex: false
  };
}

const MAX_DIODES = 16000;

/**
 * Samples ANY 3D triangle mesh onto a clean, uniform object-space 3D surface lattice
 * of whole diode anchors (position + smooth outward normal + phase).
 *
 * Pass 0 samples front/back planar faces on an exact unbroken 2D lattice.
 * Pass 1 samples extruded side walls along each wall's exact tangent + Z plane (zero diagonal stretch).
 * Pass 2 samples curved/angled faces (torus knots, rings, spheres, bevels) with 3D spatial deduplication.
 */
export function sampleMeshToDiodes(
  mesh: MeshData,
  cfg: DiodeLatticeConfig
): DiodeCloudData {
  const { pos, norm, phase, idx } = mesh;
  const triCount = Math.floor(idx.length / 3);
  if (triCount === 0) {
    return {
      pos: new Float32Array(0),
      norm: new Float32Array(0),
      phase: new Float32Array(0),
      count: 0
    };
  }

  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outPhase: number[] = [];

  // 3D spatial hash guarantees zero duplicate/clumped diodes across seams & bevel corners
  const minDist = Math.min(cfg.pitchX, cfg.pitchY, cfg.pitchZ) * 0.70;
  const minDistSq = minDist * minDist;
  const invCell = 1 / Math.max(1e-4, minDist);
  const buckets = new Map<number, number[]>();

  const hashKey = (bx: number, by: number, bz: number): number =>
    ((bx + 2048) * 4096 + (by + 2048)) * 4096 + (bz + 2048);

  const tryAdd = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    ph: number
  ): boolean => {
    const count = outPhase.length;
    if (count >= MAX_DIODES) return false;

    const bx = Math.floor(x * invCell);
    const by = Math.floor(y * invCell);
    const bz = Math.floor(z * invCell);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = buckets.get(hashKey(bx + dx, by + dy, bz + dz));
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const pIdx = list[k] * 3;
            const ddx = outPos[pIdx] - x;
            const ddy = outPos[pIdx + 1] - y;
            const ddz = outPos[pIdx + 2] - z;
            if (ddx * ddx + ddy * ddy + ddz * ddz < minDistSq) {
              return false;
            }
          }
        }
      }
    }

    const nLen = Math.hypot(nx, ny, nz) || 1;
    outPos.push(x, y, z);
    outNorm.push(nx / nLen, ny / nLen, nz / nLen);
    outPhase.push(ph);

    const hk = hashKey(bx, by, bz);
    let bucket = buckets.get(hk);
    if (!bucket) {
      bucket = [];
      buckets.set(hk, bucket);
    }
    bucket.push(count);
    return true;
  };

  // Pre-classify triangles into 3 priority buckets so front/back caps always claim clean grids first
  const capTris: number[] = [];
  const wallTris: number[] = [];
  const curvedTris: number[] = [];

  for (let t = 0; t < triCount; t++) {
    const i0 = idx[t * 3] * 3;
    const i1 = idx[t * 3 + 1] * 3;
    const i2 = idx[t * 3 + 2] * 3;

    const e1x = pos[i1] - pos[i0];
    const e1y = pos[i1 + 1] - pos[i0 + 1];
    const e1z = pos[i1 + 2] - pos[i0 + 2];
    const e2x = pos[i2] - pos[i0];
    const e2y = pos[i2 + 1] - pos[i0 + 1];
    const e2z = pos[i2 + 2] - pos[i0 + 2];

    const fnx = e1y * e2z - e1z * e2y;
    const fny = e1z * e2x - e1x * e2z;
    const fnz = e1x * e2y - e1y * e2x;
    const fLen = Math.hypot(fnx, fny, fnz);
    if (fLen < 1e-8) continue;

    const az = Math.abs(fnz) / fLen;
    if (az >= 0.78) {
      capTris.push(t);
    } else if (az <= 0.34) {
      wallTris.push(t);
    } else {
      curvedTris.push(t);
    }
  }

  const sampleTriOn2D = (
    t: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    u2: number,
    v2: number,
    stepU: number,
    stepV: number,
    useHex: boolean
  ) => {
    const denom = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2);
    if (Math.abs(denom) < 1e-9) return;
    const invDenom = 1 / denom;

    const minV = Math.min(v0, v1, v2);
    const maxV = Math.max(v0, v1, v2);
    const minU = Math.min(u0, u1, u2);
    const maxU = Math.max(u0, u1, u2);

    const ivStart = Math.ceil(minV / stepV - 1e-4);
    const ivEnd = Math.floor(maxV / stepV + 1e-4);

    const i0 = idx[t * 3];
    const i1 = idx[t * 3 + 1];
    const i2 = idx[t * 3 + 2];
    const p0 = i0 * 3;
    const p1 = i1 * 3;
    const p2 = i2 * 3;

    for (let iv = ivStart; iv <= ivEnd; iv++) {
      const gv = iv * stepV;
      const hexOff = useHex && (iv & 1) !== 0 ? 0.5 * stepU : 0;
      const iuStart = Math.ceil((minU - hexOff) / stepU - 1e-4);
      const iuEnd = Math.floor((maxU - hexOff) / stepU + 1e-4);

      for (let iu = iuStart; iu <= iuEnd; iu++) {
        const gu = iu * stepU + hexOff;
        const w0 = ((v1 - v2) * (gu - u2) + (u2 - u1) * (gv - v2)) * invDenom;
        if (w0 < -1e-4) continue;
        const w1 = ((v2 - v0) * (gu - u2) + (u0 - u2) * (gv - v2)) * invDenom;
        if (w1 < -1e-4) continue;
        const w2 = 1 - w0 - w1;
        if (w2 < -1e-4) continue;

        const x = pos[p0] * w0 + pos[p1] * w1 + pos[p2] * w2;
        const y = pos[p0 + 1] * w0 + pos[p1 + 1] * w1 + pos[p2 + 1] * w2;
        const z = pos[p0 + 2] * w0 + pos[p1 + 2] * w1 + pos[p2 + 2] * w2;
        const nx = norm[p0] * w0 + norm[p1] * w1 + norm[p2] * w2;
        const ny = norm[p0 + 1] * w0 + norm[p1 + 1] * w1 + norm[p2 + 1] * w2;
        const nz = norm[p0 + 2] * w0 + norm[p1 + 2] * w1 + norm[p2 + 2] * w2;
        const ph = phase[i0] * w0 + phase[i1] * w1 + phase[i2] * w2;

        tryAdd(x, y, z, nx, ny, nz, ph);
      }
    }
  };

  // PASS 0: Front & back caps on exact XY lattice
  for (let ci = 0; ci < capTris.length; ci++) {
    if (outPhase.length >= MAX_DIODES) break;
    const t = capTris[ci];
    const p0 = idx[t * 3] * 3;
    const p1 = idx[t * 3 + 1] * 3;
    const p2 = idx[t * 3 + 2] * 3;
    sampleTriOn2D(
      t,
      pos[p0],
      pos[p0 + 1],
      pos[p1],
      pos[p1 + 1],
      pos[p2],
      pos[p2 + 1],
      cfg.pitchX,
      cfg.pitchY,
      cfg.isHex
    );
  }

  // PASS 1: Extruded side walls along exact wall-tangent + Z coordinates (zero diagonal stretch)
  for (let wi = 0; wi < wallTris.length; wi++) {
    if (outPhase.length >= MAX_DIODES) break;
    const t = wallTris[wi];
    const p0 = idx[t * 3] * 3;
    const p1 = idx[t * 3 + 1] * 3;
    const p2 = idx[t * 3 + 2] * 3;

    const e1x = pos[p1] - pos[p0];
    const e1y = pos[p1 + 1] - pos[p0 + 1];
    const e1z = pos[p1 + 2] - pos[p0 + 2];
    const e2x = pos[p2] - pos[p0];
    const e2y = pos[p2 + 1] - pos[p0 + 1];
    const e2z = pos[p2 + 2] - pos[p0 + 2];
    const fnx = e1y * e2z - e1z * e2y;
    const fny = e1z * e2x - e1x * e2z;
    const lenXY = Math.hypot(fnx, fny);
    if (lenXY < 1e-6) continue;

    const tx = -fny / lenXY;
    const ty = fnx / lenXY;
    const u0 = pos[p0] * tx + pos[p0 + 1] * ty;
    const u1 = pos[p1] * tx + pos[p1 + 1] * ty;
    const u2 = pos[p2] * tx + pos[p2 + 1] * ty;

    sampleTriOn2D(
      t,
      u0,
      pos[p0 + 2],
      u1,
      pos[p1 + 2],
      u2,
      pos[p2 + 2],
      cfg.pitchX,
      cfg.pitchZ,
      cfg.isHex
    );
  }

  // PASS 2: Curved/angled 3D surfaces (rings, torus knots, spheres, wide bevels)
  for (let ki = 0; ki < curvedTris.length; ki++) {
    if (outPhase.length >= MAX_DIODES) break;
    const t = curvedTris[ki];
    const p0 = idx[t * 3] * 3;
    const p1 = idx[t * 3 + 1] * 3;
    const p2 = idx[t * 3 + 2] * 3;

    const e1x = pos[p1] - pos[p0];
    const e1y = pos[p1 + 1] - pos[p0 + 1];
    const e1z = pos[p1 + 2] - pos[p0 + 2];
    const e2x = pos[p2] - pos[p0];
    const e2y = pos[p2 + 1] - pos[p0 + 1];
    const e2z = pos[p2 + 2] - pos[p0 + 2];
    const ax = Math.abs(e1y * e2z - e1z * e2y);
    const ay = Math.abs(e1z * e2x - e1x * e2z);
    const az = Math.abs(e1x * e2y - e1y * e2x);

    if (az >= ax && az >= ay) {
      sampleTriOn2D(
        t,
        pos[p0],
        pos[p0 + 1],
        pos[p1],
        pos[p1 + 1],
        pos[p2],
        pos[p2 + 1],
        cfg.pitchX,
        cfg.pitchY,
        cfg.isHex
      );
    } else if (ax >= ay) {
      sampleTriOn2D(
        t,
        pos[p0 + 2],
        pos[p0 + 1],
        pos[p1 + 2],
        pos[p1 + 1],
        pos[p2 + 2],
        pos[p2 + 1],
        cfg.pitchZ,
        cfg.pitchY,
        cfg.isHex
      );
    } else {
      sampleTriOn2D(
        t,
        pos[p0],
        pos[p0 + 2],
        pos[p1],
        pos[p1 + 2],
        pos[p2],
        pos[p2 + 2],
        cfg.pitchX,
        cfg.pitchZ,
        cfg.isHex
      );
    }
  }

  return {
    pos: new Float32Array(outPos),
    norm: new Float32Array(outNorm),
    phase: new Float32Array(outPhase),
    count: outPhase.length
  };
}
