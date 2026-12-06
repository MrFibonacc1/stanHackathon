import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { coverHeadline, coverPrompt, generateCover, isOurCoverUrl, sniffImage, storeCover } from '../index';
import { POST as uploadRoute } from '@/app/api/covers/route';
import { validateNewCampaign } from '../../campaigns/store';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const saved = { ...process.env };
let tmp: string;
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-covers-'));
  process.env.WEFT_DATA_DIR = tmp;
  delete process.env.SUPABASE_SECRET_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
});
afterAll(() => { process.env = { ...saved }; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('cover images', () => {
  it('recognises real JPG/PNG/WebP bytes and refuses anything else', () => {
    expect(sniffImage(PNG)?.mime).toBe('image/png');
    expect(sniffImage(JPG)?.mime).toBe('image/jpeg');
    expect(sniffImage(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))?.mime).toBe('image/webp');
    expect(sniffImage(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
  });
  it('stores locally without Supabase and only accepts our own URLs as covers', async () => {
    const { url } = await storeCover(PNG, 'upload');
    expect(url).toMatch(/^\/api\/covers\/upload-\d{4}-\d{2}-\d{2}-[a-f0-9]{18}\.png$/);
    expect(isOurCoverUrl(url)).toBe(true);
    expect(isOurCoverUrl('https://evil.example.com/x.png')).toBe(false);
    await expect(storeCover(new TextEncoder().encode('not an image'), 'upload')).rejects.toMatchObject({ status: 415 });
    await expect(storeCover(new Uint8Array(5 * 1024 * 1024 + 1), 'upload')).rejects.toMatchObject({ status: 413 });
  });
  it('upload route: needs who is uploading, then stores the file', async () => {
    const form = () => { const f = new FormData(); f.append('file', new Blob([PNG], { type: 'image/png' }), 'a.png'); return f; };
    const anon = await uploadRoute(new Request('http://x/api/covers', { method: 'POST', body: form() }));
    expect(anon.status).toBe(401);
    const f = form(); f.append('advertiserId', 'adv:lanternfish');
    const ok = await uploadRoute(new Request('http://x/api/covers', { method: 'POST', body: f }));
    expect(ok.status).toBe(201);
    expect((await ok.json()).url).toMatch(/^\/api\/covers\//);
  });
  it('AI: clear 503 without a key; with a key it stores the returned image', async () => {
    await expect(generateCover({ title: 'Speedrun our new puzzle game' })).rejects.toMatchObject({ status: 503 });
    process.env.OPENAI_API_KEY = 'test';
    const fake = (async (_u: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.prompt).toContain('Creator campaign');
      expect(body.prompt).toContain('No logos');
      return new Response(JSON.stringify({ data: [{ b64_json: Buffer.from(JPG).toString('base64') }] }), { status: 200 });
    }) as typeof fetch;
    const r = await generateCover({ title: 'Speedrun our new puzzle game', category: 'gaming', style: '3d' }, fake);
    expect(r.url).toMatch(/\/api\/covers\/ai-.*\.jpg$/);
    delete process.env.OPENAI_API_KEY;
    expect(() => coverPrompt({ title: '', brief: '' })).toThrow();
  });
  it('uses Gemini when its key is set (16:9 image from inline data)', async () => {
    process.env.GEMINI_API_KEY = 'g-test';
    const fake = (async (u: RequestInfo | URL, init?: RequestInit) => {
      expect(String(u)).toContain('generativelanguage.googleapis.com');
      const body = JSON.parse(String(init?.body));
      expect(body.generationConfig.responseModalities).toEqual(['IMAGE']);
      expect(body.generationConfig.imageConfig.aspectRatio).toBe('16:9');
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: Buffer.from(PNG).toString('base64') } }] } }] }), { status: 200 });
    }) as typeof fetch;
    const r = await generateCover({ title: 'Hide in plain sight', category: 'gaming' }, fake);
    expect(r.url).toMatch(/\/api\/covers\/ai-.*\.png$/);
    delete process.env.GEMINI_API_KEY;
  });
  it('the banner headline is the campaign title, at most 6 words', () => {
    expect(coverHeadline('Hide and seek game campaign')).toBe('Hide and seek game campaign');
    expect(coverHeadline('Hide in plain sight with your friends this winter break')).toBe('Hide in plain sight');
    expect(coverPrompt({ title: 'Hide and seek game campaign', brief: 'Paint yourself to blend in.' })).toContain('"Hide and seek game campaign"');
  });
  it('a campaign cover must be one of our stored images', () => {
    const base = { title: 'Cover test', brand: 'X Co', brief: 'A test brief for covers', category: 'gaming', reward: '$5 per video', introBonus: 'bonus line here' };
    expect(() => validateNewCampaign({ ...base, coverUrl: 'https://evil.example.com/x.png' })).toThrow(/Upload the cover/);
  });
});
