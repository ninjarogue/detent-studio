import fs from 'node:fs';
import path from 'node:path';

interface Violation {
  rule: string;
  file: string;
  line?: number;
  message: string;
  fix: string;
}

const ROOT = process.cwd();
const violations: Violation[] = [];

function walkFiles(dir: string, exts: string[]): string[] {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const abs = path.join(full, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(path.relative(ROOT, abs), exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(path.relative(ROOT, abs));
    }
  }
  return out.sort();
}

function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function readRel(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function stripCommentsPreservingLines(src: string): string {
  // Replace block and line comments with spaces while keeping \n characters intact for exact line numbers
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, (_m, lead: string) => lead + ' '.repeat(_m.length - lead.length));
}

const srcFiles = walkFiles('src', ['.ts', '.tsx']);
const workerFiles = walkFiles('worker', ['.ts']);
const allCodeFiles = [...srcFiles, ...workerFiles];

// ---------------------------------------------------------------------------
// Rule 1: Strict Runtime Boundary Isolation (src/ <-> worker/)
// ---------------------------------------------------------------------------
for (const file of srcFiles) {
  const text = stripCommentsPreservingLines(readRel(file));
  const re = /from\s+['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m[1].includes('../worker') || m[1].startsWith('worker/')) {
      violations.push({
        rule: 'no-cross-runtime-imports',
        file,
        line: lineNumberAt(text, m.index),
        message: `Browser UI file imports from worker boundary ("${m[1]}").`,
        fix: 'Keep browser code under src/ and Cloudflare Worker code under worker/ strictly isolated.'
      });
    }
  }
}

for (const file of workerFiles) {
  const text = stripCommentsPreservingLines(readRel(file));
  const re = /from\s+['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m[1].includes('../src') || m[1].startsWith('src/')) {
      violations.push({
        rule: 'no-cross-runtime-imports',
        file,
        line: lineNumberAt(text, m.index),
        message: `Cloudflare Worker imports from browser UI boundary ("${m[1]}").`,
        fix: 'Keep Worker runtime modules free of DOM/UI imports under src/.'
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Rule 2 & 3: Canonical Worker HTTP Wrapper + No Bare Silent Catches
// ---------------------------------------------------------------------------
for (const file of workerFiles) {
  const text = stripCommentsPreservingLines(readRel(file));

  // Ban redirect: "error" anywhere in worker/ (throws synchronously in workerd)
  const redirRe = /redirect\s*:\s*['"]error['"]/g;
  let m: RegExpExecArray | null;
  while ((m = redirRe.exec(text)) !== null) {
    violations.push({
      rule: 'no-workerd-redirect-error',
      file,
      line: lineNumberAt(text, m.index),
      message: 'redirect: "error" is unsupported and throws synchronously in workerd.',
      fix: 'Use safeExternalJson() from worker/http.ts (which enforces redirect: "follow").'
    });
  }

  // Ban global fetch() calls outside canonical worker/http.ts (ignore `async fetch(` handler definitions & `env.ASSETS.fetch(`)
  if (file !== 'worker/http.ts') {
    const fetchRe = /(?<![.\w$])(?<!async\s+)fetch\s*\(/g;
    while ((m = fetchRe.exec(text)) !== null) {
      violations.push({
        rule: 'canonical-worker-http',
        file,
        line: lineNumberAt(text, m.index),
        message: 'Direct global fetch() call inside worker/ outside worker/http.ts.',
        fix: 'Route outbound HTTP requests through safeExternalJson() in worker/http.ts.'
      });
    }
  }

  // Ban bare catch { } without error binding & structured logging
  const bareCatchRe = /catch\s*\{/g;
  while ((m = bareCatchRe.exec(text)) !== null) {
    violations.push({
      rule: 'no-silent-worker-catch',
      file,
      line: lineNumberAt(text, m.index),
      message: 'Bare `catch {` swallows Worker runtime diagnostics silently.',
      fix: 'Bind `catch (err)` and emit structured diagnostics via logWorkerEvent() from worker/http.ts.'
    });
  }
}

// ---------------------------------------------------------------------------
// Rule 4: Zero Type-Safety Escape Hatches (any / @ts-ignore / @ts-nocheck)
// ---------------------------------------------------------------------------
const typeEscapeChecks: Array<{ re: RegExp; label: string }> = [
  { re: /:\s*any\b/g, label: 'explicit `: any`' },
  { re: /\bas\s+any\b/g, label: '`as any` cast' },
  { re: /\bas\s+unknown\s+as\b/g, label: 'double cast `as unknown as`' },
  { re: /@ts-ignore\b/g, label: '`@ts-ignore`' },
  { re: /@ts-nocheck\b/g, label: '`@ts-nocheck`' }
];

for (const file of allCodeFiles) {
  const text = readRel(file);
  for (const chk of typeEscapeChecks) {
    chk.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = chk.re.exec(text)) !== null) {
      violations.push({
        rule: 'no-type-escapes',
        file,
        line: lineNumberAt(text, m.index),
        message: `Forbidden type-safety escape hatch (${chk.label}).`,
        fix: 'Use proper strict TypeScript types or narrow unknown values cleanly.'
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Rule 5: GLSL ES 3.00 Reserved Keyword Guardrail (src/signals/)
// ---------------------------------------------------------------------------
const GLSL_RESERVED = [
  'active',
  'input',
  'output',
  'filter',
  'sample',
  'partition',
  'common',
  'resource',
  'patch'
];
const GLSL_TYPE_PREFIX = '(?:float|int|uint|bool|vec[234]|ivec[234]|uvec[234]|bvec[234]|mat[234](?:x[234])?)';
const glslDeclRe = new RegExp(`\\b${GLSL_TYPE_PREFIX}\\s+(${GLSL_RESERVED.join('|')})\\b`, 'g');

for (const file of srcFiles.filter((f) => f.startsWith('src/signals/'))) {
  const text = readRel(file);
  const shaderRe = /`(#version 300 es[\s\S]*?)`/g;
  let sm: RegExpExecArray | null;
  while ((sm = shaderRe.exec(text)) !== null) {
    const shaderBody = sm[1];
    glslDeclRe.lastIndex = 0;
    let km: RegExpExecArray | null;
    while ((km = glslDeclRe.exec(shaderBody)) !== null) {
      violations.push({
        rule: 'glsl-reserved-words',
        file,
        line: lineNumberAt(text, sm.index + km.index),
        message: `GLSL ES 3.00 reserved keyword "${km[1]}" declared in shader.`,
        fix: `Rename "${km[1]}" to a non-reserved GLSL identifier (e.g. litMask / sampleVal).`
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Rule 6: Zero WebGL Contexts Inside Detent Kit (src/kit/)
// ---------------------------------------------------------------------------
for (const file of srcFiles.filter((f) => f.startsWith('src/kit/'))) {
  const text = readRel(file);
  const webglRe = /getContext\s*\(\s*['"]webgl/g;
  let m: RegExpExecArray | null;
  while ((m = webglRe.exec(text)) !== null) {
    violations.push({
      rule: 'zero-webgl-in-kit',
      file,
      line: lineNumberAt(text, m.index),
      message: 'Detent Kit must remain 0-WebGL DOM (CSS + SVG + 2D Canvas only).',
      fix: 'Remove WebGL context creation from src/kit/ and use CSS/SVG/2D Canvas rendering.'
    });
  }
}

// ---------------------------------------------------------------------------
// Rule 7: Cross-Layer dt-* CSS Class Integrity (src/kit/*.tsx -> kitStyles.css)
// ---------------------------------------------------------------------------
const kitCssPath = 'src/kit/kitStyles.css';
if (fs.existsSync(path.join(ROOT, kitCssPath))) {
  const kitCss = readRel(kitCssPath);
  const definedClasses = new Set<string>();
  const defRe = /\.(dt-[a-z0-9-]+)/g;
  let m: RegExpExecArray | null;
  while ((m = defRe.exec(kitCss)) !== null) {
    definedClasses.add(m[1]);
  }

  for (const file of srcFiles.filter((f) => f.startsWith('src/kit/') && f.endsWith('.tsx'))) {
    const text = readRel(file);
    const refRe = /\b(dt-[a-z0-9-]+)\b/g;
    while ((m = refRe.exec(text)) !== null) {
      const cls = m[1];
      // Skip dynamic template prefixes like `dt-glyph-` or CSS var names (`--dt-...`)
      const prevChar = text[m.index - 1] || '';
      const nextChar = text[m.index + cls.length] || '';
      if (prevChar === '-' || nextChar === '$' || cls.endsWith('-')) continue;
      if (!definedClasses.has(cls)) {
        violations.push({
          rule: 'kit-css-class-integrity',
          file,
          line: lineNumberAt(text, m.index),
          message: `Class "${cls}" referenced in TSX is missing from ${kitCssPath}.`,
          fix: `Define .${cls} in ${kitCssPath} or remove the dead class reference.`
        });
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Rule 8: .tactile Must Transition Transform Only (No Theme-Toggle Gray Flash)
// ---------------------------------------------------------------------------
const indexCssPath = 'src/index.css';
if (fs.existsSync(path.join(ROOT, indexCssPath))) {
  const css = readRel(indexCssPath);
  const blockMatch = /\.tactile\s*\{([^}]*)\}/.exec(css);
  if (blockMatch) {
    const body = blockMatch[1];
    const transMatch = /transition\s*:\s*([^;]+);/.exec(body);
    if (transMatch && /(background|color|\ball\b)/i.test(transMatch[1])) {
      violations.push({
        rule: 'tactile-transform-only',
        file: indexCssPath,
        line: lineNumberAt(css, blockMatch.index),
        message: `.tactile transitions colors/background ("${transMatch[1].trim()}"), causing Dark/Light toggle flash.`,
        fix: 'Restrict .tactile transition strictly to `transform`.'
      });
    }
  }
  if (!/\.hud-scroll\s*\{[^}]*scrollbar-width\s*:\s*none/.test(css)) {
    violations.push({
      rule: 'hud-scroll-cross-browser',
      file: indexCssPath,
      message: '.hud-scroll must declare `scrollbar-width: none` so Firefox/Gecko/Edge never render default OS scrollbars.',
      fix: 'Add `scrollbar-width: none;` inside `.hud-scroll` in src/index.css.'
    });
  }
}

// ---------------------------------------------------------------------------
// Rule 9: Cloudflare Workers Observability (Logs + Traces Enabled)
// ---------------------------------------------------------------------------
const cfConfigPath = 'cloudflare.config.ts';
if (fs.existsSync(path.join(ROOT, cfConfigPath))) {
  const cfg = readRel(cfConfigPath);
  const hasObs = /observability\s*:\s*\{[\s\S]*enabled\s*:\s*true/.test(cfg);
  const hasLogs = /logs\s*:\s*\{[^}]*enabled\s*:\s*true/.test(cfg);
  const hasTraces = /traces\s*:\s*\{[^}]*enabled\s*:\s*true/.test(cfg);
  if (!hasObs || !hasLogs || !hasTraces) {
    violations.push({
      rule: 'worker-observability-enabled',
      file: cfConfigPath,
      message: 'Cloudflare Worker observability must keep enabled, logs.enabled, and traces.enabled set to true.',
      fix: 'Set observability: { enabled: true, logs: { enabled: true }, traces: { enabled: true, headSamplingRate: 0.05 } }.'
    });
  }
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------
if (violations.length > 0) {
  console.error(`\n[check-architecture] FAILED with ${violations.length} violation(s):\n`);
  for (const v of violations) {
    const loc = v.line ? `${v.file}:${v.line}` : v.file;
    console.error(`  ✗ [${v.rule}] ${loc}`);
    console.error(`    ${v.message}`);
    console.error(`    Fix: ${v.fix}\n`);
  }
  process.exit(1);
}

console.log(
  `[check-architecture] OK — 10 invariants verified across ${srcFiles.length} UI files, ${workerFiles.length} Worker files, CSS & Cloudflare config.`
);
