import { describe, expect, it } from 'vitest';
import { LIMITS, MAX_SIGNAL_COUNT, UploadError, sanitizeIgSignals, sanitizeIgTopics, sanitizeUpload } from '../validate';

const base = () => ({
  version: 1,
  uploader: { name: ' Test Person ', linkedin: 'https://www.linkedin.com/in/Test-Person/', instagram: '@Test.Person', email: 'me@example.com' },
  consent: { acceptedAt: '2026-12-05T10:00:00.000Z', shareContactsInWeb: true },
  linkedin: {
    connections: [
      { slug: 'ali-k', firstName: 'Ali', lastName: 'K', company: 'Shopify', position: 'Designer', connectedOn: '2023-04-02', email: 'ali@example.com', emailAddress: 'x@y.co' },
      { slug: 'ali-k', firstName: 'Dup', lastName: 'Row' },
      { firstName: 'No', lastName: 'Slug' },
      { slug: 'sara-b', firstName: 'Sara', lastName: 'B', position: 'reach me at sara@corp.com', connectedOn: 'yesterday' },
    ],
    positions: [{ company: 'Acme', title: 'Engineer', start: '2022-01' }],
    education: [{ school: 'University of Toronto', degree: 'BSc', fieldOfStudy: 'Math' }],
    skills: ['TypeScript', 'TypeScript', ''],
  },
  instagram: { followers: [{ username: 'Jane.Doe', at: '2024-01-01T00:00:00.000Z' }], following: [{ username: '@jane.doe' }, { username: 'bad name' }] },
  niches: ['Fintech'],
  stats: { rowsSeen: 9, rowsDropped: 1 },
  phone: '+1 555 0100',
});

describe('sanitizeUpload', () => {
  it('normalises identities and keeps only whitelisted fields', () => {
    const clean = sanitizeUpload(base());
    expect(clean.uploader).toEqual({ name: 'Test Person', linkedin: 'test-person', instagram: 'test.person' });
    expect(JSON.stringify(clean)).not.toMatch(/@|email|phone/i);
    expect(clean.linkedin!.connections.map((c) => c.slug)).toEqual(['ali-k', 'sara-b']);
    expect(clean.linkedin!.connections[1].connectedOn).toBeUndefined();
    expect(clean.linkedin!.skills).toEqual(['TypeScript']);
    expect(clean.instagram).toEqual({ followers: [{ username: 'jane.doe', at: '2024-01-01T00:00:00.000Z' }], following: [{ username: 'jane.doe' }] });
    expect(clean.stats.rowsDropped).toBe(4); // 1 reported + duplicate + no slug + bad handle
  });

  it('rejects a wrong version, missing consent and a missing identity', () => {
    expect(() => sanitizeUpload({ ...base(), version: 2 })).toThrow(UploadError);
    expect(() => sanitizeUpload({ ...base(), consent: { acceptedAt: 'x', shareContactsInWeb: false } })).toThrow(/consent/i);
    expect(() => sanitizeUpload({ ...base(), uploader: { name: 'Nobody' } })).toThrow(/LinkedIn profile URL or your Instagram handle/);
    expect(() => sanitizeUpload('nope')).toThrow(UploadError);
    expect(() => sanitizeUpload({ ...base(), linkedin: undefined, instagram: undefined })).toThrow(UploadError);
  });

  it('caps row counts with a 413', () => {
    const big = base();
    big.linkedin.connections = Array.from({ length: LIMITS.connections + 1 }, (_, i) => ({ slug: `p-${i}`, firstName: 'P', lastName: String(i) }));
    try { sanitizeUpload(big); expect.unreachable(); } catch (err) {
      expect(err).toBeInstanceOf(UploadError);
      expect((err as UploadError).status).toBe(413);
    }
  });

  it('accepts an Instagram-only upload', () => {
    const b = base();
    const clean = sanitizeUpload({ ...b, uploader: { name: '', instagram: 'only.ig' }, linkedin: undefined });
    expect(clean.uploader).toEqual({ name: 'only.ig', instagram: 'only.ig' });
    expect(clean.linkedin).toBeUndefined();
  });
});

describe('instagram signals and topics', () => {
  const withIg = (instagram: Record<string, unknown>) => sanitizeUpload({
    ...base(), linkedin: undefined,
    instagram: { followers: [{ username: 'jane.doe' }], following: [], ...instagram },
  });

  it('normalizes usernames, clamps counts, keeps ISO dates and drops everything else', () => {
    const clean = withIg({
      signals: {
        '@Jane.Doe': { dmSent: 3.7, dmReceived: 2, lastDmAt: '2026-11-02', text: 'TOPSECRET hi', reactions: ['x'] },
        'jane.doe': { dmSent: 99 }, // duplicate after normalizing: first wins
        'https://www.instagram.com/Lena.Films/': { likesGiven: 1e9, storyLikes: -2, commentsGiven: '4', lastDmAt: 'yesterday' },
        'bad name': { dmSent: 1 },
        'test.person': { dmSent: 5 }, // the uploader's own handle
        'empty.one': { dmSent: 0, link: 'https://x.y' },
        'not.obj': 'Lena Park',
      },
      topics: ['  Design ', 'design', 'Film', '', 7, 'https://spam.example', 'x'.repeat(61), 'mail me@example.com'],
      displayName: 'Lena Park',
    });
    expect(clean.instagram!.signals).toEqual({
      'jane.doe': { dmSent: 3, dmReceived: 2, lastDmAt: '2026-11-02' },
      'lena.films': { likesGiven: MAX_SIGNAL_COUNT },
    });
    expect(clean.instagram!.topics).toEqual(['Design', 'Film', 'mail']);
    expect(JSON.stringify(clean)).not.toMatch(/TOPSECRET|reactions|Lena Park|https?:|displayName/);
  });

  it('caps the number of entries instead of rejecting', () => {
    const many = Object.fromEntries(Array.from({ length: LIMITS.igSignals + 50 }, (_, i) => [`acct.${i}`, { likesGiven: 1 }]));
    expect(Object.keys(sanitizeIgSignals(many)!)).toHaveLength(LIMITS.igSignals);
    const topics = Array.from({ length: LIMITS.igTopics + 10 }, (_, i) => `Topic ${i}`);
    expect(sanitizeIgTopics(topics)).toHaveLength(LIMITS.igTopics);
  });

  it('leaves signals and topics out when nothing valid is sent', () => {
    const clean = withIg({ signals: 'nope', topics: { a: 1 } });
    expect(clean.instagram).toEqual({ followers: [{ username: 'jane.doe' }], following: [] });
    expect(sanitizeIgSignals([])).toBeUndefined();
    expect(sanitizeIgTopics([])).toBeUndefined();
  });
});

describe('sanitizeUpload edge cases', () => {
  it('reads an Instagram handle typed as an instagram.com/_u/ link', async () => {
    const { igUsername } = await import('../../normalize');
    expect(igUsername('https://www.instagram.com/_u/Jordan.Avery/')).toBe('jordan.avery');
    const clean = sanitizeUpload({ ...base(), uploader: { name: 'J', instagram: 'https://www.instagram.com/_u/jordan.avery' } });
    expect(clean.uploader.instagram).toBe('jordan.avery');
  });

  it('drops phone numbers from free text, like the browser parser does', () => {
    const b = base();
    b.linkedin.connections[0].position = 'Call me 416-555-0199';
    b.uploader.name = 'Test Person +1 (416) 555 0199';
    const clean = sanitizeUpload(b);
    expect(clean.linkedin!.connections[0].position).toBe('Call me');
    expect(clean.uploader.name).toBe('Test Person');
    expect(clean.linkedin!.positions[0].start).toBe('2022-01');
    expect(clean.consent.acceptedAt).toBe('2026-12-05T10:00:00.000Z');
  });
});
