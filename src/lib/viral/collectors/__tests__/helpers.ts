// Shared test helpers: a JobContext over a MemoryViralStore with an injected fetch.
import { readViralEnv, type ViralEnv } from '../../config';
import type { JobContext } from '../../jobs';
import { MemoryViralStore } from '../../store';

export const NOW = new Date('2026-12-05T18:00:00Z');

export interface Call { url: URL; raw: string }
export type Route = (url: URL) => { status?: number; body: unknown } | undefined;

/** A fetch that answers from `route` and records every request. */
export function fakeFetch(route: Route) {
  const calls: Call[] = [];
  const fn = (async (input: Parameters<typeof fetch>[0]) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(raw);
    calls.push({ url, raw });
    const r = route(url) ?? { status: 404, body: { error: { message: 'no route' } } };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { fn, calls };
}

export function makeCtx(envVars: Record<string, string | undefined>, fetchFn: typeof fetch = fakeFetch(() => undefined).fn, store = new MemoryViralStore()) {
  const logs: string[] = [];
  const env: ViralEnv = readViralEnv(envVars);
  const ctx: JobContext = { store, now: NOW, fetch: fetchFn, env, log: (m) => logs.push(m) };
  return { ctx, store, logs, env };
}
