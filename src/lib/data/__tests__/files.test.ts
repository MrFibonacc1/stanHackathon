import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dataDir, flushData, mirrorEnabled, mirrorRemove, mirrorWrite, syncData } from '../files';

describe('data mirror without Supabase', () => {
  let dir: string;
  const saved = { ...process.env };
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-mirror-'));
    process.env.WEFT_DATA_DIR = dir;
    delete process.env.SUPABASE_SECRET_KEY;
  });
  afterEach(() => {
    process.env = { ...saved };
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it('is a no-op: files stay local and nothing throws', async () => {
    expect(mirrorEnabled()).toBe(false);
    expect(dataDir()).toBe(path.resolve(dir));
    const f = path.join(dir, 'campaigns.json');
    fs.writeFileSync(f, '{}');
    mirrorWrite(f);
    mirrorRemove(f);
    await syncData();
    await flushData();
    expect(fs.readFileSync(f, 'utf8')).toBe('{}');
  });
});
