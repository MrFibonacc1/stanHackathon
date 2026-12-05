// GET  /api/viral/videos/[id]/analysis -> { analysis | null, configured }
// POST /api/viral/videos/[id]/analysis -> VideoAnalysis (Gemini watches the public YouTube video; cached; daily cap)
import { connection } from 'next/server';
import { analyzeVideo, geminiConfigured, getAnalysis, TOO_LONG_MESSAGE, tooLong } from '@/lib/video-analysis';
import { getViralStore } from '@/lib/viral/store';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json } from '@/lib/store/http';

export const maxDuration = 120;

const decode = async (ctx: { params: Promise<{ id: string }> }) => decodeURIComponent((await ctx.params).id).slice(0, 80);

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  await syncData();
  try {
    const id = await decode(ctx);
    const video = await getViralStore().getVideo(id);
    const long = !!video && tooLong(video);
    return json({ analysis: getAnalysis(id), configured: geminiConfigured(), ...(long ? { tooLong: true, message: TOO_LONG_MESSAGE } : {}) });
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  try {
    const id = await decode(ctx);
    // Only videos the tracker already found (no analysing arbitrary links on our bill).
    const video = await getViralStore().getVideo(id);
    if (!video) return fail('That video is not in the tracker.', 404);
    return json(await analyzeVideo(video));
  } catch (err) {
    return failFrom(err);
  }
}
