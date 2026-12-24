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

export type PartsPresetId = 'torusknot' | 'gyro' | 'orb' | 'kinetic-detent' | 'chrono-dial';

export function createFormParts(preset: PartsPresetId): ScenePart[] {
  if (preset === 'kinetic-detent') {
    return [
      {
        id: 'part-kd-outer',
        name: 'Outer Kinetic Arc',
        kind: 'ring',
        visible: true,
        group: 'A',
        radius: 0.92,
        thickness: 0.052,
        arcSweep: 0.72,
        count: 6,
        qLoops: 3,
        scale: 1.0,
        tiltX: 20,
        tiltY: 0,
        tiltZ: 0,
        spinSpeed: -0.62,
        spinAxis: 'z'
      },
      {
        id: 'part-kd-inner',
        name: 'Inner Counter Arc',
        kind: 'ring',
        visible: true,
        group: 'B',
        radius: 0.62,
        thickness: 0.048,
        arcSweep: 0.58,
        count: 6,
        qLoops: 3,
        scale: 1.0,
        tiltX: -32,
        tiltY: 48,
        tiltZ: 0,
        spinSpeed: 0.92,
        spinAxis: 'z'
      },
      {
        id: 'part-kd-core',
        name: 'Detent Core',
        kind: 'sphere',
        visible: true,
        group: 'B',
        radius: 0.27,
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
        id: 'part-kd-nodes',
        name: 'Cardinal Detents',
        kind: 'beads',
        visible: true,
        group: 'B',
        radius: 1.12,
        thickness: 0.056,
        arcSweep: 1.0,
        count: 4,
        qLoops: 3,
        scale: 1.0,
        tiltX: 20,
        tiltY: 0,
        tiltZ: 0,
        spinSpeed: 0.38,
        spinAxis: 'z'
      }
    ];
  }

  if (preset === 'chrono-dial') {
    return [
      {
        id: 'part-cd-bezel',
        name: 'Outer Bezel Ring',
        kind: 'ring',
        visible: true,
        group: 'A',
        radius: 0.94,
        thickness: 0.046,
        arcSweep: 1.0,
        count: 12,
        qLoops: 3,
        scale: 1.0,
        tiltX: 16,
        tiltY: 0,
        tiltZ: 0,
        spinSpeed: 0.18,
        spinAxis: 'z'
      },
      {
        id: 'part-cd-ticks',
        name: '12 Index Detents',
        kind: 'beads',
        visible: true,
        group: 'A',
        radius: 0.76,
        thickness: 0.044,
        arcSweep: 1.0,
        count: 12,
        qLoops: 3,
        scale: 1.0,
        tiltX: 16,
        tiltY: 0,
        tiltZ: 0,
        spinSpeed: -0.24,
        spinAxis: 'z'
      },
      {
        id: 'part-cd-sweep',
        name: 'Sweeping Indicator',
        kind: 'ring',
        visible: true,
        group: 'B',
        radius: 0.54,
        thickness: 0.056,
        arcSweep: 0.34,
        count: 6,
        qLoops: 3,
        scale: 1.0,
        tiltX: 16,
        tiltY: 0,
        tiltZ: 0,
        spinSpeed: 1.25,
        spinAxis: 'z'
      },
      {
        id: 'part-cd-hub',
        name: 'Center Hub',
        kind: 'sphere',
        visible: true,
        group: 'B',
        radius: 0.22,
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
      }
    ];
  }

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

export function isPartsForm(formId: string): formId is 'torusknot' | 'gyro' | 'orb' | 'chrono-dial' {
  return formId === 'torusknot' || formId === 'gyro' || formId === 'orb' || formId === 'chrono-dial';
}

/**
 * Synthesizes crisp 0..24 SVG silhouette paths from visible composable 3D SceneParts
 * so custom outer rings, kinetic arcs, orbit nodes, spheres, and knots transfer authentically
 * into the 0-WebGL DOM UI Kit.
 */
export function partsToGlyphPaths(parts: ScenePart[]): { a: string[]; b: string[] } {
  const a: string[] = [];
  const b: string[] = [];
  const fmt = (v: number) => v.toFixed(2).replace(/\.?0+$/, '');

  for (const p of parts) {
    if (!p.visible) continue;
    const target = p.group === 'A' ? a : b;
    const sc = Math.max(0.4, Math.min(1.6, p.scale));

    if (p.kind === 'ring') {
      const rOuter = Math.max(3.2, Math.min(10.5, p.radius * 7.2 * sc));
      const strokeW = Math.max(0.9, Math.min(2.6, p.thickness * 26 * sc));
      const rInner = Math.max(1.5, rOuter - strokeW);
      if (p.arcSweep >= 0.99) {
        target.push(
          `M12 ${fmt(12 - rOuter)} A${fmt(rOuter)} ${fmt(rOuter)} 0 1 0 12 ${fmt(12 + rOuter)} A${fmt(rOuter)} ${fmt(rOuter)} 0 1 0 12 ${fmt(12 - rOuter)} M12 ${fmt(12 - rInner)} A${fmt(rInner)} ${fmt(rInner)} 0 1 1 12 ${fmt(12 + rInner)} A${fmt(rInner)} ${fmt(rInner)} 0 1 1 12 ${fmt(12 - rInner)} Z`
        );
      } else {
        const sweepRad = Math.max(0.18, Math.min(0.98, p.arcSweep)) * Math.PI * 2;
        const a0 = -Math.PI * 0.5 - sweepRad * 0.5;
        const a1 = a0 + sweepRad;
        const largeArc = sweepRad > Math.PI ? 1 : 0;
        const ox0 = 12 + Math.cos(a0) * rOuter;
        const oy0 = 12 + Math.sin(a0) * rOuter;
        const ox1 = 12 + Math.cos(a1) * rOuter;
        const oy1 = 12 + Math.sin(a1) * rOuter;
        const ix1 = 12 + Math.cos(a1) * rInner;
        const iy1 = 12 + Math.sin(a1) * rInner;
        const ix0 = 12 + Math.cos(a0) * rInner;
        const iy0 = 12 + Math.sin(a0) * rInner;
        target.push(
          `M${fmt(ox0)} ${fmt(oy0)} A${fmt(rOuter)} ${fmt(rOuter)} 0 ${largeArc} 1 ${fmt(ox1)} ${fmt(oy1)} L${fmt(ix1)} ${fmt(iy1)} A${fmt(rInner)} ${fmt(rInner)} 0 ${largeArc} 0 ${fmt(ix0)} ${fmt(iy0)} Z`
        );
      }
    } else if (p.kind === 'sphere') {
      const r = Math.max(1.8, Math.min(8.0, p.radius * 10.5 * sc));
      target.push(
        `M12 ${fmt(12 - r)} A${fmt(r)} ${fmt(r)} 0 1 0 12 ${fmt(12 + r)} A${fmt(r)} ${fmt(r)} 0 1 0 12 ${fmt(12 - r)} Z`
      );
    } else if (p.kind === 'beads') {
      const orbitR = Math.max(3.5, Math.min(9.8, p.radius * 7.6 * sc));
      const br = Math.max(0.9, Math.min(2.2, p.thickness * 18 * sc));
      const cnt = Math.max(3, Math.min(12, Math.round(p.count)));
      for (let i = 0; i < cnt; i++) {
        const ang = (Math.PI * 2 * i) / cnt - Math.PI * 0.5;
        const cx = 12 + Math.cos(ang) * orbitR;
        const cy = 12 + Math.sin(ang) * orbitR;
        target.push(
          `M${fmt(cx)} ${fmt(cy - br)} A${fmt(br)} ${fmt(br)} 0 1 0 ${fmt(cx)} ${fmt(cy + br)} A${fmt(br)} ${fmt(br)} 0 1 0 ${fmt(cx)} ${fmt(cy - br)} Z`
        );
      }
    } else {
      // Parametric knot rosette silhouette
      const kScale = Math.max(0.55, Math.min(1.25, (p.radius / 0.76) * sc));
      const r = 5.6 * kScale;
      const rIn = Math.max(1.6, r - 2.3 * kScale);
      target.push(
        `M12 ${fmt(12 - r)} C${fmt(12 + r * 0.85)} ${fmt(12 - r)} ${fmt(12 + r)} ${fmt(12 - r * 0.25)} ${fmt(12 + r * 0.72)} ${fmt(12 + r * 0.3)} C${fmt(12 + r * 0.35)} ${fmt(12 + r * 0.95)} ${fmt(12 - r * 0.35)} ${fmt(12 + r * 0.95)} ${fmt(12 - r * 0.72)} ${fmt(12 + r * 0.3)} C${fmt(12 - r)} ${fmt(12 - r * 0.25)} ${fmt(12 - r * 0.85)} ${fmt(12 - r)} 12 ${fmt(12 - r)} M12 ${fmt(12 - rIn)} A${fmt(rIn)} ${fmt(rIn)} 0 1 1 12 ${fmt(12 + rIn)} A${fmt(rIn)} ${fmt(rIn)} 0 1 1 12 ${fmt(12 - rIn)} Z`
      );
    }
  }

  return { a, b };
}
