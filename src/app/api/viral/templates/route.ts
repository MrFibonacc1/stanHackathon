// GET /api/viral/templates?niche=gaming -> { niche, analysed, templates: EditTemplateStats[] } (every analysed video in the niche)
import { connection, type NextRequest } from 'next/server';
import { getViralStore } from '@/lib/viral/store';
import { nicheByName } from '@/lib/viral/niches';
import { analysesFor, templateStats } from '@/lib/video-analysis';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json } from '@/lib/store/http';

export async function GET(request: NextRequest) {
  await connection();
  await syncData();
  try {
    const nicheName = request.nextUrl.searchParams.get('niche') ?? '';
    const niche = nicheByName(nicheName);
    if (nicheName && !niche) return fail('Unknown niche.', 404);
    const videos = (await getViralStore().listVideos()).filter((v) => !v.sample && (!niche || v.nicheId === niche.id));
    const analyses = analysesFor(videos.map((v) => v.id));
    return json({ niche: niche?.name ?? null, analysed: analyses.filter((a) => a.editing).length, templates: templateStats(analyses, new Map(videos.map((v) => [v.id, v]))) });
  } catch (err) {
    return failFrom(err);
  }
}
