/**
 * Canonical Cloudflare Worker HTTP boundary wrapper.
 *
 * All outbound fetches from `worker/` MUST flow through this module so:
 * 1. Runtime-unsafe `fetch()` options (e.g. `redirect: "error"` in workerd) are structurally impossible.
 * 2. Every outbound request has an explicit timeout (`AbortSignal.timeout`).
 * 3. Failures are never silently swallowed — structured JSON diagnostics are emitted for Workers Logs/Traces.
 */

export interface SafeJsonRequest {
  url: string;
  label: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}

export type SafeJsonResult<T> =
  | { ok: true; status: number; data: T; durationMs: number }
  | { ok: false; status: number; error: string; durationMs: number };

export function logWorkerEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  fields: Record<string, unknown> = {}
): void {
  const line = JSON.stringify({
    level,
    event,
    ts: new Date().toISOString(),
    ...fields
  });
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    }
  });
}

export async function safeExternalJson<T>(req: SafeJsonRequest): Promise<SafeJsonResult<T>> {
  const started = Date.now();
  const timeoutMs = req.timeoutMs ?? 12_000;

  try {
    const resp = await fetch(req.url, {
      method: req.method ?? 'POST',
      headers: {
        'content-type': 'application/json',
        ...req.headers
      },
      body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs)
    });

    const durationMs = Date.now() - started;

    if (!resp.ok) {
      logWorkerEvent('warn', 'upstream_http_error', {
        label: req.label,
        status: resp.status,
        durationMs
      });
      return {
        ok: false,
        status: resp.status,
        error: `Upstream ${req.label} returned HTTP ${resp.status}`,
        durationMs
      };
    }

    const data = (await resp.json()) as T;
    return { ok: true, status: resp.status, data, durationMs };
  } catch (err) {
    const durationMs = Date.now() - started;
    const message = err instanceof Error ? err.message : String(err);
    logWorkerEvent('error', 'upstream_fetch_exception', {
      label: req.label,
      error: message,
      durationMs
    });
    return {
      ok: false,
      status: 0,
      error: message,
      durationMs
    };
  }
}
