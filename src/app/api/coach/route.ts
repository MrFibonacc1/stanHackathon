// POST /api/coach (body: CoachRequest) -> CoachResult
// AI answer grounded in the viewer's web when a key is configured; a rule-based answer otherwise.
import { aiEnabled, generateText } from '@/lib/ai';
import {
  MAX_QUESTION_CHARS, cleanHistory, coachContextFor, coachSuggestions, coachSystem, coachTopic, companySearchTerms,
  matchCompany, ruleBasedCoach, type CoachData,
} from '@/lib/ai/coach';
import type { CoachResult, CompanySummary } from '@/lib/api-client';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

const MAX_BODY = 32 * 1024;

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, MAX_BODY);
    if (text === null) return fail('That request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail('Body must be a JSON object.', 400);
    const b = body as Record<string, unknown>;

    const question = typeof b.question === 'string' ? b.question.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
    if (!question) return fail('Ask a question first.', 400);
    if (question.length > MAX_QUESTION_CHARS) return fail(`Keep the question under ${MAX_QUESTION_CHARS} characters.`, 400);
    if (b.history !== undefined && b.history !== null && !Array.isArray(b.history)) return fail('"history" must be a list.', 400);
    const history = cleanHistory(b.history);

    const store = getStore();
    const viewerId = await store.resolveViewer(typeof b.viewer === 'string' ? parseId(b.viewer) : undefined);
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);

    const [gaps, outreach, top] = await Promise.all([store.gaps(viewerId), store.outreach(viewerId, 12), store.companies(viewerId, undefined, 50)]);
    // Spot a company name in the question: first among the viewer's top companies, then by searching each capitalised term.
    const companies: CompanySummary[] = [...top];
    let hit = matchCompany(question, companies);
    if (!hit) {
      for (const term of companySearchTerms(question)) {
        const found = await store.companies(viewerId, term, 5);
        hit = matchCompany(question, found);
        if (hit) break;
      }
    }
    const data: CoachData = { gaps, outreach, companies, company: hit ? await store.companyReach(viewerId, hit.hubId) : null };

    if (aiEnabled()) {
      const context = coachContextFor(await store.coachContext(viewerId), data);
      const ai = await generateText({ system: coachSystem(context), prompt: question, history, maxTokens: 500 });
      if (ai) return json<CoachResult>({ text: ai, source: 'ai', suggestions: coachSuggestions(data, coachTopic(question, data)) });
    }
    const answer = ruleBasedCoach(question, data);
    return json<CoachResult>({ text: answer.text, source: 'template', suggestions: answer.suggestions });
  } catch (err) {
    return failFrom(err);
  }
}
