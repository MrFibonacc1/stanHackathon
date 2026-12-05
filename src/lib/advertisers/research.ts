// Web research for the business learner: one Claude request with the server-side web search tool.
// Returns the model's final text plus every URL the search actually returned or cited, so the caller can
// drop any source the model did not really see. Never throws; null when AI is off or the request fails.
// Never logs prompts (they contain the brand's own words).
import Anthropic from '@anthropic-ai/sdk';

const DEFAULT_MODEL = 'claude-opus-5-5';
const TIMEOUT_MS = 90_000;
/** Searches per learn request: enough for the business and its niche, small enough to stay cheap. */
export const MAX_SEARCHES = 3;
/** A long web-search turn may pause; we continue it at most this many times. */
const MAX_CONTINUATIONS = 2;

export interface SeenSource { title: string; url: string; text?: string }
export interface ResearchResult { text: string; seen: SeenSource[] }

/** The one SDK call we make; injectable so tests run without the network. */
export type CreateMessage = (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;

let cached: { key: string; client: Anthropic } | null = null;
function defaultCreate(key: string): CreateMessage {
  if (!cached || cached.key !== key) cached = { key, client: new Anthropic({ apiKey: key, timeout: TIMEOUT_MS, maxRetries: 0 }) };
  const api = cached.client;
  return (params) => api.messages.create(params);
}

/** URLs (with titles and any cited text) that web search returned or that the answer cites. */
export function sourcesSeen(content: Anthropic.ContentBlock[]): SeenSource[] {
  const out = new Map<string, SeenSource>();
  const add = (url: unknown, title: unknown, text?: unknown) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return;
    const prev = out.get(url);
    const t = typeof title === 'string' && title.trim() ? title.trim() : prev?.title ?? url;
    const extra = typeof text === 'string' ? text : '';
    out.set(url, { title: t, url, text: [prev?.text, extra].filter(Boolean).join(' ').slice(0, 4000) || undefined });
  };
  for (const block of content) {
    if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
      for (const r of block.content) if (r.type === 'web_search_result') add(r.url, r.title);
    } else if (block.type === 'text' && Array.isArray(block.citations)) {
      for (const c of block.citations) if (c.type === 'web_search_result_location') add(c.url, c.title, c.cited_text);
    }
  }
  return [...out.values()];
}

/** Text of the final answer: the text blocks after the last server tool block. */
export function finalText(content: Anthropic.ContentBlock[]): string {
  let last = -1;
  content.forEach((b, i) => { if (b.type === 'server_tool_use' || b.type === 'web_search_tool_result') last = i; });
  return content.slice(last + 1).filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('').trim();
}

export async function research(opts: { system: string; prompt: string; maxTokens?: number; create?: CreateMessage }): Promise<ResearchResult | null> {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key && !opts.create) return null;
  const create = opts.create ?? defaultCreate(key!);
  const model = process.env.WEFT_MODEL?.trim() || DEFAULT_MODEL;
  const tools: Anthropic.ToolUnion[] = [{ type: 'web_search_20260209', name: 'web_search', max_uses: MAX_SEARCHES }];
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: opts.prompt }];
  const base = { model, max_tokens: opts.maxTokens ?? 8000, system: opts.system, tools };
  const seen = new Map<string, SeenSource>();
  try {
    let response: Anthropic.Message | null = null;
    let useEffort = true;
    for (let turn = 0; turn <= MAX_CONTINUATIONS; turn++) {
      try {
        response = await create(useEffort ? { ...base, messages, output_config: { effort: 'low' } } : { ...base, messages });
      } catch (err) {
        // Older models (set through WEFT_MODEL) reject the effort setting; retry once without it.
        if (!useEffort || !(err instanceof Anthropic.BadRequestError)) throw err;
        useEffort = false;
        response = await create({ ...base, messages });
      }
      for (const s of sourcesSeen(response.content)) seen.set(s.url, { ...seen.get(s.url), ...s });
      if (response.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: response.content });
    }
    if (!response || response.stop_reason === 'refusal' || response.stop_reason === 'pause_turn') return null;
    const text = finalText(response.content);
    return text ? { text, seen: [...seen.values()] } : null;
  } catch (err) {
    const status = err instanceof Anthropic.APIError ? ` ${err.status ?? ''}` : '';
    console.warn(`[weft advertisers] research failed: ${err instanceof Error ? err.name : 'unknown error'}${status}`);
    return null;
  }
}
