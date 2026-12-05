// POST /api/draft (body: DraftRequest) -> DraftResult
// Builds the message from real web data only. AI when a key is configured, a template otherwise.
import { aiEnabled, generateText } from '@/lib/ai';
import { acceptAiDraft, buildDraftFacts, draftPrompt, draftTemplate, isDraftKind, MAX_GOAL_CHARS } from '@/lib/ai/draft';
import type { DraftResult } from '@/lib/api-client';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

const MAX_BODY = 4 * 1024;

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, MAX_BODY);
    if (text === null) return fail('That request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail('Body must be a JSON object.', 400);
    const b = body as Record<string, unknown>;
    const id = (v: unknown) => (typeof v === 'string' ? parseId(v) : undefined);

    const target = id(b.target);
    if (!target) return fail('Missing "target".', 400);
    if (b.kind !== undefined && b.kind !== null && !isDraftKind(b.kind)) return fail('Unknown draft kind.', 400);
    if (b.introducer !== undefined && b.introducer !== null && !id(b.introducer)) return fail('"introducer" must be a person id.', 400);
    if (b.goal !== undefined && b.goal !== null && (typeof b.goal !== 'string' || b.goal.length > MAX_GOAL_CHARS * 2)) {
      return fail(`"goal" must be text of at most ${MAX_GOAL_CHARS * 2} characters.`, 400);
    }

    const store = getStore();
    const viewerId = await store.resolveViewer(id(b.viewer));
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);
    const index = await store.getIndex();
    const introducer = id(b.introducer);
    if (introducer && !(await store.getPerson(introducer))) return fail('That introducer is not in the web.', 404);
    const facts = buildDraftFacts(index, viewerId, {
      target, introducer, kind: isDraftKind(b.kind) ? b.kind : undefined, goal: typeof b.goal === 'string' ? b.goal : undefined,
    });
    if (!facts) {
      const person = await store.getPerson(target);
      return person ? fail('You cannot draft a message to yourself.', 400) : fail('That person is not in the web.', 404);
    }

    if (aiEnabled()) {
      const ai = acceptAiDraft(await generateText({ ...draftPrompt(facts), maxTokens: 400 }), facts);
      if (ai) return json<DraftResult>({ text: ai, source: 'ai' });
    }
    return json<DraftResult>({ text: draftTemplate(facts), source: 'template' });
  } catch (err) {
    return failFrom(err);
  }
}
