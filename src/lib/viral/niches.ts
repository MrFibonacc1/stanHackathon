// The 10 seed niches, with per-platform queries/hashtags and the closest Weft FieldId.
import type { ViralNiche } from '../api-client';

export const NICHES: readonly ViralNiche[] = [
  { id: 1, name: 'comedy', label: 'Comedy', field: 'creator_media',
    youtubeQueries: ['funny shorts', 'comedy sketch'], tiktokHashtags: ['comedy', 'funny'], instagramHashtags: ['comedy', 'funnyvideos'] },
  { id: 2, name: 'fitness', label: 'Fitness', field: 'health',
    youtubeQueries: ['workout shorts', 'gym tips'], tiktokHashtags: ['fitness', 'gymtok'], instagramHashtags: ['fitness', 'workout'] },
  { id: 3, name: 'food', label: 'Food', field: 'creator_media',
    youtubeQueries: ['recipe shorts', 'easy recipes'], tiktokHashtags: ['foodtok', 'recipe'], instagramHashtags: ['food', 'recipes'] },
  { id: 4, name: 'tech', label: 'Tech', field: 'software',
    youtubeQueries: ['tech shorts', 'gadget review'], tiktokHashtags: ['tech', 'techtok'], instagramHashtags: ['tech', 'gadgets'] },
  { id: 5, name: 'finance', label: 'Finance', field: 'finance',
    youtubeQueries: ['personal finance shorts', 'investing tips'], tiktokHashtags: ['fintok', 'personalfinance'], instagramHashtags: ['personalfinance', 'investing'] },
  { id: 6, name: 'beauty', label: 'Beauty', field: 'creator_media',
    youtubeQueries: ['makeup shorts', 'skincare routine'], tiktokHashtags: ['beauty', 'makeup'], instagramHashtags: ['beauty', 'skincare'] },
  { id: 7, name: 'gaming', label: 'Gaming', field: 'creator_media',
    youtubeQueries: ['gaming shorts', 'gameplay highlights'], tiktokHashtags: ['gaming', 'gamertok'], instagramHashtags: ['gaming', 'gamer'] },
  { id: 8, name: 'music', label: 'Music', field: 'creator_media',
    youtubeQueries: ['music shorts', 'cover song'], tiktokHashtags: ['music', 'newmusic'], instagramHashtags: ['music', 'singer'] },
  { id: 9, name: 'pets', label: 'Pets', field: 'creator_media',
    youtubeQueries: ['funny pets shorts', 'cute dogs'], tiktokHashtags: ['pets', 'dogsoftiktok'], instagramHashtags: ['pets', 'dogsofinstagram'] },
  { id: 10, name: 'motivation', label: 'Motivation', field: 'education_research',
    youtubeQueries: ['motivation shorts', 'self improvement'], tiktokHashtags: ['motivation', 'selfimprovement'], instagramHashtags: ['motivation', 'mindset'] },
];

export function nicheByName(name: string | undefined | null): ViralNiche | undefined {
  if (!name) return undefined;
  const n = name.trim().toLowerCase();
  return NICHES.find((x) => x.name === n);
}
export function nicheById(id: number | undefined | null): ViralNiche | undefined {
  return id == null ? undefined : NICHES.find((x) => x.id === id);
}
