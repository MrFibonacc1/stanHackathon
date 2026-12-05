// Shared helpers for the viral collectors: redaction, HTTP with one retry, number/date coercion.

/** Query params whose values must never appear in logs or error messages. */
const SECRET_PARAMS = ['key', 'access_token', 'token', 'api_key', 'apikey', 'client_secret'];

/** Replace secret query values in any string (URLs, error messages) with "REDACTED". */
export function redact(text: string, secrets: (string | undefined)[] = []): string {
  let out = text;
  for (const p of SECRET_PARAMS) {
    out = out.replace(new RegExp(`([?&]${p}=)[^&#\\s"']*`, 'gi'), '$1REDACTED');
  }
  for (const s of secrets) {
    if (s && s.length >= 4) out = out.split(s).join('REDACTED');
  }
  return out;
}

/** A URL safe for logs: origin + path only, no query string. */
export function safeUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return redact(url);
  }
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason?: string,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

/**
 * GET a JSON endpoint and throw an HttpError on a non-2xx response. No retry here: runJob's
 * ctx.fetch already retries a network error, 429 or 5xx once (see jobs.ts retryingFetch).
 * Errors carry only the path (never the query string, which holds keys/tokens).
 */
export async function getJson<T>(
  fetchFn: typeof fetch,
  url: string,
  secrets: (string | undefined)[] = [],
): Promise<T> {
  let res: Response;
  try {
    res = await fetchFn(url, { headers: { accept: 'application/json' } });
  } catch (e) {
    throw new HttpError(
      `Network error calling ${safeUrl(url)}: ${redact(e instanceof Error ? e.message : String(e), secrets)}`,
      0,
    );
  }
  const body = (await res.json().catch(() => undefined)) as unknown;
  if (res.ok) return body as T;
  const err = body as { error?: { message?: string; errors?: { reason?: string }[]; code?: number } } | undefined;
  const reason = err?.error?.errors?.[0]?.reason;
  const msg = redact(err?.error?.message ?? `HTTP ${res.status}`, secrets);
  throw new HttpError(`${safeUrl(url)} failed (${res.status}${reason ? ` ${reason}` : ''}): ${msg}`, res.status, reason, body);
}

/** Run an async call, retrying once on failure. */
export async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch {
    return await fn();
  }
}

export function toNum(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.replace(/,/g, ''));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

export function toStr(v: unknown): string | undefined {
  if (typeof v === 'string' && v.trim() !== '') return v;
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return undefined;
}

/** Accepts ISO strings, unix seconds or unix milliseconds. */
export function toIso(v: unknown): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = toNum(v);
  let d: Date;
  if (n !== undefined) d = new Date(n < 1e12 ? n * 1000 : n);
  else if (typeof v === 'string') d = new Date(v);
  else return undefined;
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** ISO 8601 duration (e.g. "PT1M5S", "P1DT2H", "PT0S") to seconds. Undefined when unparseable. */
export function parseIsoDuration(s: string | undefined | null): number | undefined {
  if (!s) return undefined;
  const m = /^P(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(
    s.trim(),
  );
  if (!m || s.trim() === 'P' || s.trim().endsWith('T')) return undefined;
  const [, w, d, h, min, sec] = m.map((x) => (x === undefined ? 0 : Number(x)));
  return Math.round(w * 604800 + d * 86400 + h * 3600 + min * 60 + sec);
}

export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export function median(nums: number[]): number | undefined {
  const xs = nums.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!xs.length) return undefined;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}
