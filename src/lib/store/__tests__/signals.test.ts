// Interaction signals: only counts, flags, the invitedBy enum and one ISO date survive sanitising.
import { describe, expect, it } from 'vitest';
import { MAX_SIGNAL_COUNT, sanitizeSignals, sanitizeUpload } from '../validate';

const SECRET = 'see you at the offsite on friday';
const withSignals = (signals: unknown, extra: Record<string, unknown> = {}) => ({
  version: 1,
  uploader: { name: 'Test Person', linkedin: 'test-person' },
  consent: { acceptedAt: '2026-12-05T10:00:00.000Z', shareContactsInWeb: true },
  linkedin: {
    connections: [{ slug: 'ali-k', firstName: 'Ali', lastName: 'K', connectedOn: '2023-04-02', signals, ...extra }],
    positions: [], education: [], skills: [],
  },
  stats: { rowsSeen: 1, rowsDropped: 0 },
});
const clean = (signals: unknown, extra?: Record<string, unknown>) => sanitizeUpload(withSignals(signals, extra)).linkedin!.connections[0];

describe('signal sanitising', () => {
  it('keeps valid counts, flags, enum and date', () => {
    const signals = {
      messagesSent: 12, messagesReceived: 0, lastMessageAt: '2026-11-28', endorsementsReceived: 3, endorsementsGiven: 1,
      recommendationReceived: true, recommendationGiven: false, invitedBy: 'them',
    };
    expect(clean(signals).signals).toEqual(signals);
  });

  it('clamps, floors and drops bad numbers', () => {
    expect(sanitizeSignals({ messagesSent: 5_000_000, messagesReceived: 7.9, endorsementsReceived: -2, endorsementsGiven: Number.NaN }))
      .toEqual({ messagesSent: MAX_SIGNAL_COUNT, messagesReceived: 7 });
    expect(sanitizeSignals({ messagesSent: '12', messagesReceived: Infinity, endorsementsGiven: null })).toBeUndefined();
  });

  it('drops wrong types and unknown enum values', () => {
    expect(sanitizeSignals({ recommendationReceived: 'yes', recommendationGiven: 1, invitedBy: 'someone', lastMessageAt: 'last tuesday' })).toBeUndefined();
    expect(sanitizeSignals({ lastMessageAt: 20261128, invitedBy: 'me' })).toEqual({ invitedBy: 'me' });
    expect(sanitizeSignals({ lastMessageAt: '2026-11-28T09:30:00Z' })).toEqual({ lastMessageAt: '2026-11-28T09:30:00Z' });
    for (const junk of [null, 'text', 42, [], [{ messagesSent: 1 }]]) expect(sanitizeSignals(junk)).toBeUndefined();
  });

  it('strips injected text fields, inside signals and on the row', () => {
    const row = clean(
      {
        messagesSent: 4, lastMessage: SECRET, content: SECRET, subject: SECRET, conversationId: 'conv-8841', messages: [{ text: SECRET }],
        lastMessageAt: `2026-11-28 ${SECRET}`, invitedBy: SECRET, messagesReceived: SECRET, recommendationGiven: SECRET, text: { body: SECRET },
      },
      { messages: [SECRET], lastMessageText: SECRET, note: SECRET, conversation: { id: 'conv-8841', subject: SECRET } },
    );
    expect(row.signals).toEqual({ messagesSent: 4 });
    expect(Object.keys(row).sort()).toEqual(['connectedOn', 'firstName', 'lastName', 'signals', 'slug']);
    const stored = JSON.stringify(sanitizeUpload(withSignals({ messagesSent: 4, content: SECRET }, { body: SECRET })));
    expect(stored).not.toContain('offsite');
    expect(stored).not.toContain('conv-8841');
    expect(JSON.stringify(row)).not.toMatch(/offsite|conv-8841|subject|content/);
  });

  it('omits signals entirely when nothing valid is left, and rows without signals stay as before', () => {
    expect(clean({ content: SECRET })).not.toHaveProperty('signals');
    expect(clean(undefined)).toEqual({ slug: 'ali-k', firstName: 'Ali', lastName: 'K', connectedOn: '2023-04-02' });
  });
});
