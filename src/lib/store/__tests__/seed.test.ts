// The committed seed files satisfy the forced structure (plain set logic, no engine needed).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkSeed } from '../../../../scripts/seed';
import type { ParsedUpload } from '../../types';

const SEED_DIR = path.join(process.cwd(), 'seed');
const files = fs.readdirSync(SEED_DIR).filter((f) => f.endsWith('.json')).sort();
const all = files.map((f) => JSON.parse(fs.readFileSync(path.join(SEED_DIR, f), 'utf8')) as ParsedUpload);
// The designed structure covers the original eight (01-08); 09+ are extra demo creators for team matching.
const uploads = all.filter((_, i) => /^0[1-8]-/.test(files[i]));

describe('seed files', () => {
  it('has eight personas with the fixed identities, Maya first', () => {
    expect(uploads).toHaveLength(8);
    expect(uploads[0].uploader).toMatchObject({ name: 'Maya Chen', linkedin: 'maya-chen-to', instagram: 'maya.builds' });
    const ids = uploads.map((u) => [u.uploader.linkedin, u.uploader.instagram]);
    expect(ids).toEqual(expect.arrayContaining([
      ['priya-nair-design', 'priya.draws'], ['omar-haddad', 'omarhaddad'], ['daniel-okafor', undefined],
      ['sofia-rossi-mktg', 'sofiarossi.co'], ['lena-park-films', 'lena.films'],
    ]));
  });

  it('satisfies the forced structure from graph-model.md section 9', () => {
    const res = checkSeed(uploads);
    expect(res.failures).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.facts.hopsU1U5).toBe(3);
    expect(Number(res.facts.sharedU1U3)).toBeGreaterThanOrEqual(5);
    expect(String(res.facts.threeMemberCompanies)).toContain('Pocketwise');
  });

  it('extra demo creators (09+) are gaming creators with their own identities', () => {
    const extra = all.filter((_, i) => !/^0[1-8]-/.test(files[i]));
    expect(extra.length).toBeGreaterThanOrEqual(4);
    for (const u of extra) expect(u.uploader.linkedin).toBeTruthy();
  });

  it('carries no e-mail addresses or phone numbers', () => {
    for (const f of files) {
      const text = fs.readFileSync(path.join(SEED_DIR, f), 'utf8');
      expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
      expect(text).not.toMatch(/"(email|phone)[^"]*"\s*:/i);
    }
  });

  it('fails loudly when the structure is broken', () => {
    const broken = structuredClone(uploads);
    const maya = broken.find((u) => u.uploader.linkedin === 'maya-chen-to')!;
    maya.linkedin!.connections = maya.linkedin!.connections.filter((c) => c.slug !== 'priya-nair-design');
    const res = checkSeed(broken);
    expect(res.ok).toBe(false);
    expect(res.failures.join('\n')).toMatch(/U1–U2/);
  });
});
