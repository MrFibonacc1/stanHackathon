// Small helpers shared by the route handlers in src/app/api/**.
import type { FieldId, WebId } from '../types';
import { StoreError } from './index';
import { UploadError } from './validate';

const WEBS: readonly WebId[] = ['direct', 'following', 'followers', 'school', 'degree', 'company', 'field', 'interest', 'follows', 'all'];
const FIELD_IDS: readonly FieldId[] = ['software', 'data_ai', 'product', 'design', 'marketing', 'sales', 'finance',
  'founder_exec', 'creator_media', 'health', 'education_research', 'ops_people'];

const NO_STORE = { 'cache-control': 'no-store' };

export function json<T>(body: T, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}
export function fail(message: string, status = 400): Response {
  return Response.json({ error: message }, { status, headers: NO_STORE });
}
/**
 * Also matches a StoreError / UploadError thrown by an older copy of its module: in `next dev` a hot
 * reload gives the route new classes while objects kept on globalThis still throw the old ones,
 * and `instanceof` alone turned those into a 500.
 */
function isExpectedError(err: unknown): err is { message: string; status: number } {
  if (!(err instanceof Error) || (err.name !== 'StoreError' && err.name !== 'UploadError')) return false;
  const status = (err as { status?: unknown }).status;
  return typeof status === 'number' && status >= 400 && status < 500;
}
/** Maps thrown errors to `{ error }` responses; unknown errors become a 500 without leaking internals. */
export function failFrom(err: unknown): Response {
  if (err instanceof UploadError || err instanceof StoreError || isExpectedError(err)) return fail(err.message, err.status);
  console.error('[weft api]', err);
  return fail('Something went wrong on our side. Please try again.', 500);
}

export function parseWeb(raw: string | null, fallback: WebId = 'all'): WebId | null {
  if (raw === null || raw === '') return fallback;
  return (WEBS as readonly string[]).includes(raw) ? (raw as WebId) : null;
}
export function parseFields(raw: string | null): FieldId[] | undefined {
  if (!raw) return undefined;
  const out = raw.split(',').map((s) => s.trim()).filter((s): s is FieldId => (FIELD_IDS as readonly string[]).includes(s));
  return out.length ? [...new Set(out)] : undefined;
}
export function parseInt10(raw: string | null, fallback: number, min: number, max: number): number {
  if (raw === null || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}
/** Trimmed, lowercased id (ids are always lowercase); undefined when empty or absurdly long. */
export function parseId(raw: string | null): string | undefined {
  const s = raw?.trim().toLowerCase();
  return s && s.length <= 300 ? s : undefined;
}
export function parseText(raw: string | null, max = 80): string | undefined {
  const s = raw?.trim().slice(0, max);
  return s || undefined;
}

/** Reads the request body as text, refusing anything larger than `maxBytes` (returns null). */
export async function readBodyCapped(request: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await reader.cancel().catch(() => {}); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}
