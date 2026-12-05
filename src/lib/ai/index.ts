// Server-only access to Claude. Everything that uses it has a template fallback, so the app
// works the same without a key. Never log prompts: they contain contact names.
import Anthropic from '@anthropic-ai/sdk';
import type { CoachMessage } from '../api-client';

const DEFAULT_MODEL = 'claude-opus-5-5';
const TIMEOUT_MS = 20_000;
/** Room for the model's own reasoning on top of the visible reply (both count against max_tokens). */
const THINKING_HEADROOM = 3000;

let cached: { key: string; client: Anthropic } | null = null;
function client(key: string): Anthropic {
  if (!cached || cached.key !== key) cached = { key, client: new Anthropic({ apiKey: key, timeout: TIMEOUT_MS, maxRetries: 0 }) };
  return cached.client;
}

/** True when ANTHROPIC_API_KEY is set. */
export function aiEnabled(): boolean {
  return !!process.env.ANTHROPIC_API_KEY?.trim();
}

/** Returns the model's text, or null when AI is disabled, the request fails, times out or is declined. Never throws. */
export async function generateText(opts: {
  system: string; prompt: string; maxTokens?: number; history?: CoachMessage[];
}): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return null;
  try {
    const model = process.env.WEFT_MODEL?.trim() || DEFAULT_MODEL;
    const messages: Anthropic.MessageParam[] = [
      ...(opts.history ?? []).map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: opts.prompt },
    ];
    const base = {
      model,
      max_tokens: Math.min(16_000, Math.max(64, Math.floor(opts.maxTokens ?? 800)) + THINKING_HEADROOM),
      system: opts.system,
      messages,
    };
    const api = client(key);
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
    console.warn(`[weft ai] request failed: ${err instanceof Error ? err.name : 'unknown error'}${status}`);
    return null;
  }
}
