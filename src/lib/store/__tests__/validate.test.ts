import { describe, expect, it } from 'vitest';
import { LIMITS, UploadError, sanitizeUpload } from '../validate';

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
