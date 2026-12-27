import { jsonResponse, logWorkerEvent, safeExternalJson } from './http';

interface DetentWorkerEnv extends Env {
  GEMINI_API_KEY?: string;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        inlineData?: { mimeType?: string; data?: string };
      }>;
    };
  }>;
}

function extractSvgMarkup(text: string): string {
  const match = text.match(/<svg[\s\S]*?<\/svg>/i);
  return match ? match[0] : '';
}

function decodeBase64Utf8(b64: string): string {
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch (err) {
    logWorkerEvent('warn', 'svg_base64_decode_failed', {
      error: err instanceof Error ? err.message : String(err)
    });
    return '';
  }
}

/**
 * Deterministic architectural SVG generator for edge fallback when GEMINI_API_KEY
 * is not configured on the Worker — produces bold, centered geometric polygons
 * that extrude cleanly into 3D Signals.
 */
function synthesizeGeometricSvg(prompt: string): string {
  const q = prompt.toLowerCase();

  if (q.includes('bolt') || q.includes('lightn') || q.includes('spark') || q.includes('zap')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><polygon points="108,22 52,108 98,108 86,178 148,90 102,90"/><polygon points="122,48 144,48 134,74 114,74"/></svg>`;
  }
  if (q.includes('star') || q.includes('sun') || q.includes('nova') || q.includes('burst')) {
    const pts: string[] = [];
    const spikes = q.includes('4') || q.includes('spark') ? 4 : 8;
    for (let i = 0; i < spikes * 2; i++) {
      const a = (Math.PI * i) / spikes - Math.PI / 2;
      const r = i % 2 === 0 ? 78 : 32;
      pts.push(`${(100 + Math.cos(a) * r).toFixed(1)},${(100 + Math.sin(a) * r).toFixed(1)}`);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><polygon points="${pts.join(' ')}"/><circle cx="100" cy="100" r="18"/></svg>`;
  }
  if (q.includes('shield') || q.includes('crest') || q.includes('badge') || q.includes('guard')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><polygon points="100,24 166,48 158,124 100,176 42,124 34,48"/><polygon points="100,56 132,68 128,112 100,142 72,112 68,68"/></svg>`;
  }
  if (q.includes('eye') || q.includes('lens') || q.includes('radar') || q.includes('optic')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="M24,100 Q100,32 176,100 Q100,168 24,100 Z"/><circle cx="100" cy="100" r="28"/></svg>`;
  }
  if (q.includes('hex') || q.includes('cube') || q.includes('crystal') || q.includes('gem')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><polygon points="100,24 166,62 166,138 100,176 34,138 34,62"/><polygon points="100,56 138,78 138,122 100,144 62,122 62,78"/></svg>`;
  }

  // Deterministic multi-faceted architectural emblem seeded from the prompt text
  let h = 2166136261;
  for (let i = 0; i < q.length; i++) {
    h ^= q.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const sides = 5 + (h % 4);
  const outer: string[] = [];
  const inner: string[] = [];
  for (let i = 0; i < sides * 2; i++) {
    const a = (Math.PI * i) / sides - Math.PI / 2;
    const r = i % 2 === 0 ? 76 : 44 + ((h >>> 4) % 18);
    outer.push(`${(100 + Math.cos(a) * r).toFixed(1)},${(100 + Math.sin(a) * r).toFixed(1)}`);
  }
  for (let i = 0; i < sides; i++) {
    const a = (Math.PI * 2 * i) / sides + Math.PI / sides;
    inner.push(`${(100 + Math.cos(a) * 28).toFixed(1)},${(100 + Math.sin(a) * 28).toFixed(1)}`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><polygon points="${outer.join(' ')}"/><polygon points="${inner.join(' ')}"/></svg>`;
}

async function handleAiFinish(prompt: string, apiKey?: string): Promise<Response> {
  if (!apiKey) {
    return jsonResponse({ fallback: true, mode: 'semantic' });
  }

  const sysPrompt = `You are a graphic shader director for DETENT Studio. Convert the user's surface finish idea into a strict JSON object (no markdown fences) matching:
{
  "name": "2-3 word crisp title",
  "base": one of ["editorial","toon","wire","aura","grain","mist","iridescent","glass","clay"],
  "screen": one of ["none","halftone","bayer","bluenoise","led","engrave","hatch","riso","sqled","hexgrid","louvers","cross","blocks","braille","perf","segments","subpixel"],
  "post": one of ["crisp","paper","bleed","scanline","phosphor","register"],
  "density": integer 24..88,
  "edgeStrength": float 0.2..1.0,
  "contrast": float 0.7..1.6,
  "grainAmount": float 0.0..1.0,
  "c1": "#hex high-contrast light/primary ink",
  "c2": "#hex bold accent color",
  "c3": "#hex deep shadow/dark ink"
}
User request: "${prompt}"`;

  const result = await safeExternalJson<GeminiResponse>({
    url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    label: 'gemini-finish',
    headers: { 'x-goog-api-key': apiKey },
    body: {
      contents: [{ parts: [{ text: sysPrompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.7 }
    },
    timeoutMs: 14_000
  });

  if (!result.ok) {
    return jsonResponse({ fallback: true, upstreamStatus: result.status });
  }

  const text = result.data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  try {
    const parsed: unknown = JSON.parse(text);
    return jsonResponse({ finish: parsed, mode: 'gemini' });
  } catch (err) {
    logWorkerEvent('warn', 'gemini_finish_invalid_json', {
      error: err instanceof Error ? err.message : String(err),
      sampleLen: text.length
    });
    return jsonResponse({ fallback: true, reason: 'invalid_json' });
  }
}

async function handleAiShape(prompt: string, apiKey?: string): Promise<Response> {
  if (!apiKey) {
    return jsonResponse({ svg: synthesizeGeometricSvg(prompt), mode: 'procedural' });
  }

  const svgPrompt = `Create a clean, bold, instantly recognizable iconic silhouette SVG on a 200x200 viewBox for: "${prompt}". Use 1 to 4 clean CLOSED filled <path> or <polygon> shapes (NO strokes, no text, every shape must have real enclosed area so it extrudes cleanly into 3D). Center around (100,100) within x/y 22..178. Output ONLY raw <svg ...>...</svg> markup.`;

  let svgText = '';
  let mode: 'nb3' | 'gemini' | 'procedural' = 'procedural';

  const nbResult = await safeExternalJson<GeminiResponse>({
    url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent',
    label: 'nano-banana-3-svg',
    headers: { 'x-goog-api-key': apiKey },
    body: {
      contents: [{ parts: [{ text: svgPrompt }] }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: { task: 'SVG_LAYERING', aspectRatio: '1:1' }
      }
    },
    timeoutMs: 36_000
  });

  if (nbResult.ok) {
    const parts = nbResult.data.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.text) {
        const found = extractSvgMarkup(part.text);
        if (found) {
          svgText = found;
          mode = 'nb3';
          break;
        }
      }
      if (part.inlineData?.mimeType === 'image/svg+xml' && part.inlineData.data) {
        const decoded = extractSvgMarkup(decodeBase64Utf8(part.inlineData.data));
        if (decoded) {
          svgText = decoded;
          mode = 'nb3';
          break;
        }
      }
    }
  }

  if (!svgText) {
    const flashResult = await safeExternalJson<GeminiResponse>({
      url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      label: 'gemini-svg-fallback',
      headers: { 'x-goog-api-key': apiKey },
      body: {
        contents: [{ parts: [{ text: svgPrompt }] }],
        generationConfig: { temperature: 0.4 }
      },
      timeoutMs: 14_000
    });

    if (flashResult.ok) {
      const raw =
        flashResult.data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
      const found = extractSvgMarkup(raw);
      if (found) {
        svgText = found;
        mode = 'gemini';
      }
    }
  }

  return jsonResponse({ svg: svgText || synthesizeGeometricSvg(prompt), mode });
}

export default {
  async fetch(request: Request, env: DetentWorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return jsonResponse({
        ok: true,
        service: 'detent-studio',
        aiLive: Boolean(env.GEMINI_API_KEY)
      });
    }

    if (url.pathname.startsWith('/api/ai/') && request.method === 'POST') {
      let body: Record<string, unknown> = {};
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch (err) {
        logWorkerEvent('warn', 'invalid_request_json', {
          route: url.pathname,
          error: err instanceof Error ? err.message : String(err)
        });
        return jsonResponse({ error: 'Invalid JSON body' }, 400);
      }

      const prompt = String(body.prompt || '').trim().slice(0, 240);
      if (!prompt) {
        return jsonResponse({ error: 'Missing prompt' }, 400);
      }

      logWorkerEvent('info', 'detent_ai_request', {
        route: url.pathname,
        hasKey: Boolean(env.GEMINI_API_KEY),
        promptLen: prompt.length
      });

      if (url.pathname === '/api/ai/finish') {
        return handleAiFinish(prompt, env.GEMINI_API_KEY);
      }
      if (url.pathname === '/api/ai/shape') {
        return handleAiShape(prompt, env.GEMINI_API_KEY);
      }
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Not found' }, 404);
    }

    return env.ASSETS.fetch(request);
  }
};
