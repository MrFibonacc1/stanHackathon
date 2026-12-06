// Server-only access to Claude. Everything that uses it has a template fallback, so the app
// works the same without a key. Never log prompts: they contain contact names.
import Anthropic from '@anthropic-ai/sdk';
import type { CoachMessage } from '../api-client';
import { anthropicKey, openRouterKey, textProviders, type TextProvider } from './provider';

const DEFAULT_MODEL = 'claude-opus-5-5';
const TIMEOUT_MS = 20_000;
/** Room for the model's own reasoning on top of the visible reply (both count against max_tokens). */
const THINKING_HEADROOM = 3000;

/** True when Claude can be reached: OPENROUTER_API_KEY or ANTHROPIC_API_KEY is set. */
export function aiEnabled(): boolean {
  return !!openRouterKey() || !!anthropicKey();
}

/** Returns the model's text, or null when AI is disabled, the request fails, times out or is declined. Never throws. */
export async function generateText(opts: {
  system: string; prompt: string; maxTokens?: number; history?: CoachMessage[];
}): Promise<string | null> {
  const wanted = process.env.WEFT_MODEL?.trim() || DEFAULT_MODEL;
  const providers = textProviders(wanted, TIMEOUT_MS);
  if (!providers.length) return null;
  const messages: Anthropic.MessageParam[] = [
    ...(opts.history ?? []).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: opts.prompt },
  ];
  for (const [n, p] of providers.entries()) {
    const text = await ask(p, opts, messages);
    if (text !== undefined) return text;
    if (n < providers.length - 1) console.warn(`[weft ai] ${p.name} failed; trying ${providers[n + 1].name}`);
  }
  return null;
}

/** One provider: the text, null when declined/empty, undefined when the request failed (try the next provider). */
async function ask(p: TextProvider, opts: { system: string; maxTokens?: number }, messages: Anthropic.MessageParam[]): Promise<string | null | undefined> {
  try {
    const base = {
      model: p.model,
      max_tokens: Math.min(16_000, Math.max(64, Math.floor(opts.maxTokens ?? 800)) + THINKING_HEADROOM),
      system: opts.system,
      messages,
    };
    const api = p.client;
    let response: Anthropic.Message;
    try {
      // Short replies: low effort keeps latency well inside the timeout.
      response = await api.messages.create({ ...base, output_config: { effort: 'low' } });
    } catch (err) {
      // Older models (set through WEFT_MODEL) reject the effort setting; retry once without it.
      if (!(err instanceof Anthropic.BadRequestError)) throw err;
      response = await api.messages.create(base);
    }
    if (response.stop_reason === 'refusal') return null;
    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('')
      .trim();
    return text || null;
  } catch (err) {
    // Status and error class only; never the request body.
    const status = err instanceof Anthropic.APIError ? ` ${err.status ?? ''}` : '';
    console.warn(`[weft ai] ${p.name} request failed: ${err instanceof Error ? err.name : 'unknown error'}${status}`);
    return undefined;
  }
}
