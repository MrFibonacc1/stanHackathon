// Which service answers Claude text requests. With OPENROUTER_API_KEY set, OpenRouter is used first (its
// Anthropic-compatible endpoint, model ids like "anthropic/claude-opus-5.5"); the direct ANTHROPIC_API_KEY is
// the fallback and the only route for features OpenRouter may not carry (web search tool, beta streaming).
import Anthropic from '@anthropic-ai/sdk';

export const OPENROUTER_BASE = 'https://openrouter.ai/api';
export function openRouterKey(): string | undefined { return process.env.OPENROUTER_API_KEY?.trim() || undefined; }
export function anthropicKey(): string | undefined { return process.env.ANTHROPIC_API_KEY?.trim() || undefined; }

/** "claude-opus-5-5" -> "anthropic/claude-opus-5.5" (OpenRouter's naming). */
export function openRouterModel(model: string): string {
  const set = process.env.OPENROUTER_CLAUDE_MODEL?.trim();
  if (set) return set;
  if (model.includes('/')) return model;
  return `anthropic/${model.replace(/-(\d+)-(\d+)$/, '-$1.$2')}`;
}

export interface TextProvider { name: 'openrouter' | 'anthropic'; client: Anthropic; model: string }

const cache = new Map<string, Anthropic>();
function client(kind: 'openrouter' | 'anthropic', key: string, timeout: number): Anthropic {
  const k = `${kind}|${key}|${timeout}`;
  let c = cache.get(k);
  if (!c) {
    c = kind === 'openrouter'
      ? new Anthropic({ baseURL: OPENROUTER_BASE, authToken: key, apiKey: null, timeout, maxRetries: 0 })
      : new Anthropic({ apiKey: key, timeout, maxRetries: 0 });
    cache.set(k, c);
  }
  return c;
}

/** Providers to try, in order: OpenRouter first when its key is set, then the direct Anthropic key. */
export function textProviders(model: string, timeout: number): TextProvider[] {
  const out: TextProvider[] = [];
  const or = openRouterKey(), direct = anthropicKey();
  if (or) out.push({ name: 'openrouter', client: client('openrouter', or, timeout), model: openRouterModel(model) });
  if (direct) out.push({ name: 'anthropic', client: client('anthropic', direct, timeout), model });
  return out;
}
