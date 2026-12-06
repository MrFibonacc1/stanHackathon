// Campaign cover images: uploaded by the brand / poster, or generated with an AI image model.
// Stored in the public Supabase Storage bucket "campaign-covers" (writes only with the server's secret key);
// without Supabase (tests, offline) they go to <data>/covers and are served by GET /api/covers/[file].
// Only JPEG, PNG and WebP up to 5 MB, checked by their real bytes, not the file name.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { dataDir } from '../data/files';
import { adminClient, supabaseAdminConfigured, supabaseUrl } from '../supabase/admin';
import { StoreError } from '../store';

export const COVER_BUCKET = 'campaign-covers';
export const COVER_MAX_BYTES = 5 * 1024 * 1024;

export class CoverError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); }
}

type Kind = { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' };

/** The image type from its first bytes, or null when it is not a JPEG, PNG or WebP. */
export function sniffImage(buf: Uint8Array): Kind | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return { mime: 'image/png', ext: 'png' };
  if (buf.length >= 12 && String.fromCharCode(...buf.slice(0, 4)) === 'RIFF' && String.fromCharCode(...buf.slice(8, 12)) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

export function localCoverDir(): string { return path.join(dataDir(), 'covers'); }

/** Saves image bytes and returns their public URL. */
export async function storeCover(bytes: Uint8Array, prefix: 'upload' | 'ai'): Promise<{ url: string; bytes: number; mime: string }> {
  if (!bytes.length) throw new CoverError('The image is empty.');
  if (bytes.length > COVER_MAX_BYTES) throw new CoverError('The image is too large (at most 5 MB).', 413);
  const kind = sniffImage(bytes);
  if (!kind) throw new CoverError('Use a JPG, PNG or WebP image.', 415);
  const name = `${prefix}-${new Date().toISOString().slice(0, 10)}-${randomBytes(9).toString('hex')}.${kind.ext}`;
  if (supabaseAdminConfigured()) {
    const { error } = await adminClient().storage.from(COVER_BUCKET).upload(name, bytes, { contentType: kind.mime, upsert: false, cacheControl: '31536000' });
    if (error) throw new CoverError(`Could not save the image: ${error.message}`, 502);
    return { url: `${supabaseUrl()}/storage/v1/object/public/${COVER_BUCKET}/${name}`, bytes: bytes.length, mime: kind.mime };
  }
  fs.mkdirSync(localCoverDir(), { recursive: true });
  fs.writeFileSync(path.join(localCoverDir(), name), bytes);
  return { url: `/api/covers/${name}`, bytes: bytes.length, mime: kind.mime };
}

/** Only images we stored may be used as covers (no hot-linking arbitrary sites). */
export function isOurCoverUrl(url: string): boolean {
  if (/^\/api\/covers\/(upload|ai)-\d{4}-\d{2}-\d{2}-[a-f0-9]{18}\.(jpg|png|webp)$/.test(url)) return true;
  const base = supabaseUrl();
  if (!base) return false;
  const prefix = `${base}/storage/v1/object/public/${COVER_BUCKET}/`;
  return url.startsWith(prefix) && /^(upload|ai)-\d{4}-\d{2}-\d{2}-[a-f0-9]{18}\.(jpg|png|webp)$/.test(url.slice(prefix.length));
}

// ---------------------------------------------------------------- AI generation

export const COVER_STYLES = ['photo', 'illustration', '3d', 'minimal', 'bold'] as const;
export type CoverStyle = (typeof COVER_STYLES)[number];
const STYLE_TEXT: Record<CoverStyle, string> = {
  photo: 'a bright, natural editorial photograph',
  illustration: 'a playful flat vector illustration with soft pastel colours',
  '3d': 'a glossy, colourful 3D render with soft studio lighting',
  minimal: 'a clean minimal composition with lots of negative space and one accent colour',
  bold: 'a bold, high-contrast graphic poster style with vivid colours',
};

/** Gemini (GEMINI_API_KEY, the same key as video analysis) first, OpenAI (OPENAI_API_KEY) as a fallback. */
export function imageProvider(): 'openrouter' | 'gemini' | 'openai' | null {
  if (process.env.OPENROUTER_API_KEY?.trim()) return 'openrouter';
  if (process.env.GEMINI_API_KEY?.trim()) return 'gemini';
  if (process.env.OPENAI_API_KEY?.trim()) return 'openai';
  return null;
}
export function imageProviderConfigured(): boolean {
  return imageProvider() !== null;
}

const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** A short headline for the banner: the campaign title, at most 6 words, plain characters only. */
export function coverHeadline(title: string, brief = ''): string {
  const t = (title || brief.split(/[.!?]/)[0] || '').replace(/["“”<>{}\[\]]/g, '').replace(/\s+/g, ' ').trim();
  const words = t.split(' ').filter(Boolean);
  const cut = words.length > 6 ? words.slice(0, 6) : words;
  // Don't end on a filler word ("... with your").
  while (cut.length > 2 && /^(a|an|the|and|or|of|for|to|in|on|with|your|my|our|at|by|from)$/i.test(cut[cut.length - 1])) cut.pop();
  return cut.join(' ').replace(/[,:;\-–—]+$/, '');
}

/**
 * The image prompt: a campaign banner, not product art. A short bold headline (the campaign title) sits on top of
 * a background scene that shows what creators will film. No logos (models draw them badly; never imitate a brand).
 */
export function coverPrompt(input: { title?: unknown; brief?: unknown; category?: unknown; brand?: unknown; style?: unknown }): string {
  const style = (COVER_STYLES as readonly unknown[]).includes(input.style) ? input.style as CoverStyle : 'illustration';
  const title = clip(input.title, 120), brief = clip(input.brief, 600), category = clip(input.category, 40);
  if (title.length < 3 && brief.length < 10) throw new CoverError('Give the campaign a title or a short brief first.');
  const headline = coverHeadline(title, brief);
  return [
    `A wide 16:9 promotional banner for a creator video campaign${category ? ` in ${category}` : ''}.`,
    `Headline text, large, bold and easy to read, spelled exactly: "${headline}". Add a small label above it that reads exactly: "Creator campaign".`,
    'Put the text on the left third with strong contrast (a soft dark or light panel behind it if needed). No other words anywhere.',
    brief ? `Background scene (behind and to the right of the text), showing friends filming short videos about this: ${brief}` : 'Background scene: friends filming a fun short video together.',
    `Style: ${STYLE_TEXT[style]}.`,
    'No logos, no brand marks, no watermarks, no real people. Friendly, eye-catching, suitable for all audiences.',
  ].filter(Boolean).join(' ');
}

/** Generates a cover (Gemini image model, or OpenAI) and stores it. 503 when no image key is set. */
export async function generateCover(input: Record<string, unknown>, f: typeof fetch = fetch): Promise<{ url: string; prompt: string }> {
  const provider = imageProvider();
  if (!provider) throw new CoverError('AI images are not set up on this server yet (an image API key is missing). Upload an image instead.', 503);
  const prompt = coverPrompt(input);
  let bytes: Uint8Array;
  if (provider === 'openrouter') {
    try { bytes = await openRouterImage(prompt, f); }
    catch (err) {
      // The team key failed (credits, model): fall back to the direct Gemini key when there is one.
      if (!process.env.GEMINI_API_KEY?.trim()) throw err;
      console.warn(`[weft covers] OpenRouter failed (${(err as Error).message}); using the Gemini key`);
      bytes = await geminiImage(prompt, f);
    }
  } else bytes = provider === 'gemini' ? await geminiImage(prompt, f) : await openaiImage(prompt, f);
  const stored = await storeCover(bytes, 'ai');
  return { url: stored.url, prompt };
}

function serviceError(status: number): CoverError {
  if (status === 400) return new CoverError('The image service refused this prompt. Try a different title, brief or style.', 422);
  if (status === 429) return new CoverError('The image service is busy. Try again in a minute.', 429);
  return new CoverError(`The image service answered ${status}. Try again later.`, 502);
}

/** The same Gemini image model through OpenRouter (image comes back as a data URL in message.images). */
async function openRouterImage(prompt: string, f: typeof fetch, attempt = 1): Promise<Uint8Array> {
  const model = process.env.OPENROUTER_IMAGE_MODEL?.trim() || 'google/gemini-3.1-flash-image';
  const res = await f('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENROUTER_API_KEY!.trim()}`, 'x-title': 'Stan Campaigns' },
    body: JSON.stringify({ model, modalities: ['image', 'text'], image_config: { aspect_ratio: '16:9' }, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!res.ok) throw serviceError(res.status);
  const body = (await res.json()) as { choices?: Array<{ message?: { images?: Array<{ image_url?: { url?: string } }> } }> };
  const url = body.choices?.[0]?.message?.images?.[0]?.image_url?.url ?? '';
  const b64 = /^data:image\/[a-z+]+;base64,(.+)$/i.exec(url)?.[1];
  if (!b64) {
    if (attempt === 1) return openRouterImage(prompt, f, 2);
    throw new CoverError('The image service returned no image. Try again or upload one.', 502);
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

/** Google's image model ("Nano Banana") through the Gemini API: one wide 16:9 image as inline data. */
async function geminiImage(prompt: string, f: typeof fetch, attempt = 1): Promise<Uint8Array> {
  const key = process.env.GEMINI_API_KEY!.trim();
  const model = process.env.COVER_IMAGE_MODEL?.trim() || 'gemini-3.1-flash-image';
  const res = await f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '16:9' } },
    }),
  });
  if (!res.ok) {
    if (res.status === 404) throw new CoverError(`The image model "${model}" was not found; set COVER_IMAGE_MODEL.`, 502);
    if (res.status >= 500 && attempt === 1) return geminiImage(prompt, f, 2);
    throw serviceError(res.status);
  }
  const body = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string }; inline_data?: { data?: string } }> }; finishReason?: string }>;
    promptFeedback?: { blockReason?: string };
  };
  const cand = body.candidates?.[0];
  const part = cand?.content?.parts?.find((p) => p.inlineData?.data || p.inline_data?.data);
  const b64 = part?.inlineData?.data ?? part?.inline_data?.data;
  if (!b64) {
    // Image models sometimes answer without an image; one retry usually works.
    if (attempt === 1) return geminiImage(prompt, f, 2);
    const why = body.promptFeedback?.blockReason ?? cand?.finishReason ?? 'no image';
    console.warn(`[weft covers] Gemini returned no image (${why})`);
    throw new CoverError(`The image service returned no image (${String(why).toLowerCase()}). Try again or upload one.`, 502);
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

async function openaiImage(prompt: string, f: typeof fetch): Promise<Uint8Array> {
  const key = process.env.OPENAI_API_KEY!.trim();
  const res = await f('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: process.env.OPENAI_IMAGE_MODEL?.trim() || 'gpt-image-1', prompt, size: '1536x1024', n: 1 }),
  });
  if (!res.ok) throw serviceError(res.status);
  const body = (await res.json()) as { data?: Array<{ b64_json?: string }> };
  const b64 = body.data?.[0]?.b64_json;
  if (!b64) throw new CoverError('The image service returned no image. Try again.', 502);
  return new Uint8Array(Buffer.from(b64, 'base64'));
}
