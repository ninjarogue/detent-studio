import type {
  AgentState,
  BaseOperator,
  CharmSelection,
  FinishSpec,
  MotionState,
  PaletteSpec,
  PostOperator,
  ScreenOperator,
  SculptFormId
} from '../core/types';
import { hexToRgb01 } from '../core/palettes';
import {
  buildBeadsMesh,
  buildRingMesh,
  buildSphereMesh,
  buildTorusKnotMesh,
  extrudePolygons,
  type MeshData
} from './meshExtruder';
import { buildCharmMeshes, CHARM_ORDER, type CharmShapeId } from './charmMeshes';
import { createPartMeshKey, type ScenePart } from './partsModel';
import {
  getDiodeLatticeConfig,
  isDiscreteMatrixScreen,
  sampleMeshToDiodes,
  type DiodeLatticeConfig
} from './diodeSampler';

export interface RenderSceneInput {
  formId: SculptFormId;
  charmMode?: CharmSelection;
  finish: FinishSpec;
  palette: PaletteSpec;
  motion: MotionState;
  dark: boolean;
  paused: boolean;
  panelBias: number;
  sheetLift?: number;
  parts?: ScenePart[];
  selectedPartId?: string | null;
  hoveredPartId?: string | null;
  enablePicking?: boolean;
}

const BASE_IDX: Record<BaseOperator, number> = {
  editorial: 0,
  toon: 1,
  wire: 2,
  aura: 3,
  grain: 4,
  mist: 5,
  iridescent: 6,
  glass: 7,
  clay: 8
};

const SCREEN_IDX: Record<ScreenOperator, number> = {
  none: 0,
  halftone: 1,
  bayer: 2,
  bluenoise: 3,
  led: 4,
  engrave: 5,
  hatch: 6,
  riso: 7,
  sqled: 8,
  hexgrid: 9,
  louvers: 10,
  cross: 11,
  blocks: 12,
  braille: 13,
  perf: 14,
  segments: 15
};

const POST_IDX: Record<PostOperator, number> = {
  crisp: 0,
  paper: 1,
  bleed: 2,
  scanline: 3,
  phosphor: 4,
  register: 5
};

// ============================================================================
// GLSL ES 3.00 Shaders (Zero reserved words: no input/output/filter/sample/active)
// ============================================================================

const GEOM_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in float aPhase;

uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;
uniform mat3 uNormalMat;
uniform float uWaveAmp;
uniform float uWaveTime;
uniform float uTwistAmp;
uniform float uScalePulse;

out vec3 vViewPos;
out vec3 vViewNorm;
out vec3 vLocalPos;
out vec3 vLocalNorm;
out float vPhase;
out float vLinearDepth;

void main() {
  vec3 p = aPos;
  vec3 n = aNorm;

  // Cascade / Streaming phase-driven Z wave
  float wave = sin(uWaveTime - aPhase * 6.2831853);
  p.z += wave * uWaveAmp;

  // Twist axial torsion around Y axis
  if (abs(uTwistAmp) > 0.0001) {
    float tw = uTwistAmp * p.y;
    float ct = cos(tw);
    float st = sin(tw);
    p = vec3(p.x * ct - p.z * st, p.y, p.x * st + p.z * ct);
    n = normalize(vec3(n.x * ct - n.z * st, n.y, n.x * st + n.z * ct));
  }

  p *= uScalePulse;

  vec4 worldPos = uModel * vec4(p, 1.0);
  vec4 viewPos = uView * worldPos;

  vViewPos = viewPos.xyz;
  vViewNorm = normalize(uNormalMat * n);
  vLocalPos = aPos;
  vLocalNorm = normalize(aNorm);
  vPhase = aPhase;
  vLinearDepth = -viewPos.z;

  gl_Position = uProj * viewPos;
}
`;

const GEOM_FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vViewPos;
in vec3 vViewNorm;
in vec3 vLocalPos;
in vec3 vLocalNorm;
in float vPhase;
in float vLinearDepth;

uniform int uBase;
uniform int uScreen;
uniform int uGroup;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform vec3 uLightDir;
uniform float uDensity;
uniform float uEdge;
uniform float uContrast;
uniform float uGrain;
uniform float uDepthNear;
uniform float uDepthFar;
uniform float uFlowTime;
uniform float uGlowBoost;
uniform float uDark;
uniform float uHighlight;

layout(location = 0) out vec4 outCol;
layout(location = 1) out vec4 outND;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float luma3(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float bayer4Geom(ivec2 p) {
  int x = p.x & 3;
  int y = p.y & 3;
  int z = x ^ y;
  int v = ((z & 1) << 3) | ((y & 1) << 2) | (z & 2) | ((y >> 1) & 1);
  return (float(v) + 0.5) / 16.0;
}

float valueNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float clayMottle(vec3 lp) {
  vec2 p = lp.xy * 4.2 + vec2(lp.z * 3.1, -lp.z * 2.4);
  float n1 = valueNoise2(p);
  float n2 = valueNoise2(p * 2.35 + vec2(5.2, 1.3));
  float n3 = valueNoise2(p * 5.6 + vec2(1.7, 9.2));
  return n1 * 0.54 + n2 * 0.30 + n3 * 0.16;
}

void main() {
  vec3 N = normalize(gl_FrontFacing ? vViewNorm : -vViewNorm);
  vec3 V = normalize(-vViewPos);
  vec3 L = normalize(uLightDir);

  float ndl = dot(N, L) * 0.5 + 0.5;
  float tone = clamp((ndl - 0.5) * uContrast + 0.5, 0.0, 1.0);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.35);
  float spec = pow(clamp(dot(reflect(-L, N), V), 0.0, 1.0), 18.0);
  float depthT = clamp((vLinearDepth - uDepthNear) / max(0.5, uDepthFar - uDepthNear), 0.0, 0.985);

  // Per-group palette pairing so A reads crisp structural surface & B pops accent!
  vec3 gHi = (uGroup == 0) ? uC1 : mix(uC2, uC1, 0.34);
  vec3 gMid = (uGroup == 0) ? mix(uC3, uC1, 0.58) : uC2;
  vec3 gLo = (uGroup == 0) ? mix(uC3, uC1, 0.12) : mix(uC3, uC2, 0.38);

  float flowPulse = 0.5 + 0.5 * sin(uFlowTime * 4.2 - vPhase * 6.2831853);
  float sheen = flowPulse * uGlowBoost * 0.24;

  vec3 col = gMid;

  if (uBase == 0) {
    // Editorial: flat 3-band cel fill + crisp specular accent
    if (tone > 0.65) {
      col = gHi;
    } else if (tone > 0.33) {
      col = gMid;
    } else {
      col = gLo;
    }
    if (spec > 0.62) {
      col = mix(col, uC1, 0.38);
    }
    col = mix(col, uC1, sheen * 0.65);
  } else if (uBase == 1) {
    // Poster 2T (Toon): bold high-contrast 2-tone cutout
    vec3 hiCol = (uGroup == 0) ? uC1 : uC2;
    vec3 loCol = (uGroup == 0) ? uC3 : mix(uC3, uC2, 0.26);
    col = (tone > 0.50) ? hiCol : loCol;
    col += mix(uC2, uC1, 0.5) * sheen * 0.3;
  } else if (uBase == 2) {
    // CAD Wire: smoked dark body so glowing contours & bevels dominate
    vec3 shellBase = mix(uC3, vec3(0.025, 0.032, 0.048), 0.45);
    vec3 rimGlow = (uGroup == 0) ? mix(uC1, uC2, 0.28) : uC2;
    col = mix(shellBase, rimGlow, fres * (0.28 + 0.42 * uEdge) + smoothstep(0.55, 0.98, tone) * 0.14);
    col += rimGlow * sheen * 0.45;
  } else if (uBase == 3) {
    // Soft Aura: velvety silk matte wrap + luminous Fresnel halo
    float wrapT = smoothstep(0.04, 0.96, tone);
    vec3 matte = mix(gLo, gHi, wrapT);
    vec3 rimCol = (uGroup == 0) ? mix(uC2, uC1, 0.55) : mix(uC1, uC2, 0.45);
    col = mix(matte, rimCol, fres * (0.48 + 0.42 * uEdge)) + rimCol * spec * 0.22;
    col += rimCol * sheen * 0.55;
  } else if (uBase == 4) {
    // Silk Grain: smooth tonal ramp + fine print tooth + crisp rim kiss
    float tooth = (hash12(floor(gl_FragCoord.xy)) - 0.5) * (0.14 + uGrain * 0.28);
    float smoothT = clamp(pow(tone, 0.92) + tooth, 0.0, 1.0);
    col = mix(gLo, gHi, smoothT);
    col = mix(col, uC1, fres * 0.20 + spec * 0.24);
    col += uC2 * sheen * (uGroup == 1 ? 0.55 : 0.2);
  } else if (uBase == 5) {
    // Depth Mist: architectural fog fading recessed planes into deep c3 mist
    float nearLit = smoothstep(0.08, 0.95, tone);
    vec3 nearCol = mix(gMid, gHi, nearLit);
    vec3 fogCol = mix(uC3, vec3(0.03, 0.04, 0.07), uDark * 0.35);
    float fogAmt = smoothstep(0.18, 0.88, depthT);
    col = mix(nearCol, fogCol, fogAmt * 0.78);
    col = mix(col, (uGroup == 1 ? uC2 : uC1), fres * 0.30);
    col += mix(uC2, uC1, 0.4) * sheen * 0.42;
  } else if (uBase == 6) {
    // Iridescent Cel: silver-tinted beveled rim + pearlescent diagonal two-tone inner face
    float diagT = clamp(0.46 + (vLocalPos.x * 0.44 - vLocalPos.y * 0.46) + (N.x * 0.22 - N.y * 0.16), 0.0, 1.0);
    if (uGroup == 0) {
      // Sculpted translucent silver-tinted bevel rim with crisp stepped highlight bands
      vec3 rimLight = mix(uC1, vec3(0.96, 0.96, 0.99), 0.48);
      vec3 rimMid = mix(uC1, uC2, 0.24);
      vec3 rimShade = mix(mix(uC1, uC2, 0.35), uC3, 0.28);
      if (tone > 0.68) col = rimLight;
      else if (tone > 0.38) col = rimMid;
      else col = rimShade;
      // Crisp cel bevel specular flash
      float rimFlash = smoothstep(0.42, 0.52, spec + fres * 0.38);
      col = mix(col, vec3(1.0), rimFlash * 0.52);
    } else {
      // Smooth pearlescent face gradient (c1 -> cool lilac/sky -> c2)
      vec3 pearlMid = mix(uC1, uC2, 0.46) + vec3(0.03, 0.01, 0.06);
      vec3 faceCol = (diagT < 0.5)
        ? mix(uC1, pearlMid, diagT * 2.0)
        : mix(pearlMid, uC2, (diagT - 0.5) * 2.0);
      // Subtle translucent bevel glow at edges
      col = mix(faceCol, mix(uC1, vec3(1.0), 0.65), fres * 0.34);
      if (spec > 0.52) col = mix(col, vec3(1.0), 0.35);
    }
    col = mix(col, vec3(1.0), sheen * 0.28);
  } else if (uBase == 7) {
    // Glossy Glass Cel: pale ice-acrylic body + crisp diagonal reflection streaks + bright rim
    vec3 glassCore = mix(uC1, vec3(0.98, 0.99, 1.0), 0.42);
    vec3 glassTint = mix(uC1, uC2, (uGroup == 0) ? 0.42 : 0.28);
    vec3 glassDeep = mix(uC2, uC3, 0.32);
    // Crisp stepped glass refraction gradient
    col = mix(glassCore, glassTint, clamp(0.28 + fres * 0.65 + (1.0 - tone) * 0.32, 0.0, 1.0));
    if (tone < 0.30 && uGroup == 0) {
      col = mix(col, glassDeep, 0.36);
    }
    // Two razor-crisp cel-shaded diagonal glossy specular bands!
    float diagCoord = vLocalPos.x * 0.72 + vLocalPos.y * 0.68 + N.x * 0.34 - N.y * 0.26;
    float streakWide = smoothstep(0.08, 0.11, diagCoord) * (1.0 - smoothstep(0.32, 0.35, diagCoord));
    float streakThin = smoothstep(-0.24, -0.21, diagCoord) * (1.0 - smoothstep(-0.14, -0.11, diagCoord));
    float glossMask = max(streakWide * 0.72, streakThin * 0.55);
    col = mix(col, vec3(1.0), glossMask);
    // Bright white glass rim highlight
    float rimGlint = smoothstep(0.54, 0.66, fres + spec * 0.45);
    col = mix(col, vec3(1.0), rimGlint * 0.58);
    col = mix(col, vec3(1.0), sheen * 0.32);
  } else {
    // Mottled Clay Cel (uBase == 8): tactile organic speckled terracotta/sage cel bands + crisp rim kiss
    float m = clayMottle(vLocalPos);
    float pit = smoothstep(0.56, 0.76, m);
    float speck = smoothstep(0.76, 0.88, valueNoise2(vLocalPos.xy * 11.5 + vec2(vLocalPos.z * 7.0)));
    float celTone = clamp(tone + (m - 0.5) * (0.34 + uGrain * 0.28), 0.0, 1.0);
    vec3 clayHi = (uGroup == 0) ? mix(uC1, vec3(0.98, 0.97, 0.95), 0.18) : mix(uC1, uC2, 0.38);
    vec3 clayMid = (uGroup == 0) ? mix(uC1, uC2, 0.52) : uC2;
    vec3 clayLo = mix(uC2, uC3, 0.44);
    if (celTone > 0.64) {
      col = clayHi;
    } else if (celTone > 0.34) {
      col = clayMid;
    } else {
      col = clayLo;
    }
    // Organic mottled crater variation + mineral flecks
    col = mix(col, mix(clayLo, uC3, 0.18), pit * 0.28);
    col = mix(col, mix(uC1, vec3(1.0), 0.45), speck * 0.32);
    // Crisp bright edge highlight along bevel shoulder
    float rimKiss = smoothstep(0.58, 0.68, fres * 0.8 + spec * 0.55);
    col = mix(col, mix(uC1, vec3(1.0), 0.65), rimKiss * 0.48);
    col = mix(col, uC1, sheen * 0.30);
  }

  // Tactile hover/selection rim glow for direct canvas picking
  if (uHighlight > 0.01) {
    vec3 hlCol = mix(uC1, vec3(1.0), 0.42);
    col = mix(col, hlCol, clamp((0.14 + fres * 0.62) * uHighlight, 0.0, 0.85));
  }

  col = clamp(col, 0.0, 1.0);
  vec4 finalOut = vec4(col, 1.0);

  // ==========================================================================
  // Object-Locked 3D Solid-Matrix Surface Shading (Bayer 4x4, Perf Solid, Tile Monolith)
  // Discrete LED/OLED/Hex/VFD/Plus/Block/Braille finishes render solid here for
  // depth occlusion + lush phosphor halo, then draw whole 3D billboard diodes in Pass 1B!
  // ==========================================================================
  if (uScreen == 2 || uScreen == 14 || uScreen == 15) {
    vec3 ln = normalize(vLocalNorm);
    vec3 an = abs(ln);
    bool isFrontBack = (an.z >= an.x && an.z >= an.y);

    vec2 surfPos;
    if (isFrontBack) {
      surfPos = vLocalPos.xy;
    } else {
      vec2 wallN = normalize(ln.xy + vec2(1e-5, 0.0));
      vec2 wallT = vec2(-wallN.y, wallN.x);
      surfPos = vec2(dot(vLocalPos.xy, wallT), vLocalPos.z);
    }

    float densT = clamp((uDensity - 20.0) / 72.0, 0.0, 1.0);
    float objFreq = mix(10.0, 36.0, densT);

    vec3 dfp = fwidth(vLocalPos) * objFreq;
    float pxSpan = isFrontBack
      ? max(dfp.x, dfp.y)
      : max(length(dfp.xy), dfp.z);
    float aa = clamp(pxSpan * 0.65, 0.024, 0.28);
    float moireFade = smoothstep(0.75, 1.55, pxSpan);

    if (uScreen == 2) {
      // 2: Object-Locked 4x4 Bayer Ordered Dither
      float lum = clamp((luma3(col) - 0.5) * uContrast + 0.5, 0.0, 1.0);
      ivec2 bCell = ivec2(floor(surfPos * objFreq * 2.15 + 1024.0));
      float thr = bayer4Geom(bCell);
      float lvl = lum + (thr - 0.5) * 0.88;
      vec3 bRgb = (lvl > 0.66)
        ? uC1
        : (lvl > 0.33 ? ((lum > 0.42 && luma3(col) > 0.42) ? mix(col, uC2, 0.35) : uC2) : uC3);
      finalOut = vec4(mix(bRgb, col, moireFade * 0.65), 1.0);
    } else if (uScreen == 14) {
      // 14: Perf Solid — solid 3D machined body precision-punched with object-locked Braun perforations!
      float lum = clamp((luma3(col) - 0.5) * uContrast + 0.5, 0.0, 1.0);
      vec2 pfLocal = fract(surfPos * objFreq + vec2(0.5)) - 0.5;
      float pfDist = length(pfLocal);
      float holeR = mix(0.285, 0.155, lum);
      float holeMask = (1.0 - smoothstep(holeR - aa, holeR + aa * 0.85, pfDist)) * (1.0 - moireFade * 0.75);
      float rimGlint = (1.0 - smoothstep(holeR - 0.02, holeR + 0.09 + aa * 0.4, length(pfLocal - vec2(0.05, -0.05)))) * (1.0 - holeMask);
      vec3 solidBody = mix(col, mix(uC1, uC2, 0.25), 0.12);
      vec3 holeInk = mix(uC3, vec3(0.02, 0.025, 0.035), 0.65);
      finalOut = vec4(mix(solidBody + uC1 * rimGlint * 0.16, holeInk, holeMask * 0.92), 1.0);
    } else if (uScreen == 15) {
      // 15: Tile Monolith — solid 3D body etched into object-locked beveled micro-squares!
      vec2 tCoord = surfPos * (objFreq * 0.90) + vec2(0.5);
      vec2 tIdx = floor(tCoord);
      vec2 tLocal = fract(tCoord) - 0.5;
      float tileVar = (hash12(tIdx) - 0.5) * 0.08;
      vec3 tileTone = clamp(col + vec3(tileVar), 0.0, 1.0);
      float seamEdge = max(abs(tLocal.x), abs(tLocal.y));
      float seamMask = smoothstep(0.415 - aa * 0.45, 0.475 + aa * 0.45, seamEdge) * (1.0 - moireFade * 0.72);
      float bevelHi = (smoothstep(0.32, 0.41, -tLocal.x) + smoothstep(0.32, 0.41, tLocal.y)) * (1.0 - moireFade);
      vec3 seamInk = mix(uC3, vec3(0.02, 0.025, 0.04), 0.58);
      finalOut = vec4(mix(tileTone + uC1 * clamp(bevelHi, 0.0, 1.0) * 0.10, seamInk, seamMask * 0.78), 1.0);
    }
  }

  outCol = vec4(clamp(finalOut.rgb, 0.0, 1.0), clamp(finalOut.a, 0.0, 1.0));
  outND = vec4(N * 0.5 + 0.5, depthT);
}
`;

const DIODE_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 aInstPos;
layout(location = 2) in vec3 aInstNorm;
layout(location = 3) in float aInstPhase;

uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;
uniform mat3 uNormalMat;
uniform float uWaveAmp;
uniform float uWaveTime;
uniform float uTwistAmp;
uniform float uScalePulse;
uniform vec2 uDiodeSize;

out vec2 vQuadUv;
out vec3 vViewPos;
out vec3 vViewNorm;
out vec3 vLocalPos;
out float vPhase;
out float vLinearDepth;
out float vGrazing;

void main() {
  vec3 p = aInstPos;
  vec3 n = aInstNorm;

  float wave = sin(uWaveTime - aInstPhase * 6.2831853);
  p.z += wave * uWaveAmp;

  if (abs(uTwistAmp) > 0.0001) {
    float tw = uTwistAmp * p.y;
    float ct = cos(tw);
    float st = sin(tw);
    p = vec3(p.x * ct - p.z * st, p.y, p.x * st + p.z * ct);
    n = normalize(vec3(n.x * ct - n.z * st, n.y, n.x * st + n.z * ct));
  }

  p *= uScalePulse;

  vec4 worldPos = uModel * vec4(p, 1.0);
  vec4 viewCenter = uView * worldPos;
  vec3 viewN = normalize(uNormalMat * n);
  vec3 viewDir = normalize(-viewCenter.xyz);
  float ndv = dot(viewN, viewDir);

  // Cull rear and ultra-grazing edge-on diodes so side walls stay crisp and never stack into white bars
  if (ndv < 0.06) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vQuadUv = vec2(0.0);
    vViewPos = viewCenter.xyz;
    vViewNorm = viewN;
    vLocalPos = aInstPos;
    vPhase = aInstPhase;
    vLinearDepth = -viewCenter.z;
    vGrazing = 0.0;
    return;
  }

  float grazing = smoothstep(0.06, 0.65, ndv);
  float modelScale = length(vec3(uModel[0][0], uModel[0][1], uModel[0][2])) * uScalePulse;
  vec2 qSize = uDiodeSize * modelScale * mix(0.58, 1.0, grazing);

  // Camera-facing whole diode quad + small view-space Z bias toward camera so visible diodes sit cleanly over solid mesh
  float depthBias = min(min(qSize.x, qSize.y) * 0.62, 0.032);
  vec3 viewCorner = viewCenter.xyz + vec3(aCorner * qSize, depthBias);

  vQuadUv = aCorner;
  vViewPos = viewCenter.xyz;
  vViewNorm = viewN;
  vLocalPos = aInstPos;
  vPhase = aInstPhase;
  vLinearDepth = -viewCenter.z;
  vGrazing = grazing;

  gl_Position = uProj * vec4(viewCorner, 1.0);
}
`;

const DIODE_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vQuadUv;
in vec3 vViewPos;
in vec3 vViewNorm;
in vec3 vLocalPos;
in float vPhase;
in float vLinearDepth;
in float vGrazing;

uniform int uBase;
uniform int uScreen;
uniform int uGroup;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform vec3 uLightDir;
uniform float uEdge;
uniform float uContrast;
uniform float uGrain;
uniform float uDepthNear;
uniform float uDepthFar;
uniform float uFlowTime;
uniform float uGlowBoost;
uniform float uDark;
uniform float uHighlight;

out vec4 outDiode;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float luma3(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float valueNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float clayMottle(vec3 lp) {
  vec2 p = lp.xy * 4.2 + vec2(lp.z * 3.1, -lp.z * 2.4);
  float n1 = valueNoise2(p);
  float n2 = valueNoise2(p * 2.35 + vec2(5.2, 1.3));
  float n3 = valueNoise2(p * 5.6 + vec2(1.7, 9.2));
  return n1 * 0.54 + n2 * 0.30 + n3 * 0.16;
}

void main() {
  vec3 N = normalize(vViewNorm);
  vec3 V = normalize(-vViewPos);
  vec3 L = normalize(uLightDir);

  float ndl = dot(N, L) * 0.5 + 0.5;
  float tone = clamp((ndl - 0.5) * uContrast + 0.5, 0.0, 1.0);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.35);
  float spec = pow(clamp(dot(reflect(-L, N), V), 0.0, 1.0), 18.0);
  float depthT = clamp((vLinearDepth - uDepthNear) / max(0.5, uDepthFar - uDepthNear), 0.0, 0.985);

  vec3 gHi = (uGroup == 0) ? uC1 : mix(uC2, uC1, 0.34);
  vec3 gMid = (uGroup == 0) ? mix(uC3, uC1, 0.58) : uC2;
  vec3 gLo = (uGroup == 0) ? mix(uC3, uC1, 0.12) : mix(uC3, uC2, 0.38);

  float flowPulse = 0.5 + 0.5 * sin(uFlowTime * 4.2 - vPhase * 6.2831853);
  float sheen = flowPulse * uGlowBoost * 0.24;

  vec3 col = gMid;

  if (uBase == 0) {
    if (tone > 0.65) col = gHi;
    else if (tone > 0.33) col = gMid;
    else col = gLo;
    if (spec > 0.62) col = mix(col, uC1, 0.38);
    col = mix(col, uC1, sheen * 0.65);
  } else if (uBase == 1) {
    vec3 hiCol = (uGroup == 0) ? uC1 : uC2;
    vec3 loCol = (uGroup == 0) ? uC3 : mix(uC3, uC2, 0.26);
    col = (tone > 0.50) ? hiCol : loCol;
    col += mix(uC2, uC1, 0.5) * sheen * 0.3;
  } else if (uBase == 2) {
    vec3 shellBase = mix(uC3, vec3(0.025, 0.032, 0.048), 0.45);
    vec3 rimGlow = (uGroup == 0) ? mix(uC1, uC2, 0.28) : uC2;
    col = mix(shellBase, rimGlow, fres * (0.28 + 0.42 * uEdge) + smoothstep(0.55, 0.98, tone) * 0.14);
    col += rimGlow * sheen * 0.45;
  } else if (uBase == 3) {
    float wrapT = smoothstep(0.04, 0.96, tone);
    vec3 matte = mix(gLo, gHi, wrapT);
    vec3 rimCol = (uGroup == 0) ? mix(uC2, uC1, 0.55) : mix(uC1, uC2, 0.45);
    col = mix(matte, rimCol, fres * (0.48 + 0.42 * uEdge)) + rimCol * spec * 0.22;
    col += rimCol * sheen * 0.55;
  } else if (uBase == 4) {
    // Object-stable micro-tooth so individual diodes never shimmer while spinning
    float tooth = (hash12(floor(vLocalPos.xy * 120.0 + vLocalPos.z * 73.0)) - 0.5) * (0.12 + uGrain * 0.24);
    float smoothT = clamp(pow(tone, 0.92) + tooth, 0.0, 1.0);
    col = mix(gLo, gHi, smoothT);
    col = mix(col, uC1, fres * 0.18 + spec * 0.24);
    col += uC2 * sheen * (uGroup == 1 ? 0.55 : 0.2);
  } else if (uBase == 5) {
    float nearLit = smoothstep(0.08, 0.95, tone);
    vec3 nearCol = mix(gMid, gHi, nearLit);
    vec3 fogCol = mix(uC3, vec3(0.03, 0.04, 0.07), uDark * 0.35);
    float fogAmt = smoothstep(0.18, 0.88, depthT);
    col = mix(nearCol, fogCol, fogAmt * 0.78);
    col = mix(col, (uGroup == 1 ? uC2 : uC1), fres * 0.30);
    col += mix(uC2, uC1, 0.4) * sheen * 0.42;
  } else if (uBase == 6) {
    float diagT = clamp(0.46 + (vLocalPos.x * 0.44 - vLocalPos.y * 0.46) + (N.x * 0.22 - N.y * 0.16), 0.0, 1.0);
    vec3 pearlMid = mix(uC1, uC2, 0.46) + vec3(0.03, 0.01, 0.06);
    col = (diagT < 0.5) ? mix(uC1, pearlMid, diagT * 2.0) : mix(pearlMid, uC2, (diagT - 0.5) * 2.0);
    col = mix(col, vec3(1.0), fres * 0.34 + sheen * 0.28);
  } else if (uBase == 7) {
    vec3 glassCore = mix(uC1, vec3(0.98, 0.99, 1.0), 0.42);
    vec3 glassTint = mix(uC1, uC2, (uGroup == 0) ? 0.42 : 0.28);
    col = mix(glassCore, glassTint, clamp(0.28 + fres * 0.65 + (1.0 - tone) * 0.32, 0.0, 1.0));
    col = mix(col, vec3(1.0), smoothstep(0.54, 0.66, fres + spec * 0.45) * 0.55 + sheen * 0.32);
  } else {
    float m = clayMottle(vLocalPos);
    float celTone = clamp(tone + (m - 0.5) * (0.34 + uGrain * 0.28), 0.0, 1.0);
    vec3 clayHi = (uGroup == 0) ? mix(uC1, vec3(0.98, 0.97, 0.95), 0.18) : mix(uC1, uC2, 0.38);
    vec3 clayMid = (uGroup == 0) ? mix(uC1, uC2, 0.52) : uC2;
    vec3 clayLo = mix(uC2, uC3, 0.44);
    col = (celTone > 0.64) ? clayHi : (celTone > 0.34 ? clayMid : clayLo);
    col = mix(col, uC1, sheen * 0.30);
  }

  if (uHighlight > 0.01) {
    vec3 hlCol = mix(uC1, vec3(1.0), 0.42);
    col = mix(col, hlCol, clamp((0.14 + fres * 0.62) * uHighlight, 0.0, 0.85));
  }
  col = clamp(col, 0.0, 1.0);

  // Iconic Whole-Diode Hardware OLED SDF (never sliced, never stretched!)
  vec2 cellLocal = vQuadUv;
  float aa = clamp(max(fwidth(vQuadUv.x), fwidth(vQuadUv.y)) * 1.10, 0.024, 0.13);
  float cLum = clamp((luma3(col) - 0.46) * uContrast + 0.54, 0.0, 1.0);
  float ledOn = smoothstep(0.06, 0.88, cLum) * mix(0.38, 1.0, vGrazing);

  float litMask = 0.0;
  float socketMask = 0.0;
  float dome = 0.0;

  if (uScreen == 4) {
    // 4: Classic Circular OLED LED Matrix
    float dist = length(cellLocal);
    float diodeR = mix(0.18, 0.41, ledOn);
    litMask = 1.0 - smoothstep(diodeR - aa, diodeR + aa * 0.78, dist);
    socketMask = 1.0 - smoothstep(0.35 - aa * 0.5, 0.42 + aa * 0.5, dist);
    dome = exp(-dot(cellLocal - vec2(-0.07, 0.08), cellLocal - vec2(-0.07, 0.08)) * 42.0);
  } else if (uScreen == 8) {
    // 8: Pixel OLED (dense rounded-square micro-tiles)
    float tileH = mix(0.26, 0.455, ledOn);
    float rad = 0.095;
    vec2 q = abs(cellLocal) - vec2(max(0.02, tileH - rad));
    float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
    litMask = 1.0 - smoothstep(-aa, aa, sd);
    vec2 qs = abs(cellLocal) - vec2(0.36);
    float sds = length(max(qs, 0.0)) + min(max(qs.x, qs.y), 0.0) - 0.08;
    socketMask = 1.0 - smoothstep(-aa, aa, sds);
    dome = smoothstep(0.35, -0.35, cellLocal.x - cellLocal.y) * 0.55;
  } else if (uScreen == 9) {
    // 9: Hex Honeycomb Matrix (regular pointy-top hexagon inside 1.04 x 1.18 quad)
    vec2 hp = cellLocal * vec2(1.0, 1.1346);
    vec2 ap = abs(hp);
    float hexMetric = max(ap.x, dot(ap, vec2(0.5, 0.8660254)));
    float hexR = mix(0.23, 0.445, ledOn);
    litMask = 1.0 - smoothstep(hexR - aa, hexR + aa * 0.78, hexMetric);
    socketMask = 1.0 - smoothstep(0.41 - aa * 0.5, 0.46 + aa * 0.5, hexMetric);
    dome = smoothstep(0.32, -0.32, cellLocal.x - cellLocal.y) * 0.50;
  } else if (uScreen == 10) {
    // 10: VFD Horizontal Segmented Light Bars
    vec2 barSize = vec2(mix(0.34, 0.435, ledOn), mix(0.15, 0.35, ledOn));
    vec2 qb = abs(cellLocal) - max(barSize - vec2(0.06), vec2(0.01));
    float sdb = length(max(qb, 0.0)) + min(max(qb.x, qb.y), 0.0) - 0.06;
    litMask = 1.0 - smoothstep(-aa, aa, sdb);
    vec2 qbs = abs(cellLocal) - vec2(0.38, 0.28);
    float sdbs = length(max(qbs, 0.0)) + min(max(qbs.x, qbs.y), 0.0) - 0.05;
    socketMask = 1.0 - smoothstep(-aa, aa, sdbs);
    dome = exp(-cellLocal.y * cellLocal.y * 36.0) * 0.65;
  } else if (uScreen == 11) {
    // 11: Plus Reticle (+ crosshair micro-diode matrix)
    float armLen = mix(0.18, 0.43, ledOn);
    float armThk = mix(0.065, 0.135, ledOn);
    float dH = max(abs(cellLocal.x) - armLen, abs(cellLocal.y) - armThk);
    float dV = max(abs(cellLocal.y) - armLen, abs(cellLocal.x) - armThk);
    float dCross = min(dH, dV);
    litMask = 1.0 - smoothstep(-aa, aa, dCross);
    socketMask = 1.0 - smoothstep(0.38 - aa * 0.5, 0.45 + aa * 0.5, max(abs(cellLocal.x), abs(cellLocal.y)));
    dome = exp(-dot(cellLocal, cellLocal) * 28.0) * 0.55;
  } else if (uScreen == 12) {
    // 12: OpenCode/TUI Block Shade (4-tier stepped density blocks)
    float tier = floor(clamp(cLum * 3.99, 0.0, 3.0));
    float bHalf = (tier < 0.5) ? 0.16 : (tier < 1.5) ? 0.28 : (tier < 2.5) ? 0.39 : 0.465;
    float sdBox = max(abs(cellLocal.x), abs(cellLocal.y)) - bHalf;
    if (tier < 0.5) {
      float innerCut = max(abs(cellLocal.x), abs(cellLocal.y)) - 0.07;
      litMask = (1.0 - smoothstep(-aa, aa, sdBox)) * smoothstep(-aa, aa, innerCut);
    } else {
      litMask = 1.0 - smoothstep(-aa, aa, sdBox);
    }
    socketMask = 1.0 - smoothstep(0.42 - aa * 0.5, 0.47 + aa * 0.5, max(abs(cellLocal.x), abs(cellLocal.y)));
    dome = (tier >= 2.5) ? smoothstep(0.35, -0.35, cellLocal.x - cellLocal.y) * 0.38 : 0.15;
  } else if (uScreen == 13) {
    // 13: OpenCode/Terminal 2x4 Braille Sub-Dot Matrix
    vec2 uv01 = cellLocal + 0.5;
    vec2 subGrid = vec2(2.0, 4.0);
    vec2 pinCell = floor(uv01 * subGrid);
    vec2 pinLocal = fract(uv01 * subGrid) - 0.5;
    int pxI = int(clamp(pinCell.x, 0.0, 1.0));
    int pyI = int(clamp(pinCell.y, 0.0, 3.0));
    int pinIdx = pyI * 2 + pxI;
    float pinRank = 0.0;
    if (pinIdx == 0) pinRank = 0.08;
    else if (pinIdx == 7) pinRank = 0.18;
    else if (pinIdx == 3) pinRank = 0.30;
    else if (pinIdx == 4) pinRank = 0.42;
    else if (pinIdx == 1) pinRank = 0.54;
    else if (pinIdx == 6) pinRank = 0.66;
    else if (pinIdx == 2) pinRank = 0.78;
    else pinRank = 0.88;
    float pinDist = length(pinLocal * vec2(1.0, 0.92));
    float pinActive = step(pinRank, cLum);
    float pAA = clamp(aa * 2.2, 0.04, 0.22);
    litMask = pinActive * (1.0 - smoothstep(0.31 - pAA, 0.34 + pAA, pinDist));
    socketMask = (1.0 - pinActive) * (1.0 - smoothstep(0.24 - pAA, 0.28 + pAA, pinDist));
    dome = exp(-pinDist * pinDist * 16.0) * 0.45 * pinActive;
  }

  vec3 socketCol = mix(uC3, vec3(0.03, 0.035, 0.05), 0.78);
  vec3 diodeCol = mix(col, mix(uC1, uC2, 0.28), 0.22) * (1.02 + 0.40 * ledOn) * mix(0.66, 1.0, vGrazing);
  diodeCol += uC1 * dome * 0.28 * max(0.35, ledOn) * mix(0.45, 1.0, vGrazing);

  vec3 outRgb = vec3(0.0);
  float outA = 0.0;
  if (litMask > 0.005) {
    outRgb = clamp(diodeCol, 0.0, 1.0);
    outA = litMask;
  } else if (socketMask > 0.005) {
    outRgb = socketCol;
    outA = socketMask * (uBase == 2 ? 0.22 : (uDark > 0.5 ? 0.20 : 0.46));
  }

  if (outA < 0.008) discard;
  outDiode = vec4(outRgb, clamp(outA, 0.0, 1.0));
}
`;

const PICK_FRAG_SRC = `#version 300 es
precision highp float;

uniform vec4 uPickColor;
out vec4 outPick;

void main() {
  outPick = uPickColor;
}
`;

const POST_VERT_SRC = `#version 300 es
precision highp float;

const vec2 QUAD[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);

out vec2 vUv;

void main() {
  vec2 p = QUAD[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const POST_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;

uniform sampler2D uColTex;
uniform sampler2D uNdTex;
uniform sampler2D uMatTex;
uniform vec2 uRes;
uniform float uDpr;
uniform int uBase;
uniform int uScreen;
uniform int uPost;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform float uDensity;
uniform float uEdge;
uniform float uContrast;
uniform float uGrain;
uniform float uDark;
uniform float uTime;

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float bayer4(ivec2 p) {
  int x = p.x & 3;
  int y = p.y & 3;
  int z = x ^ y;
  int v = ((z & 1) << 3) | ((y & 1) << 2) | (z & 2) | ((y >> 1) & 1);
  return (float(v) + 0.5) / 16.0;
}

vec2 rot2(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

// Compute straight-alpha-safe Sobel edge from MRT normal + depth + exact solid geometry mask
float computeEdge(vec2 uv, vec2 pxStep, float thickness) {
  vec2 o = pxStep * thickness;
  vec4 ndC = texture(uNdTex, uv);
  vec4 ndL = texture(uNdTex, uv - vec2(o.x, 0.0));
  vec4 ndR = texture(uNdTex, uv + vec2(o.x, 0.0));
  vec4 ndD = texture(uNdTex, uv - vec2(0.0, o.y));
  vec4 ndU = texture(uNdTex, uv + vec2(0.0, o.y));

  float mC = step(ndC.a, 0.994);
  float mL = step(ndL.a, 0.994);
  float mR = step(ndR.a, 0.994);
  float mD = step(ndD.a, 0.994);
  float mU = step(ndU.a, 0.994);

  float aDiff = abs(mL - mR) + abs(mD - mU);
  float silEdge = smoothstep(0.18, 0.85, aDiff);

  if (mC < 0.5) return silEdge * 0.85;

  vec3 nDiffX = (ndL.rgb - ndR.rgb) * 2.0;
  vec3 nDiffY = (ndD.rgb - ndU.rgb) * 2.0;
  float nMag = length(nDiffX) + length(nDiffY);
  float dMag = abs(ndL.a - ndR.a) + abs(ndD.a - ndU.a);

  float normEdge = smoothstep(0.36, 0.96, nMag);
  float depthEdge = smoothstep(0.045, 0.17, dMag);

  return clamp(max(silEdge, max(normEdge * 0.95, depthEdge)), 0.0, 1.0);
}

// Alpha-weighted halo blur (straight alpha, zero white/dark fringes!)
vec4 computeHalo(vec2 uv, vec2 pxStep, float radiusPx) {
  vec3 accRgb = vec3(0.0);
  float accA = 0.0;
  float totalW = 0.0;

  for (int k = 0; k < 12; k++) {
    float ang = float(k) * 0.5235988;
    vec2 dir = vec2(cos(ang), sin(ang));
    vec4 s1 = texture(uColTex, clamp(uv + dir * pxStep * radiusPx * 0.55, 0.0, 1.0));
    vec4 s2 = texture(uColTex, clamp(uv + dir * pxStep * radiusPx, 0.0, 1.0));
    accRgb += s1.rgb * s1.a * 1.15 + s2.rgb * s2.a * 0.65;
    accA += s1.a * 1.15 + s2.a * 0.65;
    totalW += 1.80;
  }

  float meanA = accA / totalW;
  vec3 meanRgb = (accA > 0.001) ? (accRgb / accA) : uC2;
  return vec4(meanRgb, meanA);
}

// Crisp corner crop marks for 'register' Post operator
float cropMarksMask(vec2 px, vec2 logicalRes) {
  vec2 m = min(px, logicalRes - px);
  float pad = min(logicalRes.x, logicalRes.y) * 0.085;
  float arm = 18.0;
  float thick = 1.25;

  float nearX = step(abs(m.x - pad), thick * 0.5) * step(pad, m.y) * step(m.y, pad + arm);
  float nearY = step(abs(m.y - pad), thick * 0.5) * step(pad, m.x) * step(m.x, pad + arm);

  vec2 cDist = abs(px - logicalRes * 0.5);
  float tickH = step(cDist.y, 0.55) * step(abs(m.x - pad * 0.6), 5.0);
  float tickV = step(cDist.x, 0.55) * step(abs(m.y - pad * 0.6), 5.0);

  return clamp(max(max(nearX, nearY), max(tickH, tickV)), 0.0, 1.0);
}

void main() {
  vec2 pxStep = 1.0 / max(uRes, vec2(1.0));
  vec2 logicalPx = gl_FragCoord.xy / max(1.0, uDpr);
  vec2 logicalRes = uRes / max(1.0, uDpr);

  // Subtle horizontal cell pitch controlled by Density slider (20..92)
  float densT = clamp((uDensity - 20.0) / 72.0, 0.0, 1.0);
  float cellPx = mix(17.5, 4.4, densT);

  vec4 baseTex = texture(uColTex, vUv);
  vec3 baseCol = baseTex.rgb;
  float baseA = baseTex.a;

  // Discrete straight-alpha 3D Whole-Diode Matrix Display paths (rendered in Pass 1B into uMatTex!)
  // 4=LED Matrix, 8=Pixel OLED, 9=Hex Matrix, 10=VFD Bars, 11=Plus Reticle, 12=Block Shade, 13=Braille 2x4
  if (uScreen == 4 || (uScreen >= 8 && uScreen <= 13)) {
    vec4 matTex = texture(uMatTex, vUv);
    float outA = matTex.a;
    vec3 outRgb = (outA > 0.004) ? clamp(matTex.rgb / outA, 0.0, 1.0) : vec3(0.0);

    // CAD Wire (Wire Matrix) ignites rim LED diodes cleanly along 3D silhouette & bevel creases
    if (uBase == 2 && outA > 0.03) {
      float eEdge = computeEdge(vUv, pxStep * uDpr, 1.45);
      if (eEdge > 0.16) {
        vec3 wireLed = mix(uC1, uC2, 0.45);
        outRgb = mix(outRgb, wireLed, eEdge * 0.90);
        outA = max(outA, clamp(outA * 3.4 * eEdge, 0.0, 1.0));
      }
    }

    if (uPost == 1 && outA > 0.02) {
      float f1 = hash21(floor(logicalPx * 0.9));
      float tooth = (f1 - 0.5) * (0.08 + uGrain * 0.14);
      outRgb += vec3(tooth * 1.05, tooth * 0.96, tooth * 0.82);
    } else if (uPost == 2) {
      vec4 halo = computeHalo(vUv, pxStep * uDpr, 5.5);
      if (outA > 0.05) {
        outRgb = mix(outRgb, halo.rgb, 0.16);
      } else if (halo.a > 0.05) {
        outRgb = halo.rgb;
        outA = halo.a * 0.28;
      }
    } else if (uPost == 3 && outA > 0.02) {
      float scan = 0.80 + 0.20 * sin(logicalPx.y * 2.1);
      outRgb *= scan;
    } else if (uPost == 4 && outA < 0.99) {
      vec4 halo = computeHalo(vUv, pxStep * uDpr, 9.0);
      float pGlow = smoothstep(0.08, 0.90, halo.a) * 0.30 * uEdge;
      vec3 pCol = mix(halo.rgb, uC2, 0.28);
      if (outA < 0.01) {
        outRgb = pCol;
        outA = pGlow;
      } else {
        outRgb = mix(pCol, outRgb, outA);
        outA = max(outA, pGlow);
      }
    }

    if (uPost == 5) {
      float cm = cropMarksMask(logicalPx, logicalRes);
      if (cm > 0.01) {
        vec3 mkCol = (uDark > 0.5) ? uC1 : uC3;
        outRgb = mix(outRgb, mkCol, cm * 0.55);
        outA = max(outA, cm * 0.48);
      }
    }

    if (outA < 0.004) {
      fragColor = vec4(0.0);
    } else {
      fragColor = vec4(clamp(outRgb, 0.0, 1.0), clamp(outA, 0.0, 1.0));
    }
    return;
  }

  // Standard MRT solid composite path (Clean, Halftone, Stipple, Engrave, Hatch, Riso + Object-Locked Bayer/Perf/Tile)
  vec3 finalRgb = baseCol;
  float finalA = baseA;

  if (baseA > 0.02) {
    float lum = clamp((luma(baseCol) - 0.5) * uContrast + 0.5, 0.0, 1.0);
    vec3 nView = texture(uNdTex, vUv).rgb * 2.0 - 1.0;

    if (uScreen == 1) {
      // 30 deg Halftone Dot Screen
      vec2 rp = rot2(logicalPx, 0.5235988);
      vec2 cell = fract(rp / cellPx) - 0.5;
      float d = length(cell);
      if (uBase == 2) {
        float rDot = sqrt(clamp(lum, 0.0, 1.0)) * 0.52;
        float mk = 1.0 - smoothstep(rDot - 0.07, rDot + 0.07, d);
        finalRgb = mix(mix(uC3, vec3(0.02), 0.45), mix(uC1, uC2, 0.4), mk);
      } else {
        float rDot = sqrt(clamp(1.0 - lum, 0.0, 1.0)) * 0.57;
        float mk = 1.0 - smoothstep(rDot - 0.06, rDot + 0.06, d);
        vec3 paperCol = mix(baseCol, uC1, 0.58);
        vec3 inkCol = mix(uC3, baseCol * 0.35, 0.25);
        finalRgb = mix(paperCol, inkCol, mk);
      }
    } else if (uScreen == 3) {
      // High-frequency Stipple (Interleaved Gradient Blue-Noise)
      float stepSz = max(1.0, cellPx * 0.22);
      vec2 sp = floor(logicalPx / stepSz);
      float ign = fract(52.9829189 * fract(dot(sp, vec2(0.06711056, 0.00583715))));
      vec3 hiInk = (uBase == 2) ? mix(uC1, uC2, 0.35) : mix(baseCol, uC1, 0.45);
      vec3 loInk = (uBase == 2) ? vec3(0.03, 0.035, 0.05) : uC3;
      finalRgb = (lum > ign) ? hiInk : loInk;
    } else if (uScreen == 5) {
      // Copper-Plate Engraving (curvature-bent undulating lines)
      float period = max(3.6, cellPx * 0.60);
      float bend = (nView.x * 2.2 - nView.y * 1.4) * (period * 0.42);
      float w = 0.5 + 0.5 * sin((logicalPx.y + bend) * (6.2831853 / period));
      float lineMask = 1.0 - smoothstep(clamp(lum * 0.92, 0.05, 0.94), clamp(lum * 0.92 + 0.14, 0.12, 1.0), w);
      vec3 plateBg = (uBase == 2) ? mix(uC3, vec3(0.02), 0.5) : mix(baseCol, uC1, 0.55);
      vec3 lineInk = (uBase == 2) ? mix(uC1, uC2, 0.45) : uC3;
      finalRgb = mix(plateBg, lineInk, lineMask);
    } else if (uScreen == 6) {
      // Multi-pass Architectural Cross-Hatching
      float period = max(3.8, cellPx * 0.68);
      vec2 p1 = rot2(logicalPx, 0.7853982);
      vec2 p2 = rot2(logicalPx, -0.7853982);
      float h1 = 1.0 - smoothstep(0.16, 0.30, abs(fract(p1.y / period) - 0.5));
      float h2 = 1.0 - smoothstep(0.16, 0.30, abs(fract(p2.y / period) - 0.5));
      float h3 = 1.0 - smoothstep(0.14, 0.26, abs(fract(logicalPx.y / (period * 0.85)) - 0.5));
      float hatch = 0.0;
      if (lum < 0.74) hatch = max(hatch, h1 * 0.82);
      if (lum < 0.48) hatch = max(hatch, h2 * 0.90);
      if (lum < 0.24) hatch = max(hatch, h3 * 0.95);
      vec3 paper = (uBase == 2) ? mix(uC3, vec3(0.02), 0.45) : mix(baseCol, uC1, 0.50);
      vec3 pen = (uBase == 2) ? mix(uC1, uC2, 0.5) : uC3;
      finalRgb = mix(paper, pen, hatch);
    } else if (uScreen == 7) {
      // Risograph 2-Plate Offset Screen (30 deg accent plate + -15 deg dark key plate)
      vec2 rA = rot2(logicalPx + vec2(1.3, -0.9), 0.5235988);
      vec2 rB = rot2(logicalPx + vec2(-1.3, 0.9), -0.2617994);
      float dA = length(fract(rA / cellPx) - 0.5);
      float dB = length(fract(rB / cellPx) - 0.5);
      float radA = sqrt(clamp(1.0 - lum * 0.85, 0.0, 1.0)) * 0.52;
      float radB = sqrt(clamp(0.72 - lum * 0.95, 0.0, 1.0)) * 0.48;
      float pA = 1.0 - smoothstep(radA - 0.06, radA + 0.06, dA);
      float pB = 1.0 - smoothstep(radB - 0.06, radB + 0.06, dB);
      vec3 stock = mix(uC1, baseCol, 0.35);
      vec3 plate1 = mix(vec3(1.0), mix(uC2, vec3(1.0), 0.08), pA);
      vec3 plate2 = mix(vec3(1.0), mix(uC3, vec3(0.1), 0.12), pB);
      finalRgb = stock * plate1 * plate2;
    }

    // Fine intrinsic grain for 'grain' Base operator
    if (uBase == 4) {
      float fg = (hash21(floor(logicalPx * 1.4) + fract(uTime * 0.01) * 10.0) - 0.5);
      finalRgb += fg * (0.04 + uGrain * 0.14);
    }
  }

  // Crisp Sobel normal + depth + silhouette contour edge compositing per Base operator
  // Hue-matched deep tinted ink (e.g. deep plum, teal, forest, espresso instead of muddy black)
  vec3 tintedInk = mix(uC3, uC2 * 0.34, 0.22);
  float edgeThick = (uBase == 1) ? 1.55 : (uBase >= 6) ? 1.38 : (uBase == 2) ? 1.35 : 1.08;
  float edgeVal = computeEdge(vUv, pxStep * uDpr, edgeThick);

  if (uBase == 0) {
    // Editorial tinted ink linework
    finalRgb = mix(finalRgb, tintedInk, edgeVal * (0.30 + 0.65 * uEdge) * step(0.05, baseA));
    if (baseA < 0.05 && edgeVal > 0.25) {
      finalRgb = tintedInk;
      finalA = max(finalA, edgeVal * 0.62 * uEdge);
    }
  } else if (uBase == 1) {
    // Poster 2T bold ink cutout border
    float inkMask = smoothstep(0.28, 0.72, edgeVal) * clamp(0.45 + 0.75 * uEdge, 0.0, 1.0);
    if (inkMask > 0.01) {
      finalRgb = (baseA > 0.2) ? mix(finalRgb, tintedInk, inkMask) : tintedInk;
      finalA = max(finalA, inkMask);
    }
  } else if (uBase == 2) {
    // CAD Wire glowing contour lines
    vec3 wireCol = mix(uC1, uC2, 0.42);
    float glowAmt = clamp(edgeVal * (0.45 + 0.85 * uEdge), 0.0, 1.0);
    if (baseA > 0.1) {
      finalRgb = mix(finalRgb, wireCol, glowAmt);
    } else if (glowAmt > 0.15) {
      finalRgb = wireCol;
      finalA = max(finalA, glowAmt * 0.82);
    }
  } else if (uBase == 3) {
    // Soft Aura feathered outer bloom halo (straight alpha!)
    if (baseA < 0.99) {
      vec4 halo = computeHalo(vUv, pxStep * uDpr, 13.0);
      float haloA = smoothstep(0.02, 0.85, halo.a) * (0.28 + 0.34 * uEdge);
      vec3 haloRgb = mix(halo.rgb, uC2, 0.35);
      if (baseA < 0.05) {
        finalRgb = haloRgb;
        finalA = haloA;
      } else {
        finalRgb = mix(haloRgb, finalRgb, baseA);
        finalA = max(baseA, haloA);
      }
    }
  } else if (uBase == 4) {
    // Silk Grain refined thin edge kiss
    finalRgb = mix(finalRgb, tintedInk, edgeVal * 0.38 * uEdge * step(0.1, baseA));
  } else if (uBase == 5) {
    // Depth Mist delicate rim edge
    finalRgb = mix(finalRgb, mix(uC1, uC2, 0.35), edgeVal * 0.34 * uEdge * step(0.1, baseA));
  } else if (uBase >= 6) {
    // Iridescent / Glossy Glass / Mottled Clay: crisp hue-matched cel ink contour + bevel linework
    float celInk = smoothstep(0.22, 0.66, edgeVal) * clamp(0.40 + 0.68 * uEdge, 0.0, 1.0);
    if (celInk > 0.01) {
      // Slightly softer inner bevel ink vs bold outer silhouette ink
      float innerWeight = (baseA > 0.25) ? 0.78 : 1.0;
      float mInk = celInk * innerWeight;
      finalRgb = (baseA > 0.20) ? mix(finalRgb, tintedInk, mInk) : tintedInk;
      finalA = max(finalA, celInk);
    }
  }

  // Post Operator Pass (6 distinct treatments)
  if (uPost == 1 && finalA > 0.03) {
    // Paper Tooth fiber modulation
    float f1 = hash21(floor(logicalPx * 0.9));
    float f2 = hash21(floor(logicalPx * 0.32) + 7.13);
    float tooth = (f1 * 0.65 + f2 * 0.35 - 0.5) * (0.09 + uGrain * 0.18);
    finalRgb += vec3(tooth * 1.05, tooth * 0.96, tooth * 0.82);
  } else if (uPost == 2) {
    // Ink Bleed / soft alpha-weighted chromatic spread
    vec4 bleedL = texture(uColTex, vUv - vec2(pxStep.x * uDpr * 2.2, 0.0));
    vec4 bleedR = texture(uColTex, vUv + vec2(pxStep.x * uDpr * 2.2, 0.0));
    vec4 halo = computeHalo(vUv, pxStep * uDpr, 5.5);
    if (finalA > 0.1) {
      float fringe = (bleedL.a - bleedR.a) * 0.25;
      finalRgb = vec3(
        mix(finalRgb.r, bleedL.r, clamp(fringe * bleedL.a, 0.0, 0.35)),
        finalRgb.g,
        mix(finalRgb.b, bleedR.b, clamp(-fringe * bleedR.a, 0.0, 0.35))
      );
      finalRgb = mix(finalRgb, halo.rgb, 0.12);
    } else if (halo.a > 0.04) {
      finalRgb = halo.rgb;
      finalA = max(finalA, halo.a * 0.30);
    }
  } else if (uPost == 3 && finalA > 0.03) {
    // Scanline CRT aperture grille
    float scan = 0.82 + 0.18 * sin(logicalPx.y * 2.35);
    float grille = 0.95 + 0.05 * sin(logicalPx.x * 3.14159);
    finalRgb *= scan * grille;
  } else if (uPost == 4) {
    // Phosphor optical bloom
    vec4 halo = computeHalo(vUv, pxStep * uDpr, 11.0);
    vec3 pCol = mix(halo.rgb, mix(uC2, uC1, 0.35), 0.35);
    if (finalA > 0.15) {
      finalRgb += pCol * 0.14 * uEdge;
    } else if (halo.a > 0.03) {
      finalRgb = pCol;
      finalA = max(finalA, smoothstep(0.03, 0.9, halo.a) * 0.36);
    }
  } else if (uPost == 5) {
    // Registration Crop Marks
    float cm = cropMarksMask(logicalPx, logicalRes);
    if (cm > 0.01) {
      vec3 mkCol = (uDark > 0.5) ? uC1 : uC3;
      if (finalA < 0.05) {
        finalRgb = mkCol;
        finalA = cm * 0.50;
      } else {
        finalRgb = mix(finalRgb, mkCol, cm * 0.60);
        finalA = max(finalA, cm * 0.50);
      }
    }
  }

  if (finalA < 0.004) {
    fragColor = vec4(0.0, 0.0, 0.0, 0.0);
  } else {
    fragColor = vec4(clamp(finalRgb, 0.0, 1.0), clamp(finalA, 0.0, 1.0));
  }
}
`;

// ============================================================================
// Lightweight Column-Major Mat4 / Mat3 Helpers
// ============================================================================

function mat4Identity(): Float32Array {
  const m = new Float32Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

function mat4Perspective(fovRad: number, aspect: number, near: number, far: number, panelBias: number): Float32Array {
  const f = 1 / Math.tan(fovRad * 0.5);
  const nf = 1 / (near - far);
  const m = new Float32Array(16);
  m[0] = f / Math.max(0.01, aspect);
  m[5] = f;
  m[8] = panelBias * 0.35; // gentle horizontal framing offset when Inspector panel is open
  m[10] = (far + near) * nf;
  m[11] = -1;
  m[14] = 2 * far * near * nf;
  return m;
}

function mat4Multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4 + 0];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function mat4Translate(tx: number, ty: number, tz: number): Float32Array {
  const m = mat4Identity();
  m[12] = tx;
  m[13] = ty;
  m[14] = tz;
  return m;
}

function mat4RotateX(rad: number): Float32Array {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const m = mat4Identity();
  m[5] = c;
  m[6] = s;
  m[9] = -s;
  m[10] = c;
  return m;
}

function mat4RotateY(rad: number): Float32Array {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const m = mat4Identity();
  m[0] = c;
  m[2] = -s;
  m[8] = s;
  m[10] = c;
  return m;
}

function mat4RotateZ(rad: number): Float32Array {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const m = mat4Identity();
  m[0] = c;
  m[1] = s;
  m[4] = -s;
  m[5] = c;
  return m;
}

function mat4Scale(sx: number, sy: number, sz: number): Float32Array {
  const m = mat4Identity();
  m[0] = sx;
  m[5] = sy;
  m[10] = sz;
  return m;
}

function extractUpperMat3(m: Float32Array): Float32Array {
  // Valid for pure rigid-body rotations & uniform scale
  return new Float32Array([
    m[0], m[1], m[2],
    m[4], m[5], m[6],
    m[8], m[9], m[10]
  ]);
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('Failed to create WebGL shader');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh) || 'Unknown shader compile error';
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${info}`);
  }
  return sh;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error('Failed to create WebGL program');
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'Unknown program link error';
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${info}`);
  }
  return prog;
}

interface GpuDiodeCloud {
  key: string;
  vao: WebGLVertexArrayObject;
  vboPos: WebGLBuffer;
  vboNorm: WebGLBuffer;
  vboPhase: WebGLBuffer;
  count: number;
}

interface GpuMesh {
  vao: WebGLVertexArrayObject;
  vboPos: WebGLBuffer;
  vboNorm: WebGLBuffer;
  vboPhase: WebGLBuffer;
  ibo: WebGLBuffer;
  count: number;
  sourceData: MeshData;
  diodeCloud?: GpuDiodeCloud;
}

function deleteDiodeCloud(gl: WebGL2RenderingContext, cloud?: GpuDiodeCloud): void {
  if (!cloud) return;
  gl.deleteVertexArray(cloud.vao);
  gl.deleteBuffer(cloud.vboPos);
  gl.deleteBuffer(cloud.vboNorm);
  gl.deleteBuffer(cloud.vboPhase);
}

function uploadMesh(gl: WebGL2RenderingContext, data: MeshData): GpuMesh {
  const vao = gl.createVertexArray();
  const vboPos = gl.createBuffer();
  const vboNorm = gl.createBuffer();
  const vboPhase = gl.createBuffer();
  const ibo = gl.createBuffer();
  if (!vao || !vboPos || !vboNorm || !vboPhase || !ibo) {
    throw new Error('Failed to allocate GPU mesh buffers');
  }

  gl.bindVertexArray(vao);

  gl.bindBuffer(gl.ARRAY_BUFFER, vboPos);
  gl.bufferData(gl.ARRAY_BUFFER, data.pos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, vboNorm);
  gl.bufferData(gl.ARRAY_BUFFER, data.norm, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, vboPhase);
  gl.bufferData(gl.ARRAY_BUFFER, data.phase, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.idx, gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  return { vao, vboPos, vboNorm, vboPhase, ibo, count: data.idx.length, sourceData: data };
}

function deleteMesh(gl: WebGL2RenderingContext, mesh: GpuMesh | null): void {
  if (!mesh) return;
  deleteDiodeCloud(gl, mesh.diodeCloud);
  mesh.diodeCloud = undefined;
  gl.deleteVertexArray(mesh.vao);
  gl.deleteBuffer(mesh.vboPos);
  gl.deleteBuffer(mesh.vboNorm);
  gl.deleteBuffer(mesh.vboPhase);
  gl.deleteBuffer(mesh.ibo);
}

// ============================================================================
// DetentWebGLRenderer
// ============================================================================

export class DetentWebGLRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly geomProg: WebGLProgram;
  private readonly diodeProg: WebGLProgram;
  private readonly postProg: WebGLProgram;
  private readonly pickProg: WebGLProgram;
  private readonly quadVao: WebGLVertexArrayObject;
  private readonly billboardQuadVbo: WebGLBuffer;

  // Cached uniform locations — Pass 1A (Solid Geometry MRT)
  private readonly uG: {
    proj: WebGLUniformLocation | null;
    view: WebGLUniformLocation | null;
    model: WebGLUniformLocation | null;
    normalMat: WebGLUniformLocation | null;
    waveAmp: WebGLUniformLocation | null;
    waveTime: WebGLUniformLocation | null;
    twistAmp: WebGLUniformLocation | null;
    scalePulse: WebGLUniformLocation | null;
    base: WebGLUniformLocation | null;
    screen: WebGLUniformLocation | null;
    group: WebGLUniformLocation | null;
    c1: WebGLUniformLocation | null;
    c2: WebGLUniformLocation | null;
    c3: WebGLUniformLocation | null;
    lightDir: WebGLUniformLocation | null;
    density: WebGLUniformLocation | null;
    edge: WebGLUniformLocation | null;
    contrast: WebGLUniformLocation | null;
    grain: WebGLUniformLocation | null;
    depthNear: WebGLUniformLocation | null;
    depthFar: WebGLUniformLocation | null;
    flowTime: WebGLUniformLocation | null;
    glowBoost: WebGLUniformLocation | null;
    dark: WebGLUniformLocation | null;
    highlight: WebGLUniformLocation | null;
  };

  // Cached uniform locations — Pass 1B (3D Whole-Diode Instanced Lattice)
  private readonly uD: {
    proj: WebGLUniformLocation | null;
    view: WebGLUniformLocation | null;
    model: WebGLUniformLocation | null;
    normalMat: WebGLUniformLocation | null;
    waveAmp: WebGLUniformLocation | null;
    waveTime: WebGLUniformLocation | null;
    twistAmp: WebGLUniformLocation | null;
    scalePulse: WebGLUniformLocation | null;
    diodeSize: WebGLUniformLocation | null;
    base: WebGLUniformLocation | null;
    screen: WebGLUniformLocation | null;
    group: WebGLUniformLocation | null;
    c1: WebGLUniformLocation | null;
    c2: WebGLUniformLocation | null;
    c3: WebGLUniformLocation | null;
    lightDir: WebGLUniformLocation | null;
    edge: WebGLUniformLocation | null;
    contrast: WebGLUniformLocation | null;
    grain: WebGLUniformLocation | null;
    depthNear: WebGLUniformLocation | null;
    depthFar: WebGLUniformLocation | null;
    flowTime: WebGLUniformLocation | null;
    glowBoost: WebGLUniformLocation | null;
    dark: WebGLUniformLocation | null;
    highlight: WebGLUniformLocation | null;
  };

  // Cached uniform locations — GPU Pick Pass
  private readonly uPick: {
    proj: WebGLUniformLocation | null;
    view: WebGLUniformLocation | null;
    model: WebGLUniformLocation | null;
    normalMat: WebGLUniformLocation | null;
    waveAmp: WebGLUniformLocation | null;
    waveTime: WebGLUniformLocation | null;
    twistAmp: WebGLUniformLocation | null;
    scalePulse: WebGLUniformLocation | null;
    pickColor: WebGLUniformLocation | null;
  };

  // Cached uniform locations — Pass 2
  private readonly uP: {
    colTex: WebGLUniformLocation | null;
    ndTex: WebGLUniformLocation | null;
    matTex: WebGLUniformLocation | null;
    res: WebGLUniformLocation | null;
    dpr: WebGLUniformLocation | null;
    base: WebGLUniformLocation | null;
    screen: WebGLUniformLocation | null;
    post: WebGLUniformLocation | null;
    c1: WebGLUniformLocation | null;
    c2: WebGLUniformLocation | null;
    c3: WebGLUniformLocation | null;
    density: WebGLUniformLocation | null;
    edge: WebGLUniformLocation | null;
    contrast: WebGLUniformLocation | null;
    grain: WebGLUniformLocation | null;
    dark: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
  };

  // MRT Framebuffer + Whole-Diode Matrix Framebuffer + Quarter-res Pick Framebuffer
  private fbo: WebGLFramebuffer | null = null;
  private colTex: WebGLTexture | null = null;
  private ndTex: WebGLTexture | null = null;
  private matFbo: WebGLFramebuffer | null = null;
  private matTex: WebGLTexture | null = null;
  private depthRb: WebGLRenderbuffer | null = null;
  private pickFbo: WebGLFramebuffer | null = null;
  private pickTex: WebGLTexture | null = null;
  private pickDepthRb: WebGLRenderbuffer | null = null;
  private pickW = 0;
  private pickH = 0;
  private rtWidth = 0;
  private rtHeight = 0;
  private dpr = 1;
  private readonly hasFloatRT: boolean;

  // Meshes
  private readonly knotMesh: GpuMesh;
  private readonly ringOuterMesh: GpuMesh;
  private readonly ringInnerMesh: GpuMesh;
  private readonly sphereMesh: GpuMesh;
  private readonly beadsMesh: GpuMesh;
  private readonly charmMeshes = new Map<CharmShapeId, { rim: GpuMesh; face: GpuMesh }>();
  private groupAMesh: GpuMesh | null = null;
  private groupBMesh: GpuMesh | null = null;
  private partMeshCache = new Map<string, { key: string; mesh: GpuMesh }>();
  private cyclePhase = 0;

  // Camera orbit + inertia + screen-space pan + exponential zoom [1.4, 26.0]
  private camYaw = 0;
  private camPitch = 0;
  private camVelYaw = 0;
  private camVelPitch = 0;
  private camDist = 4.2;
  private camDistTarget = 4.2;
  private camPanX = 0;
  private camPanY = 0;
  private camPanXTarget = 0;
  private camPanYTarget = 0;
  private dragging = false;
  private dragMode: 'none' | 'orbit' | 'pan' = 'none';
  private navMode: 'orbit' | 'pan' = 'orbit';
  private lastPx = 0;
  private lastPy = 0;
  private downPx = 0;
  private downPy = 0;
  private downButton = -1;
  private lastHoverTs = 0;
  private lastHoveredId: string | null = null;
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;
  private lastPinchMidX = 0;
  private lastPinchMidY = 0;
  private onZoomChange?: (zoomPct: number) => void;
  private onPartSelect?: (partId: string | null) => void;
  private onPartHover?: (partId: string | null) => void;

  // Last frame camera/kinematics snapshot for exact GPU pick pass
  private lastFrameSnap: {
    proj: Float32Array;
    view: Float32Array;
    baseRot: Float32Array;
    waveAmp: number;
    waveTime: number;
    twistAmp: number;
    scalePulse: number;
  } | null = null;

  // Scene & animation state
  private scene: RenderSceneInput | null = null;
  private rafId: number | null = null;
  private lastTs = 0;
  private simTime = 0;
  private spinPhase = 0;
  private lastAgentState: AgentState = 'idle';
  private successAge = 99;
  private curPanelBias = 0;
  private curSheetLift = 0;
  private resizeObs: ResizeObserver | null = null;
  private disposed = false;

  // Smoothly damped agent signal dynamics
  private blendSpeed = 1.0;
  private blendWave = 0.0;
  private blendGlow = 0.0;
  private blendBreath = 0.02;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true
    });
    if (!gl) {
      throw new Error('WebGL2 is required for DetentWebGLRenderer');
    }
    this.gl = gl;
    this.hasFloatRT = !!gl.getExtension('EXT_color_buffer_float');

    this.geomProg = linkProgram(gl, GEOM_VERT_SRC, GEOM_FRAG_SRC);
    this.diodeProg = linkProgram(gl, DIODE_VERT_SRC, DIODE_FRAG_SRC);
    this.postProg = linkProgram(gl, POST_VERT_SRC, POST_FRAG_SRC);
    this.pickProg = linkProgram(gl, GEOM_VERT_SRC, PICK_FRAG_SRC);

    const qVao = gl.createVertexArray();
    if (!qVao) throw new Error('Failed to create fullscreen quad VAO');
    this.quadVao = qVao;

    const bbVbo = gl.createBuffer();
    if (!bbVbo) throw new Error('Failed to create diode billboard VBO');
    gl.bindBuffer(gl.ARRAY_BUFFER, bbVbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -0.5, -0.5,
         0.5, -0.5,
         0.5,  0.5,
        -0.5, -0.5,
         0.5,  0.5,
        -0.5,  0.5
      ]),
      gl.STATIC_DRAW
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.billboardQuadVbo = bbVbo;

    this.uG = {
      proj: gl.getUniformLocation(this.geomProg, 'uProj'),
      view: gl.getUniformLocation(this.geomProg, 'uView'),
      model: gl.getUniformLocation(this.geomProg, 'uModel'),
      normalMat: gl.getUniformLocation(this.geomProg, 'uNormalMat'),
      waveAmp: gl.getUniformLocation(this.geomProg, 'uWaveAmp'),
      waveTime: gl.getUniformLocation(this.geomProg, 'uWaveTime'),
      twistAmp: gl.getUniformLocation(this.geomProg, 'uTwistAmp'),
      scalePulse: gl.getUniformLocation(this.geomProg, 'uScalePulse'),
      base: gl.getUniformLocation(this.geomProg, 'uBase'),
      screen: gl.getUniformLocation(this.geomProg, 'uScreen'),
      group: gl.getUniformLocation(this.geomProg, 'uGroup'),
      c1: gl.getUniformLocation(this.geomProg, 'uC1'),
      c2: gl.getUniformLocation(this.geomProg, 'uC2'),
      c3: gl.getUniformLocation(this.geomProg, 'uC3'),
      lightDir: gl.getUniformLocation(this.geomProg, 'uLightDir'),
      density: gl.getUniformLocation(this.geomProg, 'uDensity'),
      edge: gl.getUniformLocation(this.geomProg, 'uEdge'),
      contrast: gl.getUniformLocation(this.geomProg, 'uContrast'),
      grain: gl.getUniformLocation(this.geomProg, 'uGrain'),
      depthNear: gl.getUniformLocation(this.geomProg, 'uDepthNear'),
      depthFar: gl.getUniformLocation(this.geomProg, 'uDepthFar'),
      flowTime: gl.getUniformLocation(this.geomProg, 'uFlowTime'),
      glowBoost: gl.getUniformLocation(this.geomProg, 'uGlowBoost'),
      dark: gl.getUniformLocation(this.geomProg, 'uDark'),
      highlight: gl.getUniformLocation(this.geomProg, 'uHighlight')
    };

    this.uD = {
      proj: gl.getUniformLocation(this.diodeProg, 'uProj'),
      view: gl.getUniformLocation(this.diodeProg, 'uView'),
      model: gl.getUniformLocation(this.diodeProg, 'uModel'),
      normalMat: gl.getUniformLocation(this.diodeProg, 'uNormalMat'),
      waveAmp: gl.getUniformLocation(this.diodeProg, 'uWaveAmp'),
      waveTime: gl.getUniformLocation(this.diodeProg, 'uWaveTime'),
      twistAmp: gl.getUniformLocation(this.diodeProg, 'uTwistAmp'),
      scalePulse: gl.getUniformLocation(this.diodeProg, 'uScalePulse'),
      diodeSize: gl.getUniformLocation(this.diodeProg, 'uDiodeSize'),
      base: gl.getUniformLocation(this.diodeProg, 'uBase'),
      screen: gl.getUniformLocation(this.diodeProg, 'uScreen'),
      group: gl.getUniformLocation(this.diodeProg, 'uGroup'),
      c1: gl.getUniformLocation(this.diodeProg, 'uC1'),
      c2: gl.getUniformLocation(this.diodeProg, 'uC2'),
      c3: gl.getUniformLocation(this.diodeProg, 'uC3'),
      lightDir: gl.getUniformLocation(this.diodeProg, 'uLightDir'),
      edge: gl.getUniformLocation(this.diodeProg, 'uEdge'),
      contrast: gl.getUniformLocation(this.diodeProg, 'uContrast'),
      grain: gl.getUniformLocation(this.diodeProg, 'uGrain'),
      depthNear: gl.getUniformLocation(this.diodeProg, 'uDepthNear'),
      depthFar: gl.getUniformLocation(this.diodeProg, 'uDepthFar'),
      flowTime: gl.getUniformLocation(this.diodeProg, 'uFlowTime'),
      glowBoost: gl.getUniformLocation(this.diodeProg, 'uGlowBoost'),
      dark: gl.getUniformLocation(this.diodeProg, 'uDark'),
      highlight: gl.getUniformLocation(this.diodeProg, 'uHighlight')
    };

    this.uPick = {
      proj: gl.getUniformLocation(this.pickProg, 'uProj'),
      view: gl.getUniformLocation(this.pickProg, 'uView'),
      model: gl.getUniformLocation(this.pickProg, 'uModel'),
      normalMat: gl.getUniformLocation(this.pickProg, 'uNormalMat'),
      waveAmp: gl.getUniformLocation(this.pickProg, 'uWaveAmp'),
      waveTime: gl.getUniformLocation(this.pickProg, 'uWaveTime'),
      twistAmp: gl.getUniformLocation(this.pickProg, 'uTwistAmp'),
      scalePulse: gl.getUniformLocation(this.pickProg, 'uScalePulse'),
      pickColor: gl.getUniformLocation(this.pickProg, 'uPickColor')
    };

    this.uP = {
      colTex: gl.getUniformLocation(this.postProg, 'uColTex'),
      ndTex: gl.getUniformLocation(this.postProg, 'uNdTex'),
      matTex: gl.getUniformLocation(this.postProg, 'uMatTex'),
      res: gl.getUniformLocation(this.postProg, 'uRes'),
      dpr: gl.getUniformLocation(this.postProg, 'uDpr'),
      base: gl.getUniformLocation(this.postProg, 'uBase'),
      screen: gl.getUniformLocation(this.postProg, 'uScreen'),
      post: gl.getUniformLocation(this.postProg, 'uPost'),
      c1: gl.getUniformLocation(this.postProg, 'uC1'),
      c2: gl.getUniformLocation(this.postProg, 'uC2'),
      c3: gl.getUniformLocation(this.postProg, 'uC3'),
      density: gl.getUniformLocation(this.postProg, 'uDensity'),
      edge: gl.getUniformLocation(this.postProg, 'uEdge'),
      contrast: gl.getUniformLocation(this.postProg, 'uContrast'),
      grain: gl.getUniformLocation(this.postProg, 'uGrain'),
      dark: gl.getUniformLocation(this.postProg, 'uDark'),
      time: gl.getUniformLocation(this.postProg, 'uTime')
    };

    // Upload static procedural meshes
    this.knotMesh = uploadMesh(gl, buildTorusKnotMesh());
    this.ringOuterMesh = uploadMesh(gl, buildRingMesh(0.88, 0.044));
    this.ringInnerMesh = uploadMesh(gl, buildRingMesh(0.62, 0.036));
    this.sphereMesh = uploadMesh(gl, buildSphereMesh(0.36));
    this.beadsMesh = uploadMesh(gl, buildBeadsMesh(6, 0.80, 0.068));

    // Upload all 5 Beveled Charm dual-group meshes (Hex, Clover, Pentagon, Pick, Coin)
    for (const cid of CHARM_ORDER) {
      const built = buildCharmMeshes(cid);
      this.charmMeshes.set(cid, {
        rim: uploadMesh(gl, built.rim),
        face: uploadMesh(gl, built.face)
      });
    }

    // Attach pointer, multi-touch & wheel camera controls
    this.canvas.style.touchAction = 'none';
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('dblclick', this.onDblClick);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);

    this.ensureRenderTargets();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(() => {
        if (!this.disposed) {
          this.ensureRenderTargets();
          this.renderFrame(0);
        }
      });
      this.resizeObs.observe(this.canvas);
    }
  }

  private emitZoom(): void {
    if (this.onZoomChange) {
      this.onZoomChange(Math.round((4.2 / this.camDistTarget) * 100));
    }
  }

  private getPortraitDistScale(): number {
    const aspect = this.rtWidth / Math.max(1, this.rtHeight);
    return aspect < 0.92 ? 0.92 / Math.max(0.42, aspect) : 1.0;
  }

  private panByPixels(dx: number, dy: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const h = Math.max(1, rect.height || this.canvas.clientHeight || 600);
    const visH = 2 * this.camDistTarget * this.getPortraitDistScale() * Math.tan(((34 * Math.PI) / 180) * 0.5);
    const scale = visH / h;
    this.camPanXTarget = Math.max(-12, Math.min(12, this.camPanXTarget + dx * scale));
    this.camPanYTarget = Math.max(-12, Math.min(12, this.camPanYTarget - dy * scale));
  }

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly onPointerLeave = (): void => {
    if (this.lastHoveredId !== null) {
      this.lastHoveredId = null;
      this.onPartHover?.(null);
    }
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger touch: simultaneous pinch-zoom + pan
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.lastPinchMidX = (pts[0].x + pts[1].x) * 0.5;
      this.lastPinchMidY = (pts[0].y + pts[1].y) * 0.5;
      this.dragging = true;
      this.dragMode = 'pan';
      this.downButton = -1;
      this.camVelYaw = 0;
      this.camVelPitch = 0;
      return;
    }

    const isPanClick =
      e.button === 1 ||
      e.button === 2 ||
      (e.button === 0 && (e.shiftKey || this.navMode === 'pan'));

    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1 && e.button !== 2) return;

    this.dragging = true;
    this.dragMode = isPanClick ? 'pan' : 'orbit';
    this.lastPx = e.clientX;
    this.lastPy = e.clientY;
    this.downPx = e.clientX;
    this.downPy = e.clientY;
    this.downButton = e.button;
    this.camVelYaw = 0;
    this.camVelPitch = 0;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if capture is unsupported
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Two-finger pinch-to-zoom + pan
    if (this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      if (this.lastPinchDist > 4 && dist > 4) {
        const ratio = this.lastPinchDist / dist;
        this.camDistTarget = Math.max(1.4, Math.min(26.0, this.camDistTarget * ratio));
        this.emitZoom();
      }
      this.panByPixels(midX - this.lastPinchMidX, midY - this.lastPinchMidY);
      this.lastPinchDist = dist;
      this.lastPinchMidX = midX;
      this.lastPinchMidY = midY;
      return;
    }

    if (!this.dragging) {
      // Throttled GPU hover picking when direct canvas pick mode is active
      if (
        this.scene?.enablePicking &&
        this.scene.parts?.length &&
        e.target === this.canvas &&
        e.pointerType !== 'touch'
      ) {
        const now = performance.now();
        if (now - this.lastHoverTs > 42) {
          this.lastHoverTs = now;
          const hit = this.pickPartAt(e.clientX, e.clientY);
          if (hit !== this.lastHoveredId) {
            this.lastHoveredId = hit;
            this.onPartHover?.(hit);
          }
        }
      }
      return;
    }

    const dx = e.clientX - this.lastPx;
    const dy = e.clientY - this.lastPy;
    this.lastPx = e.clientX;
    this.lastPy = e.clientY;

    if (this.dragMode === 'pan' || e.shiftKey) {
      this.panByPixels(dx, dy);
      return;
    }

    const sens = 0.0072;
    this.camYaw += dx * sens;
    this.camPitch = Math.max(-1.35, Math.min(1.35, this.camPitch + dy * sens));
    this.camVelYaw = dx * sens;
    this.camVelPitch = dy * sens;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    const wasCleanLeftClick =
      this.dragging &&
      this.downButton === 0 &&
      this.activePointers.size <= 1 &&
      Math.hypot(e.clientX - this.downPx, e.clientY - this.downPy) < 5;

    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.lastPinchDist = 0;
    }
    if (this.activePointers.size === 0) {
      this.dragging = false;
      this.dragMode = 'none';
      this.downButton = -1;
    }

    if (wasCleanLeftClick && this.scene?.enablePicking && this.scene.parts?.length) {
      const hit = this.pickPartAt(e.clientX, e.clientY);
      this.onPartSelect?.(hit);
    }
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    // Trackpad pinch (ctrlKey) or regular vertical scroll zooms smoothly; Shift+scroll or horizontal trackpad swipe pans
    if (e.ctrlKey) {
      const factor = Math.exp(e.deltaY * 0.0085);
      this.camDistTarget = Math.max(1.4, Math.min(26.0, this.camDistTarget * factor));
      this.emitZoom();
    } else if (e.shiftKey || (Math.abs(e.deltaX) > 2 && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.45)) {
      this.panByPixels(-e.deltaX, -e.deltaY);
    } else {
      const factor = Math.exp(e.deltaY * 0.0014);
      this.camDistTarget = Math.max(1.4, Math.min(26.0, this.camDistTarget * factor));
      this.emitZoom();
    }
  };

  private readonly onDblClick = (): void => {
    this.resetCamera();
  };

  private ensureRenderTargets(): void {
    const gl = this.gl;
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width || this.canvas.clientWidth || 640));
    const cssH = Math.max(1, Math.round(rect.height || this.canvas.clientHeight || 480));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(cssW * this.dpr));
    const h = Math.max(1, Math.round(cssH * this.dpr));

    if (w === this.rtWidth && h === this.rtHeight && this.fbo) return;

    this.rtWidth = w;
    this.rtHeight = h;
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;

    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.colTex) gl.deleteTexture(this.colTex);
    if (this.ndTex) gl.deleteTexture(this.ndTex);
    if (this.matFbo) gl.deleteFramebuffer(this.matFbo);
    if (this.matTex) gl.deleteTexture(this.matTex);
    if (this.depthRb) gl.deleteRenderbuffer(this.depthRb);

    const colTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, colTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const ndTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, ndTex);
    if (this.hasFloatRT) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const matTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, matTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const depthRb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, ndTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);

    // Fallback to RGBA8 ND buffer if driver rejects RGBA16F completeness
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && this.hasFloatRT) {
      gl.bindTexture(gl.TEXTURE_2D, ndTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, ndTex, 0);
    }

    // Separate FBO for Pass 1B whole-diode billboards sharing exact Pass 1A depthRb
    const matFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, matFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, matTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.fbo = fbo;
    this.colTex = colTex;
    this.ndTex = ndTex;
    this.matFbo = matFbo;
    this.matTex = matTex;
    this.depthRb = depthRb;
  }

  private ensureMeshDiodeCloud(mesh: GpuMesh, cfg: DiodeLatticeConfig): GpuDiodeCloud | null {
    if (mesh.diodeCloud && mesh.diodeCloud.key === cfg.key) {
      return mesh.diodeCloud;
    }
    const gl = this.gl;
    deleteDiodeCloud(gl, mesh.diodeCloud);
    mesh.diodeCloud = undefined;

    const sampled = sampleMeshToDiodes(mesh.sourceData, cfg);
    if (sampled.count === 0) return null;

    const vao = gl.createVertexArray();
    const vboPos = gl.createBuffer();
    const vboNorm = gl.createBuffer();
    const vboPhase = gl.createBuffer();
    if (!vao || !vboPos || !vboNorm || !vboPhase) return null;

    gl.bindVertexArray(vao);

    // Per-vertex quad corners (location = 0, divisor = 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.billboardQuadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);

    // Per-instance 3D diode anchor position (location = 1, divisor = 1)
    gl.bindBuffer(gl.ARRAY_BUFFER, vboPos);
    gl.bufferData(gl.ARRAY_BUFFER, sampled.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    // Per-instance smooth surface normal (location = 2, divisor = 1)
    gl.bindBuffer(gl.ARRAY_BUFFER, vboNorm);
    gl.bufferData(gl.ARRAY_BUFFER, sampled.norm, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);

    // Per-instance phase (location = 3, divisor = 1)
    gl.bindBuffer(gl.ARRAY_BUFFER, vboPhase);
    gl.bufferData(gl.ARRAY_BUFFER, sampled.phase, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(3, 1);

    gl.bindVertexArray(null);

    const cloud: GpuDiodeCloud = {
      key: cfg.key,
      vao,
      vboPos,
      vboNorm,
      vboPhase,
      count: sampled.count
    };
    mesh.diodeCloud = cloud;
    return cloud;
  }

  public setGridPolygons(
    polysA: [number, number][][],
    polysB: [number, number][][],
    opts: { gap: number; depth: number; bevel: number }
  ): void {
    if (this.disposed) return;
    const gl = this.gl;
    deleteMesh(gl, this.groupAMesh);
    deleteMesh(gl, this.groupBMesh);

    const meshA = extrudePolygons(polysA, opts);
    const meshB = extrudePolygons(polysB, opts);
    this.groupAMesh = meshA.idx.length > 0 ? uploadMesh(gl, meshA) : null;
    this.groupBMesh = meshB.idx.length > 0 ? uploadMesh(gl, meshB) : null;

    if (this.scene) {
      this.renderFrame(0);
    }
  }

  public setScene(input: RenderSceneInput): void {
    if (input.motion.agentState === 'success' && this.lastAgentState !== 'success') {
      this.successAge = 0;
    }
    this.lastAgentState = input.motion.agentState;
    this.scene = input;
    if (!this.disposed && input.paused) {
      this.renderFrame(0);
    }
  }

  public setNavMode(mode: 'orbit' | 'pan'): void {
    this.navMode = mode;
  }

  public setOnZoomChange(cb?: (zoomPct: number) => void): void {
    this.onZoomChange = cb;
    this.emitZoom();
  }

  public setOnPartPick(
    onSelect?: (partId: string | null) => void,
    onHover?: (partId: string | null) => void
  ): void {
    this.onPartSelect = onSelect;
    this.onPartHover = onHover;
  }

  public zoomBy(multiplier: number): void {
    this.camDistTarget = Math.max(1.4, Math.min(26.0, this.camDistTarget * multiplier));
    this.emitZoom();
  }

  public resetCamera(): void {
    this.camYaw = 0;
    this.camPitch = 0;
    this.camVelYaw = 0;
    this.camVelPitch = 0;
    this.camDistTarget = 4.2;
    this.camPanXTarget = 0;
    this.camPanYTarget = 0;
    this.emitZoom();
  }

  private ensurePickTarget(): void {
    const gl = this.gl;
    const w = Math.max(64, Math.round(this.rtWidth * 0.5));
    const h = Math.max(64, Math.round(this.rtHeight * 0.5));
    if (this.pickFbo && this.pickW === w && this.pickH === h) return;

    if (this.pickFbo) gl.deleteFramebuffer(this.pickFbo);
    if (this.pickTex) gl.deleteTexture(this.pickTex);
    if (this.pickDepthRb) gl.deleteRenderbuffer(this.pickDepthRb);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.pickFbo = fbo;
    this.pickTex = tex;
    this.pickDepthRb = depth;
    this.pickW = w;
    this.pickH = h;
  }

  private syncPartMeshes(parts: ScenePart[]): void {
    const gl = this.gl;
    const alive = new Set<string>();
    for (const part of parts) {
      alive.add(part.id);
      const key = createPartMeshKey(part);
      const existing = this.partMeshCache.get(part.id);
      if (existing && existing.key === key) continue;
      if (existing) deleteMesh(gl, existing.mesh);

      let meshData: MeshData;
      if (part.kind === 'ring') {
        meshData = buildRingMesh(part.radius, part.thickness, part.arcSweep);
      } else if (part.kind === 'sphere') {
        meshData = buildSphereMesh(part.radius);
      } else if (part.kind === 'beads') {
        meshData = buildBeadsMesh(part.count, part.radius, part.thickness);
      } else {
        meshData = buildTorusKnotMesh(part.count, part.qLoops, part.radius / 3.0, part.thickness);
      }
      this.partMeshCache.set(part.id, { key, mesh: uploadMesh(gl, meshData) });
    }

    for (const [id, entry] of this.partMeshCache.entries()) {
      if (!alive.has(id)) {
        deleteMesh(gl, entry.mesh);
        this.partMeshCache.delete(id);
      }
    }
  }

  private computePartModel(part: ScenePart, baseRot: Float32Array): Float32Array {
    const rad = Math.PI / 180;
    let local = mat4Multiply(
      mat4RotateZ(part.tiltZ * rad),
      mat4Multiply(mat4RotateY(part.tiltY * rad), mat4RotateX(part.tiltX * rad))
    );

    if (Math.abs(part.spinSpeed) > 0.0001) {
      const a = this.simTime * part.spinSpeed;
      const spinM =
        part.spinAxis === 'x'
          ? mat4RotateX(a)
          : part.spinAxis === 'y'
            ? mat4RotateY(a)
            : mat4RotateZ(a);
      local = mat4Multiply(local, spinM);
    }

    if (Math.abs(part.scale - 1.0) > 0.0001) {
      local = mat4Multiply(local, mat4Scale(part.scale, part.scale, part.scale));
    }

    return mat4Multiply(baseRot, local);
  }

  public pickPartAt(clientX: number, clientY: number): string | null {
    if (this.disposed || !this.scene?.parts?.length || !this.lastFrameSnap) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = (clientX - rect.left) / rect.width;
    const ny = 1 - (clientY - rect.top) / rect.height;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;

    this.ensurePickTarget();
    if (!this.pickFbo) return null;

    const gl = this.gl;
    const parts = this.scene.parts;
    this.syncPartMeshes(parts);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFbo);
    gl.viewport(0, 0, this.pickW, this.pickH);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const snap = this.lastFrameSnap;
    gl.useProgram(this.pickProg);
    gl.uniformMatrix4fv(this.uPick.proj, false, snap.proj);
    gl.uniformMatrix4fv(this.uPick.view, false, snap.view);
    gl.uniform1f(this.uPick.waveAmp, snap.waveAmp);
    gl.uniform1f(this.uPick.waveTime, snap.waveTime);
    gl.uniform1f(this.uPick.twistAmp, snap.twistAmp);
    gl.uniform1f(this.uPick.scalePulse, snap.scalePulse);

    const visibleParts: ScenePart[] = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part.visible) continue;
      const entry = this.partMeshCache.get(part.id);
      if (!entry || entry.mesh.count === 0) continue;

      const idxCode = visibleParts.length + 1;
      visibleParts.push(part);
      const model = this.computePartModel(part, snap.baseRot);
      const mv = mat4Multiply(snap.view, model);
      gl.uniformMatrix4fv(this.uPick.model, false, model);
      gl.uniformMatrix3fv(this.uPick.normalMat, false, extractUpperMat3(mv));
      gl.uniform4f(this.uPick.pickColor, idxCode / 255, 0, 0, 1);
      gl.bindVertexArray(entry.mesh.vao);
      gl.drawElements(gl.TRIANGLES, entry.mesh.count, gl.UNSIGNED_INT, 0);
    }

    gl.bindVertexArray(null);

    const px = Math.max(0, Math.min(this.pickW - 1, Math.floor(nx * this.pickW)));
    const py = Math.max(0, Math.min(this.pickH - 1, Math.floor(ny * this.pickH)));
    // Sample a tiny 3x3 patch around cursor so thin wireframe rings feel effortless to click!
    const x0 = Math.max(0, px - 1);
    const y0 = Math.max(0, py - 1);
    const rw = Math.min(this.pickW - x0, 3);
    const rh = Math.min(this.pickH - y0, 3);
    const buf = new Uint8Array(rw * rh * 4);
    gl.readPixels(x0, y0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Prefer exact center pixel first, then nearest neighbor in 3x3 ring forgiveness kernel
    const centerIdx = ((py - y0) * rw + (px - x0)) * 4;
    const centerCode = buf[centerIdx];
    if (centerCode > 0 && centerCode <= visibleParts.length) {
      return visibleParts[centerCode - 1].id;
    }
    for (let i = 0; i < buf.length; i += 4) {
      const code = buf[i];
      if (code > 0 && code <= visibleParts.length) {
        return visibleParts[code - 1].id;
      }
    }
    return null;
  }

  public start(): void {
    if (this.rafId !== null || this.disposed) return;
    this.lastTs = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, Math.max(0.0, (now - this.lastTs) * 0.001));
      this.lastTs = now;
      this.renderFrame(dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public capturePng(): string {
    this.ensureRenderTargets();
    this.renderFrame(0);
    return this.canvas.toDataURL('image/png');
  }

  public recordWebm(durationMs = 2400): Promise<Blob> {
    return new Promise<Blob>((resolve, reject) => {
      if (typeof MediaRecorder === 'undefined' || typeof this.canvas.captureStream !== 'function') {
        reject(new Error('WebM recording is not supported in this browser.'));
        return;
      }

      const stream = this.canvas.captureStream(30);
      const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
      const chosen = mimeTypes.find((mt) => MediaRecorder.isTypeSupported(mt)) || '';

      let recorder: MediaRecorder;
      try {
        recorder = chosen ? new MediaRecorder(stream, { mimeType: chosen }) : new MediaRecorder(stream);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to start MediaRecorder'));
        return;
      }

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = () => {
        reject(new Error('MediaRecorder encountered an error during recording'));
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        resolve(new Blob(chunks, { type: chosen || 'video/webm' }));
      };

      recorder.start();
      window.setTimeout(() => {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, Math.max(400, durationMs));
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObs?.disconnect();
    this.resizeObs = null;

    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('dblclick', this.onDblClick);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);

    const gl = this.gl;
    deleteMesh(gl, this.knotMesh);
    deleteMesh(gl, this.ringOuterMesh);
    deleteMesh(gl, this.ringInnerMesh);
    deleteMesh(gl, this.sphereMesh);
    deleteMesh(gl, this.beadsMesh);
    for (const cm of this.charmMeshes.values()) {
      deleteMesh(gl, cm.rim);
      deleteMesh(gl, cm.face);
    }
    this.charmMeshes.clear();
    deleteMesh(gl, this.groupAMesh);
    deleteMesh(gl, this.groupBMesh);
    for (const entry of this.partMeshCache.values()) {
      deleteMesh(gl, entry.mesh);
    }
    this.partMeshCache.clear();
    gl.deleteVertexArray(this.quadVao);
    gl.deleteBuffer(this.billboardQuadVbo);
    gl.deleteProgram(this.geomProg);
    gl.deleteProgram(this.diodeProg);
    gl.deleteProgram(this.postProg);
    gl.deleteProgram(this.pickProg);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.colTex) gl.deleteTexture(this.colTex);
    if (this.ndTex) gl.deleteTexture(this.ndTex);
    if (this.matFbo) gl.deleteFramebuffer(this.matFbo);
    if (this.matTex) gl.deleteTexture(this.matTex);
    if (this.depthRb) gl.deleteRenderbuffer(this.depthRb);
    if (this.pickFbo) gl.deleteFramebuffer(this.pickFbo);
    if (this.pickTex) gl.deleteTexture(this.pickTex);
    if (this.pickDepthRb) gl.deleteRenderbuffer(this.pickDepthRb);
  }

  private renderFrame(dt: number): void {
    if (!this.scene || !this.fbo || !this.colTex || !this.ndTex) return;
    this.ensureRenderTargets();

    const gl = this.gl;
    const { formId, finish, palette, motion, dark, paused, panelBias, sheetLift } = this.scene;

    // Camera inertia, screen-space pan & exponential zoom damping
    if (!this.dragging) {
      this.camYaw += this.camVelYaw;
      this.camPitch = Math.max(-1.35, Math.min(1.35, this.camPitch + this.camVelPitch));
      const damp = Math.pow(0.06, Math.max(dt, 0.016));
      this.camVelYaw *= damp;
      this.camVelPitch *= damp;
    }
    const zoomAlpha = 1 - Math.exp(-Math.max(dt, 0.016) * 10);
    const panAlpha = 1 - Math.exp(-Math.max(dt, 0.016) * 16);
    this.camDist += (this.camDistTarget - this.camDist) * zoomAlpha;
    this.camPanX += (this.camPanXTarget - this.camPanX) * panAlpha;
    this.camPanY += (this.camPanYTarget - this.camPanY) * panAlpha;
    this.curPanelBias += (panelBias - this.curPanelBias) * Math.min(1, Math.max(dt, 0.016) * 12);
    this.curSheetLift += ((sheetLift ?? 0) - this.curSheetLift) * Math.min(1, Math.max(dt, 0.016) * 11);

    // 6-State Agent Signal target dynamics
    let tgtSpeed = 1.0;
    let tgtWave = 0.0;
    let tgtGlow = 0.0;
    let tgtBreath = 0.022;
    let scanYaw = 0;
    let extraLift = 0;
    let successPulse = 0;

    if (!paused) {
      this.successAge += dt;
    }

    switch (motion.agentState) {
      case 'idle':
        tgtSpeed = 1.0;
        tgtWave = 0.0;
        tgtGlow = 0.0;
        tgtBreath = 0.016;
        break;
      case 'listening':
        tgtSpeed = 0.72;
        tgtWave = 0.012;
        tgtGlow = 0.45;
        tgtBreath = 0.052;
        extraLift = 0.045 * Math.sin(this.simTime * 2.8);
        break;
      case 'thinking':
        tgtSpeed = 2.35;
        tgtWave = 0.055;
        tgtGlow = 0.78;
        tgtBreath = 0.028;
        break;
      case 'searching':
        tgtSpeed = 0.35;
        tgtWave = 0.018;
        tgtGlow = 0.52;
        tgtBreath = 0.020;
        scanYaw = 0.58 * Math.sin(this.simTime * 2.2) + 0.14 * Math.sin(this.simTime * 6.6);
        break;
      case 'streaming':
        tgtSpeed = 1.45;
        tgtWave = 0.088;
        tgtGlow = 0.92;
        tgtBreath = 0.032;
        break;
      case 'success': {
        tgtSpeed = 0.42;
        tgtWave = 0.016;
        const burst = Math.exp(-this.successAge * 2.4);
        tgtGlow = 0.35 + burst * 0.95;
        tgtBreath = 0.015;
        successPulse = burst * Math.sin(Math.min(Math.PI, this.successAge * 7.5)) * 0.12;
        break;
      }
    }

    const sRate = 1 - Math.exp(-Math.max(dt, 0.016) * 6.5);
    this.blendSpeed += (tgtSpeed - this.blendSpeed) * sRate;
    this.blendWave += (tgtWave - this.blendWave) * sRate;
    this.blendGlow += (tgtGlow - this.blendGlow) * sRate;
    this.blendBreath += (tgtBreath - this.blendBreath) * sRate;

    if (!paused) {
      this.simTime += dt;
      this.spinPhase += dt * (0.28 + motion.speed * 1.45) * this.blendSpeed;
      this.cyclePhase += dt * (0.42 + motion.speed * 0.82) * this.blendSpeed;
    }

    // Motion behavior kinematics
    let modelYaw = 0;
    let modelPitch = (motion.tilt * Math.PI) / 180;
    let modelRoll = 0;
    let waveAmp = this.blendWave;
    let twistAmp = 0;
    let scalePulse = 1 + this.blendBreath * Math.sin(this.simTime * 2.4) + successPulse;
    let activeCharmIdx = 0;

    if (motion.behavior === 'cycle') {
      // Rhythmic collectible beat: poise/sway -> snappy 180-deg edge-on flip -> elastic pop into next charm!
      const beatRaw = this.cyclePhase;
      const beatIdx = Math.floor(beatRaw);
      const frac = beatRaw - beatIdx;
      const swapPoint = 0.86;
      activeCharmIdx = (frac >= swapPoint ? beatIdx + 1 : beatIdx) % CHARM_ORDER.length;

      if (frac < 0.72) {
        // Gentle floating showcase poise with lively subtle tilt wobble
        const tNorm = frac / 0.72;
        modelYaw = Math.sin(tNorm * Math.PI * 2) * 0.24 - 0.16;
        modelRoll = Math.sin(tNorm * Math.PI) * 0.08;
        // Landing elastic settle pop at start of each beat
        const land = Math.exp(-frac * 11.0);
        scalePulse += Math.sin(frac * 28.0) * land * 0.095;
      } else {
        // Snappy flip around Y across edge-on midpoint (0.86)
        const u = (frac - 0.72) / 0.28;
        const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        const flipAng = ease * Math.PI;
        // Flip past 90 deg swaps to next shape while facing forward cleanly
        modelYaw = (frac >= swapPoint ? flipAng - Math.PI : flipAng) - 0.16;
        // Subtle squash right at edge-on turn for tactile cartoon energy
        scalePulse *= 1.0 - Math.sin(u * Math.PI) * 0.11;
      }
    } else if (motion.behavior === 'spin') {
      modelYaw = this.spinPhase;
    } else if (motion.behavior === 'breathe') {
      modelYaw = Math.sin(this.spinPhase * 0.72) * 0.48;
      scalePulse += 0.045 * Math.sin(this.simTime * 2.1);
    } else if (motion.behavior === 'cascade') {
      modelYaw = Math.sin(this.spinPhase * 0.5) * 0.38;
      waveAmp = Math.max(waveAmp, 0.095);
    } else if (motion.behavior === 'stepped') {
      const steps = 12;
      const raw = (this.spinPhase * steps) / (Math.PI * 2);
      const idx = Math.floor(raw);
      const frac = raw - idx;
      const eased = Math.pow(Math.min(1, frac * 2.4), 0.32);
      modelYaw = ((idx + eased) * (Math.PI * 2)) / steps;
    } else if (motion.behavior === 'twist') {
      modelYaw = this.spinPhase * 0.45;
      twistAmp = Math.sin(this.simTime * (1.2 + motion.speed * 1.8)) * 0.62;
    }

    modelYaw += scanYaw;
    if (motion.agentState === 'success') {
      // Gently poise back toward clean front-facing lock-in during success burst
      const settle = Math.min(1, this.successAge * 1.6);
      modelYaw *= 1 - settle * 0.55;
    }

    const aspect = this.rtWidth / Math.max(1, this.rtHeight);
    const sheetZoomOut = 1 + this.curSheetLift * 0.34;
    const effectiveDist = this.camDist * this.getPortraitDistScale() * sheetZoomOut;
    const sheetYOffset = this.curSheetLift * effectiveDist * 0.145;
    const proj = mat4Perspective((34 * Math.PI) / 180, aspect, 0.2, 60.0, this.curPanelBias);
    const view = mat4Multiply(
      mat4Translate(this.camPanX, this.camPanY + extraLift + sheetYOffset, -effectiveDist),
      mat4Multiply(mat4RotateX(this.camPitch), mat4RotateY(this.camYaw))
    );

    const baseRot = mat4Multiply(
      mat4RotateZ(modelRoll),
      mat4Multiply(mat4RotateY(modelYaw), mat4RotateX(modelPitch))
    );

    const c1 = hexToRgb01(palette.c1);
    const c2 = hexToRgb01(palette.c2);
    const c3 = hexToRgb01(palette.c3);
    const lAng = (finish.params.lightAngle * Math.PI) / 180;
    const lx = Math.cos(lAng) * 0.68;
    const ly = Math.sin(lAng) * 0.55 + 0.32;
    const lz = 0.72;
    const lLen = Math.hypot(lx, ly, lz);

    const depthNear = Math.max(0.5, effectiveDist - 2.6);
    const depthFar = effectiveDist + 2.6;

    // ------------------------------------------------------------------------
    // PASS 1: MRT Opaque Geometry Pass (BLEND strictly disabled!)
    // ------------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.rtWidth, this.rtHeight);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);

    gl.clearBufferfv(gl.COLOR, 0, new Float32Array([0, 0, 0, 0]));
    gl.clearBufferfv(gl.COLOR, 1, new Float32Array([0.5, 0.5, 1.0, 1.0]));
    gl.clearBufferfv(gl.DEPTH, 0, new Float32Array([1.0]));

    const waveTime = this.simTime * (3.2 + motion.speed * 2.5);
    this.lastFrameSnap = {
      proj,
      view,
      baseRot,
      waveAmp,
      waveTime,
      twistAmp,
      scalePulse
    };

    gl.useProgram(this.geomProg);
    gl.uniformMatrix4fv(this.uG.proj, false, proj);
    gl.uniformMatrix4fv(this.uG.view, false, view);
    gl.uniform1f(this.uG.waveAmp, waveAmp);
    gl.uniform1f(this.uG.waveTime, waveTime);
    gl.uniform1f(this.uG.twistAmp, twistAmp);
    gl.uniform1f(this.uG.scalePulse, scalePulse);
    gl.uniform1i(this.uG.base, BASE_IDX[finish.base]);
    gl.uniform1i(this.uG.screen, SCREEN_IDX[finish.screen]);
    gl.uniform3f(this.uG.c1, c1[0], c1[1], c1[2]);
    gl.uniform3f(this.uG.c2, c2[0], c2[1], c2[2]);
    gl.uniform3f(this.uG.c3, c3[0], c3[1], c3[2]);
    gl.uniform3f(this.uG.lightDir, lx / lLen, ly / lLen, lz / lLen);
    gl.uniform1f(this.uG.density, finish.params.density);
    gl.uniform1f(this.uG.edge, finish.params.edgeStrength);
    gl.uniform1f(this.uG.contrast, finish.params.contrast);
    gl.uniform1f(this.uG.grain, finish.params.grainAmount);
    gl.uniform1f(this.uG.depthNear, depthNear);
    gl.uniform1f(this.uG.depthFar, depthFar);
    gl.uniform1f(this.uG.flowTime, this.simTime * this.blendSpeed);
    gl.uniform1f(this.uG.glowBoost, this.blendGlow);
    gl.uniform1f(this.uG.dark, dark ? 1.0 : 0.0);

    const drawnList: Array<{
      mesh: GpuMesh;
      model: Float32Array;
      normalMat: Float32Array;
      groupIdx: 0 | 1;
      highlightAmt: number;
    }> = [];

    const drawMesh = (
      mesh: GpuMesh | null,
      model: Float32Array,
      groupIdx: 0 | 1,
      highlightAmt = 0
    ) => {
      if (!mesh || mesh.count === 0) return;
      const mv = mat4Multiply(view, model);
      const normalMat = extractUpperMat3(mv);
      drawnList.push({ mesh, model, normalMat, groupIdx, highlightAmt });
      gl.uniformMatrix4fv(this.uG.model, false, model);
      gl.uniformMatrix3fv(this.uG.normalMat, false, normalMat);
      gl.uniform1i(this.uG.group, groupIdx);
      gl.uniform1f(this.uG.highlight, highlightAmt);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    };

    if (this.scene.parts && this.scene.parts.length > 0) {
      this.syncPartMeshes(this.scene.parts);
      for (const part of this.scene.parts) {
        if (!part.visible) continue;
        const entry = this.partMeshCache.get(part.id);
        if (!entry) continue;
        const model = this.computePartModel(part, baseRot);
        const isSel = this.scene.selectedPartId === part.id;
        const isHov = this.scene.hoveredPartId === part.id;
        const hl = this.scene.enablePicking ? (isSel ? 0.95 : isHov ? 0.52 : 0) : 0;
        drawMesh(entry.mesh, model, part.group === 'A' ? 0 : 1, hl);
      }
    } else if (formId === 'charms') {
      const mode = this.scene.charmMode || 'cycle';
      const chosenCharm: CharmShapeId =
        mode === 'cycle'
          ? CHARM_ORDER[
              motion.behavior === 'cycle'
                ? activeCharmIdx
                : Math.floor(this.cyclePhase) % CHARM_ORDER.length
            ]
          : mode;
      const cm = this.charmMeshes.get(chosenCharm);
      if (cm) {
        drawMesh(cm.rim, baseRot, 0);
        drawMesh(cm.face, baseRot, 1);
      }
    } else if (formId === 'torusknot') {
      drawMesh(this.knotMesh, baseRot, 0);
      const haloRing = mat4Multiply(
        baseRot,
        mat4Multiply(mat4RotateX(Math.PI * 0.42), mat4RotateZ(-this.simTime * 0.45))
      );
      drawMesh(this.ringOuterMesh, mat4Multiply(haloRing, mat4Scale(1.06, 1.06, 1.06)), 1);
    } else if (formId === 'gyro') {
      const outerM = mat4Multiply(baseRot, mat4RotateX(this.simTime * 0.55));
      const innerM = mat4Multiply(
        baseRot,
        mat4Multiply(mat4RotateY(Math.PI * 0.5 + this.simTime * 0.9), mat4RotateX(0.65))
      );
      const beadsM = mat4Multiply(baseRot, mat4RotateZ(-this.simTime * 0.72));
      drawMesh(this.ringOuterMesh, outerM, 0);
      drawMesh(this.ringInnerMesh, innerM, 1);
      drawMesh(this.sphereMesh, baseRot, 1);
      drawMesh(this.beadsMesh, beadsM, 0);
    } else if (formId === 'orb') {
      const orbitM = mat4Multiply(
        baseRot,
        mat4Multiply(mat4RotateX(1.08), mat4RotateZ(this.simTime * 0.92))
      );
      const ringM = mat4Multiply(
        baseRot,
        mat4Multiply(mat4RotateX(1.08), mat4RotateY(0.18 * Math.sin(this.simTime * 1.1)))
      );
      drawMesh(this.sphereMesh, mat4Multiply(baseRot, mat4Scale(1.38, 1.38, 1.38)), 0);
      drawMesh(this.ringInnerMesh, mat4Multiply(ringM, mat4Scale(1.24, 1.24, 1.24)), 1);
      drawMesh(this.beadsMesh, orbitM, 1);
    } else {
      // Grid & SVG extruded forms: 'iris', 'prism', 'pixel-pad', 'symmetry-sketch', 'custom-grid', 'custom-svg'
      drawMesh(this.groupAMesh, baseRot, 0);
      drawMesh(this.groupBMesh, baseRot, 1);
    }

    gl.bindVertexArray(null);

    // ------------------------------------------------------------------------
    // PASS 1B: Instanced 3D Object-Locked Whole-Diode Pass (LED, OLED, Hex, VFD, Plus, Block, Braille)
    // Tests against Pass 1A's opaque depth buffer so rear faces are 100% occluded while
    // every visible diode stays a whole, un-sliced, un-stretched glowing hardware diode!
    // ------------------------------------------------------------------------
    if (isDiscreteMatrixScreen(finish.screen) && this.matFbo && drawnList.length > 0) {
      const latticeCfg = getDiodeLatticeConfig(finish.screen, finish.params.density);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.matFbo);
      gl.viewport(0, 0, this.rtWidth, this.rtHeight);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT); // Keep Pass 1A depth buffer intact!

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(this.diodeProg);
      gl.uniformMatrix4fv(this.uD.proj, false, proj);
      gl.uniformMatrix4fv(this.uD.view, false, view);
      gl.uniform1f(this.uD.waveAmp, waveAmp);
      gl.uniform1f(this.uD.waveTime, waveTime);
      gl.uniform1f(this.uD.twistAmp, twistAmp);
      gl.uniform1f(this.uD.scalePulse, scalePulse);
      gl.uniform2f(this.uD.diodeSize, latticeCfg.quadW, latticeCfg.quadH);
      gl.uniform1i(this.uD.base, BASE_IDX[finish.base]);
      gl.uniform1i(this.uD.screen, SCREEN_IDX[finish.screen]);
      gl.uniform3f(this.uD.c1, c1[0], c1[1], c1[2]);
      gl.uniform3f(this.uD.c2, c2[0], c2[1], c2[2]);
      gl.uniform3f(this.uD.c3, c3[0], c3[1], c3[2]);
      gl.uniform3f(this.uD.lightDir, lx / lLen, ly / lLen, lz / lLen);
      gl.uniform1f(this.uD.edge, finish.params.edgeStrength);
      gl.uniform1f(this.uD.contrast, finish.params.contrast);
      gl.uniform1f(this.uD.grain, finish.params.grainAmount);
      gl.uniform1f(this.uD.depthNear, depthNear);
      gl.uniform1f(this.uD.depthFar, depthFar);
      gl.uniform1f(this.uD.flowTime, this.simTime * this.blendSpeed);
      gl.uniform1f(this.uD.glowBoost, this.blendGlow);
      gl.uniform1f(this.uD.dark, dark ? 1.0 : 0.0);

      for (let i = 0; i < drawnList.length; i++) {
        const item = drawnList[i];
        const cloud = this.ensureMeshDiodeCloud(item.mesh, latticeCfg);
        if (!cloud || cloud.count === 0) continue;
        gl.uniformMatrix4fv(this.uD.model, false, item.model);
        gl.uniformMatrix3fv(this.uD.normalMat, false, item.normalMat);
        gl.uniform1i(this.uD.group, item.groupIdx);
        gl.uniform1f(this.uD.highlight, item.highlightAmt);
        gl.bindVertexArray(cloud.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, cloud.count);
      }

      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // ------------------------------------------------------------------------
    // PASS 2: Fullscreen Graphic Screen / Edge / Post Composite (Straight Alpha!)
    // ------------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.rtWidth, this.rtHeight);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.postProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.colTex);
    gl.uniform1i(this.uP.colTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.ndTex);
    gl.uniform1i(this.uP.ndTex, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.matTex);
    gl.uniform1i(this.uP.matTex, 2);

    gl.uniform2f(this.uP.res, this.rtWidth, this.rtHeight);
    gl.uniform1f(this.uP.dpr, this.dpr);
    gl.uniform1i(this.uP.base, BASE_IDX[finish.base]);
    gl.uniform1i(this.uP.screen, SCREEN_IDX[finish.screen]);
    gl.uniform1i(this.uP.post, POST_IDX[finish.post]);
    gl.uniform3f(this.uP.c1, c1[0], c1[1], c1[2]);
    gl.uniform3f(this.uP.c2, c2[0], c2[1], c2[2]);
    gl.uniform3f(this.uP.c3, c3[0], c3[1], c3[2]);
    gl.uniform1f(this.uP.density, finish.params.density);
    gl.uniform1f(this.uP.edge, finish.params.edgeStrength);
    gl.uniform1f(this.uP.contrast, finish.params.contrast);
    gl.uniform1f(this.uP.grain, finish.params.grainAmount);
    gl.uniform1f(this.uP.dark, dark ? 1.0 : 0.0);
    gl.uniform1f(this.uP.time, this.simTime);

    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
