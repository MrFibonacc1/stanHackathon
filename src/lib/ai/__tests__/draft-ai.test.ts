import { describe, expect, it } from 'vitest';
import { acceptAiDraft, type DraftFacts } from '../draft';

const facts = (kind: DraftFacts['kind']): DraftFacts => ({
  kind,
  viewer: { id: 'li:v', name: 'Viv Viewer', first: 'Viv' },
  target: { id: 'li:g', name: 'Gus Game', first: 'Gus' },
  ...(kind === 'intro_request' ? { introducer: { id: 'li:f', name: 'Fay Friend', first: 'Fay' } } : {}),
  shared: {},
});

describe('acceptAiDraft', () => {
  it('keeps a normal draft addressed to the right person', () => {
    expect(acceptAiDraft('Hi Fay, could you introduce me to Gus?\n\nThanks,\nViv', facts('intro_request'))).toMatch(/^Hi Fay/);
    expect(acceptAiDraft('Hi Gus, we connected back in 2020 - 2021.\n\nBest,\nViv', facts('reconnect'))).toMatch(/^Hi Gus/);
  });

  it('rejects placeholders, contact details and links', () => {
    expect(acceptAiDraft('Hi [Name], I would love to chat. Viv', facts('direct'))).toBeNull();
    expect(acceptAiDraft('Hi Gus, email me at viv@example.com. Viv', facts('direct'))).toBeNull();
    expect(acceptAiDraft('Hi Gus, call me on +1 (416) 555-0199. Viv', facts('direct'))).toBeNull();
    expect(acceptAiDraft('Hi Gus, see https://evil.example. Viv', facts('direct'))).toBeNull();
  });

  it('rejects a reply that is not the requested message (e.g. steered by the goal)', () => {
    expect(acceptAiDraft('Sure! Here is a poem about the sea.', facts('direct'))).toBeNull();
    expect(acceptAiDraft('Hi Gus, can you introduce me?', facts('intro_request'))).toBeNull(); // goes to Fay
    expect(acceptAiDraft(null, facts('direct'))).toBeNull();
    expect(acceptAiDraft('   ', facts('direct'))).toBeNull();
  });
});
