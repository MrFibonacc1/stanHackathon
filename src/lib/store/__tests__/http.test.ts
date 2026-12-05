// Regression: in `next dev` a hot reload leaves an older store instance (and older error classes)
// on globalThis; a demo-persona 409 used to come back as a 500.
import { describe, expect, it } from 'vitest';
import { getStore } from '../index';
import { failFrom } from '../http';

describe('failFrom', () => {
  it('keeps the status of a StoreError / UploadError from an older copy of the module', async () => {
    class StoreError extends Error {
      constructor(message: string, public status = 400) { super(message); this.name = 'StoreError'; }
    }
    const res = failFrom(new StoreError('That profile belongs to a demo persona and cannot be replaced', 409));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'That profile belongs to a demo persona and cannot be replaced' });
  });

  it('still hides unknown errors behind a generic 500', async () => {
    const quiet = console.error;
    console.error = () => {};
    try {
      const odd = Object.assign(new Error('ENOENT /secret/path'), { name: 'StoreError', status: 500 });
      for (const err of [new Error('ENOENT /secret/path'), odd, 'boom']) {
        const res = failFrom(err);
        expect(res.status).toBe(500);
        expect(JSON.stringify(await res.json())).not.toContain('secret');
      }
    } finally {
      console.error = quiet;
    }
  });
});

describe('getStore', () => {
  it('replaces a stale instance left on globalThis by an older module copy', () => {
    const g = globalThis as unknown as Record<symbol, unknown>;
    const key = Symbol.for('weft.store.instance');
    const before = g[key];
    g[key] = { stale: true };
    try {
      const store = getStore();
      expect(typeof store.saveUpload).toBe('function');
      expect(getStore()).toBe(store);
    } finally {
      g[key] = before;
    }
  });
});

describe('fileNameFor', async () => {
  const { fileNameFor } = await import('../index');
  it('keeps short ids readable and never maps two long ids to one file', () => {
    expect(fileNameFor('li:jordan-avery')).toBe('li%3Ajordan-avery.json');
    const long = 'é'.repeat(60);
    const a = fileNameFor(`li:${long}-a`), b = fileNameFor(`li:${long}-b`);
    expect(a).not.toBe(b);
    for (const f of [a, b]) {
      expect(Buffer.byteLength(f)).toBeLessThan(255);
      expect(f).not.toMatch(/[/\\]/);
    }
  });
});
