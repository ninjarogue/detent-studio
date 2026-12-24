/**
 * Real Runtime Verification CLI (Dune Layer 3 — zero mocks).
 *
 * Verifies the live Cloudflare Worker (or local `cf dev` via VERIFY_URL) across:
 *   1. SPA shell `/` + inline SVG favicon + built JS/CSS asset loading
 *   2. SPA route `/ux-lab` fallback
 *   3. Edge health endpoint `GET /api/health`
 *   4. Finish synthesis endpoint `POST /api/ai/finish` (valid + 400 validation)
 *   5. Shape synthesis endpoint `POST /api/ai/shape` (valid centered SVG)
 *   6. Unknown API route `GET /api/nonexistent` returns 404 JSON (never leaks SPA HTML)
 */

const BASE_URL = (process.env.VERIFY_URL || 'https://detent-studio.ninjarogue.workers.dev').replace(
  /\/+$/,
  ''
);

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

async function run(): Promise<void> {
  console.log(`[verify-runtime] Checking live target: ${BASE_URL}`);

  // 1. Root SPA HTML + built assets
  const rootResp = await fetch(`${BASE_URL}/`);
  assert(rootResp.status === 200, `GET / returned ${rootResp.status}`);
  const rootHtml = await rootResp.text();
  assert(rootHtml.includes('<title>DETENT'), 'GET / missing DETENT title');
  assert(rootHtml.includes('rel="icon"'), 'GET / missing inline SVG favicon');

  const assetMatches = [...rootHtml.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  assert(assetMatches.length >= 2, `Expected built JS+CSS assets in /, found ${assetMatches.length}`);
  for (const assetPath of assetMatches) {
    const aResp = await fetch(`${BASE_URL}${assetPath}`);
    assert(aResp.status === 200, `Asset ${assetPath} returned ${aResp.status}`);
    const bytes = (await aResp.arrayBuffer()).byteLength;
    assert(bytes > 500, `Asset ${assetPath} unexpectedly tiny (${bytes} bytes)`);
  }
  console.log(`  ✓ GET / + ${assetMatches.length} static assets (200 OK)`);

  // 2. SPA fallback route /ux-lab
  const labResp = await fetch(`${BASE_URL}/ux-lab`);
  assert(labResp.status === 200, `GET /ux-lab returned ${labResp.status}`);
  const labHtml = await labResp.text();
  assert(labHtml.includes('<div id="root"></div>'), 'GET /ux-lab did not return SPA shell');
  console.log('  ✓ GET /ux-lab SPA fallback (200 OK)');

  // 3. GET /api/health
  const healthResp = await fetch(`${BASE_URL}/api/health`);
  assert(healthResp.status === 200, `GET /api/health returned ${healthResp.status}`);
  const health = (await healthResp.json()) as { ok?: boolean; service?: string; aiLive?: boolean };
  assert(health.ok === true && health.service === 'detent-studio', 'Unexpected /api/health payload');
  console.log(`  ✓ GET /api/health (200 OK, aiLive=${String(health.aiLive)})`);

  // 4. POST /api/ai/finish (valid prompt + 400 validation check)
  const finResp = await fetch(`${BASE_URL}/api/ai/finish`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: '1978 Sony Trinitron phosphor' })
  });
  assert(finResp.status === 200, `POST /api/ai/finish returned ${finResp.status}`);
  const finJson = (await finResp.json()) as { finish?: unknown; fallback?: boolean };
  assert(
    Boolean(finJson.finish) || finJson.fallback === true,
    'POST /api/ai/finish returned neither finish nor fallback'
  );

  const finBadResp = await fetch(`${BASE_URL}/api/ai/finish`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: '   ' })
  });
  assert(finBadResp.status === 400, `Empty prompt should return 400, got ${finBadResp.status}`);
  console.log('  ✓ POST /api/ai/finish (200 valid + 400 empty-prompt validation)');

  // 5. POST /api/ai/shape
  const shapeResp = await fetch(`${BASE_URL}/api/ai/shape`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: 'brutalist lightning bolt' })
  });
  assert(shapeResp.status === 200, `POST /api/ai/shape returned ${shapeResp.status}`);
  const shapeJson = (await shapeResp.json()) as { svg?: string };
  assert(
    typeof shapeJson.svg === 'string' && shapeJson.svg.includes('<svg') && shapeJson.svg.includes('</svg>'),
    'POST /api/ai/shape did not return valid <svg> markup'
  );
  console.log('  ✓ POST /api/ai/shape (200 valid SVG)');

  // 6. Unknown /api/* must return 404 JSON (verifies runWorkerFirst boundary)
  const missingResp = await fetch(`${BASE_URL}/api/nonexistent`);
  assert(missingResp.status === 404, `GET /api/nonexistent returned ${missingResp.status}`);
  const ct = missingResp.headers.get('content-type') || '';
  assert(ct.includes('application/json'), `GET /api/nonexistent leaked non-JSON content-type: ${ct}`);
  console.log('  ✓ GET /api/nonexistent (404 JSON boundary intact)');

  console.log('\n[verify-runtime] ALL LIVE CHECKS PASSED.');
}

run().catch((err) => {
  console.error('\n[verify-runtime] FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
