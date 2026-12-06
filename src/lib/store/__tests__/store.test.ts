// Save / replace / delete round trip in a temp directory, plus the engine end-to-end check on the seed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ParsedUpload } from '../../types';
import { StoreError, getStore, sanitizeUpload } from '../index';

/** Demo personas in seed/ (the original eight plus extra demo creators). */
const SEED_COUNT = fs.readdirSync(path.join(process.cwd(), 'seed')).filter((f) => f.endsWith('.json')).length;

const MAYA = 'li:maya-chen-to';
let tmp: string;

const upload = (extra: string[] = []): ParsedUpload => sanitizeUpload({
  version: 1,
  uploader: { name: 'Temp Tester', linkedin: 'temp-tester-zz', headline: 'Testing' },
  consent: { acceptedAt: '2026-12-05T10:00:00.000Z', shareContactsInWeb: true },
  linkedin: {
    connections: [
      { slug: 'maya-chen-to', firstName: 'Maya', lastName: 'Chen', company: 'Shopify', position: 'Senior Software Engineer', connectedOn: '2026-01-10' },
      { slug: 'someone-new-zz', firstName: 'Someone', lastName: 'New', company: 'Shopify', position: 'Designer', connectedOn: '2025-05-01' },
      ...extra.map((slug) => ({ slug, firstName: 'Extra', lastName: 'Person', connectedOn: '2024-01-01' })),
    ],
    positions: [{ company: 'Shopify', title: 'Software Engineer', start: '2024-01' }],
    education: [], skills: [],
  },
  stats: { rowsSeen: 2, rowsDropped: 0 },
});
const uploadFiles = () => { try { return fs.readdirSync(path.join(tmp, 'uploads')).sort(); } catch { return []; } };

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-store-'));
  process.env.WEFT_DATA_DIR = tmp; // seed dir stays the real seed/
});
afterAll(() => {
  delete process.env.WEFT_DATA_DIR;
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('store on the seed', () => {
  it('lists the eight seed personas, Maya first', async () => {
    const list = await getStore().listUploaders();
    expect(list).toHaveLength(SEED_COUNT);
    expect(list[0]).toMatchObject({ id: MAYA, name: 'Maya Chen', isSeed: true });
    expect(list.every((u) => u.isSeed)).toBe(true);
  });

  it('falls back to Maya for a missing or unknown viewer and resolves an Instagram alias', async () => {
    const store = getStore();
    expect(await store.resolveViewer(undefined)).toBe(MAYA);
    expect(await store.resolveViewer('li:nobody-at-all')).toBe(MAYA);
    expect(await store.resolveViewer('li:omar-haddad')).toBe('li:omar-haddad');
    expect(await store.resolveViewer('ig:priya.draws')).toBe('li:priya-nair-design');
  });

  it('gives Maya a web with people at hops 1, 2 and 3', async () => {
    const g = await getStore().getGraphFor(MAYA, { web: 'direct', maxHops: 3 });
    expect(g.viewerId).toBe(MAYA);
    const hops = new Set(g.nodes.filter((n) => n.kind === 'person').map((n) => n.hop));
    expect(hops.has(0)).toBe(true);
    expect(hops.has(1)).toBe(true);
    expect(hops.has(2)).toBe(true);
    expect(hops.has(3)).toBe(true);
    expect(g.stats.reachable[1]).toBeGreaterThan(80);
    expect(g.stats.reachable[3]).toBeGreaterThan(0);
    const ids = new Set(g.nodes.map((n) => n.id));
    for (const l of g.links) { expect(ids.has(String(l.source))).toBe(true); expect(ids.has(String(l.target))).toBe(true); }
  });

  it('reproduces the forced hop structure through the engine', async () => {
    const store = getStore();
    expect((await store.getHops(MAYA, 'li:priya-nair-design')).perWeb.direct).toBe(1);
    expect((await store.getHops(MAYA, 'li:omar-haddad')).perWeb.direct).toBe(2);
    expect((await store.getHops(MAYA, 'li:sofia-rossi-mktg')).perWeb.direct).toBe(3);
    const viaOmar = await store.getPath(MAYA, 'li:sofia-rossi-mktg', 'direct');
    expect(viaOmar.found).toBe(true);
    expect(viaOmar.people.map((p) => p.id)).toContain('li:omar-haddad');
    const zoe = await store.getHops(MAYA, 'li:zoe-tremblay-uw');
    expect(zoe.social).toBeNull();
    expect(zoe.perWeb.school).toBe(1);
    expect(zoe.perWeb.degree).toBe(1);
    const lena = await store.getHops(MAYA, 'li:lena-park-films');
    expect(lena.perWeb.following).toBe(1);
    expect(lena.perWeb.followers).toBe(1);
  });

  it('returns a person detail where shortest and warmest differ', async () => {
    const store = getStore();
    const priya = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'seed', '02-priya-nair.json'), 'utf8')) as ParsedUpload;
    const target = priya.linkedin!.connections.find((c) => c.connectedOn === '2026-09-18' && c.company === 'Shopify')!;
    const detail = await store.getPersonDetail(MAYA, `li:${target.slug}`, 'all');
    expect(detail).not.toBeNull();
    expect(detail!.path.found).toBe(true);
    expect(detail!.path.hops).toBe(2);
    expect(detail!.path.people.map((p) => p.id)).toContain('li:priya-nair-design');
    expect(detail!.shortest?.hops).toBe(1);
    expect(detail!.introducers[0]?.introducer.id).toBe('li:priya-nair-design');
    expect(await store.getPersonDetail(MAYA, 'li:nobody-at-all', 'all')).toBeNull();
  });

  it('serves people search and niche closeness', async () => {
    const store = getStore();
    const people = await store.listPeople(MAYA, { search: 'omar', limit: 5 });
    expect(people.people.some((p) => p.id === 'li:omar-haddad')).toBe(true);
    const niches = await store.niches(MAYA);
    expect(niches.length).toBeGreaterThan(0);
  });
});

describe('save / replace / delete', () => {
  let token = '';
  const ID = 'li:temp-tester-zz';

  it('saves an upload and rebuilds the web', async () => {
    const store = getStore();
    const before = await store.version();
    const res = await store.saveUpload(upload());
    token = res.deleteToken;
    expect(res.uploaderId).toBe(ID);
    expect(res.deleteToken.length).toBeGreaterThan(15);
    expect(res.version).toBeGreaterThan(before);
    expect(uploadFiles()).toEqual(['li%3Atemp-tester-zz.json']);
    const list = await store.listUploaders();
    expect(list).toHaveLength(SEED_COUNT + 1);
    expect(list[SEED_COUNT]).toMatchObject({ id: ID, name: 'Temp Tester', isSeed: false });
    expect(list[0].id).toBe(MAYA);
    expect((await store.getHops(ID, MAYA)).perWeb.direct).toBe(1);
    expect(await store.getPerson('li:someone-new-zz')).not.toBeNull();
  });

  it('replaces the file when the same uploader uploads again', async () => {
    const store = getStore();
    // someone without the current token cannot replace it
    await expect(store.saveUpload(upload(['another-new-zz']))).rejects.toMatchObject({ status: 409 });
    await expect(store.saveUpload(upload(['another-new-zz']), 'wrong-token')).rejects.toMatchObject({ status: 409 });
    const res = await store.saveUpload(upload(['another-new-zz']), token);
    expect(res.uploaderId).toBe(ID);
    expect(res.deleteToken).not.toBe(token);
    expect(uploadFiles()).toEqual(['li%3Atemp-tester-zz.json']);
    expect(fs.readdirSync(path.join(tmp, 'uploads')).some((f) => f.endsWith('.tmp'))).toBe(false);
    expect(await store.listUploaders()).toHaveLength(SEED_COUNT + 1);
    expect(await store.getPerson('li:another-new-zz')).not.toBeNull();
    // the old token no longer works
    expect(await store.deleteUpload(ID, token)).toBe(false);
    token = res.deleteToken;
  });

  it('refuses to replace or delete a seed persona', async () => {
    const store = getStore();
    const fake = sanitizeUpload({ ...upload(), uploader: { name: 'Fake Maya', linkedin: 'maya-chen-to' } });
    await expect(store.saveUpload(fake)).rejects.toBeInstanceOf(StoreError);
    expect(await store.deleteUpload(MAYA, '')).toBe(false);
    expect(await store.deleteUpload(MAYA, 'anything')).toBe(false);
    expect(await store.listUploaders()).toHaveLength(SEED_COUNT + 1);
  });

  it('checks the delete token', async () => {
    const store = getStore();
    expect(await store.deleteUpload(ID, 'wrong-token')).toBe(false);
    expect(await store.deleteUpload(ID, '')).toBe(false);
    expect(await store.deleteUpload('li:unknown-person', token)).toBe(false);
    expect(uploadFiles()).toHaveLength(1);
  });

  it('deletes with the right token; people only they attested disappear', async () => {
    const store = getStore();
    const before = await store.version();
    expect(await store.deleteUpload(ID, token)).toBe(true);
    expect(uploadFiles()).toEqual([]);
    expect(await store.version()).toBeGreaterThan(before);
    expect(await store.listUploaders()).toHaveLength(SEED_COUNT);
    expect(await store.getPerson('li:someone-new-zz')).toBeNull();
    expect(await store.deleteUpload(ID, token)).toBe(false);
  });
});
