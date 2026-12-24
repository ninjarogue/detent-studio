export type PartKind = 'knot' | 'ring' | 'sphere' | 'beads';

export interface ScenePart {
  id: string;
  name: string;
  kind: PartKind;
  visible: boolean;
  group: 'A' | 'B';
  /** Major radius (ring radius, orbit radius, sphere radius, or knot scale*3) */
  radius: number;
  /** Tube thickness or satellite bead radius */
  thickness: number;
  /** Ring sweep fraction 0.15..1.0 (1.0 = full 360 deg halo, <1 = open kinetic arc) */
  arcSweep: number;
  /** Satellite bead count (3..16) or knot P loops (2..5) */
  count: number;
  /** Knot Q twists (2..7) */
  qLoops: number;
  /** Uniform scale multiplier 0.4..1.8 */
  scale: number;
  /** Independent static Euler orientation offsets in degrees */
  tiltX: number;
  tiltY: number;
  tiltZ: number;
  /** Independent continuous spin multiplier (-2.0..2.0) */
  spinSpeed: number;
  spinAxis: 'x' | 'y' | 'z';
}

let partUid = 100;
export function nextPartId(prefix: string): string {
  partUid += 1;
  return `${prefix}-${partUid}`;
}

export function createPartMeshKey(p: ScenePart): string {
  return [
    p.kind,
    p.radius.toFixed(3),
    p.thickness.toFixed(3),
    p.arcSweep.toFixed(3),
    Math.round(p.count),
    Math.round(p.qLoops)
  ].join('|');
}

export function createFormParts(preset: 'torusknot' | 'gyro' | 'orb'): ScenePart[] {
  if (preset === 'gyro') {
    return [
      {
        id: 'part-gyro-outer',
        name: 'Outer Ring',
        kind: 'ring',
        visible: true,
        group: 'A',
        radius: 0.96,
        thickness: 0.044,
        arcSweep: 1.0,
        count: 6,
        qLoops: 3,
        scale: 1.0,
        tiltX: 14,
        tiltY: 0,
        tiltZ: 0,
        spinSpeed: 0.55,
        spinAxis: 'x'
      },
      {
        id: 'part-gyro-inner',
        name: 'Inner Ring',
        kind: 'ring',
        visible: true,
        group: 'B',
        radius: 0.68,
        thickness: 0.038,
        arcSweep: 0.78,
        count: 6,
        qLoops: 3,
        scale: 1.0,
        tiltX: 38,
        tiltY: 90,
        tiltZ: 0,
        spinSpeed: 0.9,
        spinAxis: 'y'
      },
      {
        id: 'part-gyro-core',
        name: 'Core Sphere',
        kind: 'sphere',
        visible: true,
        group: 'B',
        radius: 0.32,
        thickness: 0.04,
        arcSweep: 1.0,
        count: 6,
        qLoops: 3,
        scale: 1.0,
        tiltX: 0,
        tiltY: 0,
        tiltZ: 0,
        spinSpeed: 0,
        spinAxis: 'y'
      },
      {
        id: 'part-gyro-beads',
        name: 'Orbit Nodes',
        kind: 'beads',
        visible: true,
        group: 'A',
        radius: 0.84,
        thickness: 0.062,
        arcSweep: 1.0,
        count: 6,
        qLoops: 3,
        scale: 1.0,
        tiltX: 0,
        tiltY: 0,
        tiltZ: 0,
        spinSpeed: -0.72,
        spinAxis: 'z'
      }
    ];
  }

  if (preset === 'orb') {
    return [
      {
        id: 'part-orb-core',
        name: 'Orbital Core',
        kind: 'sphere',
        visible: true,
        group: 'A',
        radius: 0.48,
        thickness: 0.05,
        arcSweep: 1.0,
        count: 6,
        qLoops: 3,
        scale: 1.0,
        tiltX: 0,
        tiltY: 0,
        tiltZ: 0,
        spinSpeed: 0,
        spinAxis: 'y'
      },
      {
        id: 'part-orb-ring',
        name: 'Outer Ring',
        kind: 'ring',
        visible: true,
        group: 'B',
        radius: 0.88,
        thickness: 0.04,
        arcSweep: 1.0,
        count: 6,
        qLoops: 3,
        scale: 1.0,
        tiltX: 62,
        tiltY: 12,
        tiltZ: 0,
        spinSpeed: -0.45,
        spinAxis: 'z'
      },
      {
        id: 'part-orb-beads',
        name: 'Satellite Nodes',
        kind: 'beads',
        visible: true,
        group: 'B',
        radius: 0.88,
        thickness: 0.072,
        arcSweep: 1.0,
        count: 6,
        qLoops: 3,
        scale: 1.0,
        tiltX: 62,
        tiltY: 12,
        tiltZ: 0,
        spinSpeed: 0.92,
        spinAxis: 'z'
      }
    ];
  }

  // Default: Sculpted Knot + cleanly spaced Outer Ring (fixes tight clipping!)
  return [
    {
      id: 'part-knot-core',
      name: 'Sculpted Knot',
      kind: 'knot',
      visible: true,
      group: 'A',
      radius: 0.76, // maps to knot scale = radius / 3.0 ≈ 0.253
      thickness: 0.185,
      arcSweep: 1.0,
      count: 2,
      qLoops: 3,
      scale: 1.0,
      tiltX: 0,
      tiltY: 0,
      tiltZ: 0,
      spinSpeed: 0,
      spinAxis: 'y'
    },
    {
      id: 'part-knot-ring',
      name: 'Outer Ring',
      kind: 'ring',
      visible: true,
      group: 'B',
      radius: 1.08,
      thickness: 0.044,
      arcSweep: 1.0,
      count: 6,
      qLoops: 3,
      scale: 1.0,
      tiltX: 24,
      tiltY: 0,
      tiltZ: 0,
      spinSpeed: -0.45,
      spinAxis: 'z'
    }
  ];
}

export function createAddedPart(kind: PartKind, existingCount: number): ScenePart {
  const idx = existingCount + 1;
  if (kind === 'ring') {
    const tiltStep = ((idx - 1) * 38) % 140 - 40;
    return {
      id: nextPartId('ring'),
      name: `Halo Ring ${idx}`,
      kind: 'ring',
      visible: true,
      group: idx % 2 === 0 ? 'B' : 'A',
      radius: Math.min(1.48, 0.96 + (idx % 4) * 0.14),
      thickness: 0.04,
      arcSweep: idx % 2 === 0 ? 0.72 : 1.0,
      count: 6,
      qLoops: 3,
      scale: 1.0,
      tiltX: tiltStep,
      tiltY: ((idx * 25) % 90) - 45,
      tiltZ: 0,
      spinSpeed: idx % 2 === 0 ? 0.65 : -0.55,
      spinAxis: 'z'
    };
  }
  if (kind === 'beads') {
    return {
      id: nextPartId('beads'),
      name: `Orbit Beads ${idx}`,
      kind: 'beads',
      visible: true,
      group: 'B',
      radius: 1.18,
      thickness: 0.065,
      arcSweep: 1.0,
      count: 8,
      qLoops: 3,
      scale: 1.0,
      tiltX: 28,
      tiltY: -18,
      tiltZ: 0,
      spinSpeed: 0.85,
      spinAxis: 'z'
    };
  }
  if (kind === 'sphere') {
    return {
      id: nextPartId('sphere'),
      name: `Core Orb ${idx}`,
      kind: 'sphere',
      visible: true,
      group: 'B',
      radius: 0.32,
      thickness: 0.04,
      arcSweep: 1.0,
      count: 6,
      qLoops: 3,
      scale: 1.0,
      tiltX: 0,
      tiltY: 0,
      tiltZ: 0,
      spinSpeed: 0,
      spinAxis: 'y'
    };
  }
  return {
    id: nextPartId('knot'),
    name: `Torus Knot ${idx}`,
    kind: 'knot',
    visible: true,
    group: 'A',
    radius: 0.68,
    thickness: 0.14,
    arcSweep: 1.0,
    count: 2,
    qLoops: 3,
    scale: 1.0,
    tiltX: 15,
    tiltY: 15,
    tiltZ: 0,
    spinSpeed: 0.35,
    spinAxis: 'y'
  };
}
