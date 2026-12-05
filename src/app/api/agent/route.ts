// POST /api/agent (body: AgentRequest) -> text/event-stream of AgentEvent ("data: <json>\n\n").
// Claude with tools over the viewer's web when ANTHROPIC_API_KEY is set; a keyword search otherwise.
import { connection } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { aiEnabled } from '@/lib/ai';
import { cleanAgentMessages, lastUserText, runAgent } from '@/lib/ai/agent/run';
import { AGENT_MAX_CHARS, type AgentEvent } from '@/lib/api-client';
import { getStore } from '@/lib/store';
import { fail, parseId, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

const MAX_BODY = 64 * 1024;

export async function POST(request: Request) {
  await syncData();
  await connection();
  const text = await readBodyCapped(request, MAX_BODY);
  if (text === null) return fail('That conversation is too long.', 413);
  let body: unknown;
  try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail('Body must be a JSON object.', 400);
  const b = body as Record<string, unknown>;

  const messages = cleanAgentMessages(b.messages);
  if (!messages) return fail('Send at least one message, ending with yours.', 400);
  // Check what the user just typed, not the merged last turn (an earlier unanswered question merges into it).
  if (lastUserText(b.messages).length > AGENT_MAX_CHARS) return fail(`Keep your message under ${AGENT_MAX_CHARS} characters.`, 400);

  const store = getStore();
  const viewerId = await store.resolveViewer(typeof b.viewer === 'string' ? parseId(b.viewer) : undefined);
  if (!viewerId) return fail('There is no web to search yet.', 404);
  const index = await store.getIndex();

  const encoder = new TextEncoder();
  const abort = new AbortController();
  request.signal.addEventListener('abort', () => abort.abort());

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const emit = (e: AgentEvent) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`)); } catch { closed = true; }
      };
      try {
        await runAgent(index, viewerId, messages, emit, {
          ai: aiEnabled(),
          signal: abort.signal,
          onAiError: (err) => {
            const status = err instanceof Anthropic.APIError ? ` ${err.status ?? ''}` : '';
            console.warn(`[weft agent] AI failed, answering in basic mode: ${err instanceof Error ? err.name : 'unknown error'}${status}`);
          },
        });
      } catch (err) {
        if (!abort.signal.aborted) {
          const status = err instanceof Anthropic.APIError ? ` ${err.status ?? ''}` : '';
          console.warn(`[weft agent] failed: ${err instanceof Error ? err.name : 'unknown error'}${status}`);
          emit({ type: 'error', message: err instanceof Anthropic.RateLimitError ? 'The AI is busy right now. Try again in a moment.' : 'Something went wrong while answering. Please try again.' });
        }
      } finally {
        closed = true;
        try { controller.close(); } catch { /* already closed */ }
      }
    },
    cancel() { abort.abort(); },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}
