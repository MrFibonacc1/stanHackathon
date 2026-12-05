import { describe, expect, it } from 'vitest';
import { NICHES } from '../../niches';
import { MemoryViralStore } from '../../store';
import { graphBase, igHashtags, IG_MEDIA_FIELDS } from '../instagram';
import { fakeFetch, makeCtx, NOW, type Route } from './helpers';

const TOKEN = 'EAAGsecretIGtoken999';
const ENV = { ENABLE_INSTAGRAM: 'true', IG_USER_ID: '17841400000000000', IG_ACCESS_TOKEN: TOKEN };
const ALL_TAGS = NICHES.flatMap((n) => n.instagramHashtags);

// Graph API shapes: ig_hashtag_search → { data: [{ id }] }; top_media/recent_media → { data, paging }.
function media(id: string, type = 'VIDEO') {
  return { id, caption: 'no tag in this caption', media_type: type, like_count: 1200, comments_count: 34, permalink: `https://www.instagram.com/reel/${id}/`, timestamp: '2026-12-05T08:00:00+0000' };
}
const route: Route = (u) => {
  if (u.pathname.endsWith('/ig_hashtag_search')) return { body: { data: [{ id: `h_${u.searchParams.get('q')}` }] } };
  const m = /\/(h_[^/]+)\/(top_media|recent_media)$/.exec(u.pathname);
  if (m) {
    const page = u.searchParams.get('after') ?? '0';
    const tag = m[1];
    return {
      body: {
        data: [media(`${tag}_${m[2]}_${page}`), media(`${tag}_img_${page}`, 'IMAGE'), { id: 'nolink' }],
        // every page offers a next page; the collector must stop after one
        paging: { cursors: { after: 'x' }, next: `${u.origin}${u.pathname}?access_token=${TOKEN}&after=${Number(page) + 1}&limit=50` },
      },
    };
  }
  return undefined;
};

describe('ig:hashtags', () => {
  it('skips unless enabled and configured, without calls', async () => {
    const f = fakeFetch(route);
    let r = await igHashtags(makeCtx({ IG_USER_ID: '1', IG_ACCESS_TOKEN: TOKEN }, f.fn).ctx);
    expect(r).toMatchObject({ status: 'skipped', reason: 'ENABLE_INSTAGRAM is not true.' });
    r = await igHashtags(makeCtx({ ENABLE_INSTAGRAM: 'true', IG_USER_ID: '1' }, f.fn).ctx);
    expect(r.status).toBe('skipped');
    expect(r.reason).toMatch(/IG_ACCESS_TOKEN/);
    expect(f.calls).toHaveLength(0);
  });

  it('searches, then reads top_media and recent_media with one paging.next each', async () => {
    const f = fakeFetch(route);
    const { ctx, store, logs } = makeCtx(ENV, f.fn);
    const r = await igHashtags(ctx);

    const search = f.calls.filter((c) => c.url.pathname.endsWith('/ig_hashtag_search'));
    expect(search).toHaveLength(ALL_TAGS.length);
    expect(`${search[0].url.origin}${search[0].url.pathname}`).toBe(`${graphBase()}/ig_hashtag_search`);
    expect(Object.fromEntries(search[0].url.searchParams)).toEqual({ user_id: ENV.IG_USER_ID, q: ALL_TAGS[0], access_token: TOKEN });

    const firstTag = `h_${ALL_TAGS[0]}`;
    const top = f.calls.filter((c) => c.url.pathname.endsWith(`/${firstTag}/top_media`));
    expect(top).toHaveLength(2); // first page + one paging.next
    expect(Object.fromEntries(top[0].url.searchParams)).toMatchObject({ user_id: ENV.IG_USER_ID, fields: IG_MEDIA_FIELDS, limit: '50' });
    expect(f.calls.filter((c) => c.url.pathname.endsWith(`/${firstTag}/recent_media`))).toHaveLength(2);
    expect(IG_MEDIA_FIELDS).toBe('id,caption,media_type,like_count,comments_count,permalink,timestamp');

    const v = await store.getVideo(`instagram:${firstTag}_top_media_0`);
    expect(v).toMatchObject({ source: 'ig_top', latestLikes: 1200, latestComments: 34, nicheId: NICHES[0].id, isShort: true });
    expect(v!.latestViews).toBeUndefined();
    expect(v!.creatorId).toBeUndefined(); // no usernames
    expect(await store.getVideo(`instagram:${firstTag}_img_0`)).toBeNull(); // images dropped
    expect((await store.getVideo(`instagram:${firstTag}_recent_media_1`))!.source).toBe('ig_recent');
    expect(r.items).toBe(ALL_TAGS.length * 4);
    expect(r.touchedVideoIds).toHaveLength(r.items);
    expect(await store.countIgHashtagsLast7Days(NOW)).toBe(ALL_TAGS.length);
    expect((await store.getIgHashtag(ALL_TAGS[0]))!.hashtagId).toBe(firstTag);
    expect([...logs, r.reason ?? ''].join('\n')).not.toContain(TOKEN);

    // second run: hashtag ids come from the cache
    const f2 = fakeFetch(route);
    await igHashtags({ ...ctx, fetch: f2.fn, now: new Date(NOW.getTime() + 3_600_000) });
    expect(f2.calls.filter((c) => c.url.pathname.endsWith('/ig_hashtag_search'))).toHaveLength(0);
    expect(f2.calls.length).toBe(ALL_TAGS.length * 4);
  });

  it('refuses new hashtags once 30 unique are in use in the rolling 7 days', async () => {
    const store = new MemoryViralStore();
    const day = 86_400_000;
    for (let i = 0; i < 29; i++) await store.recordIgHashtag(`other${i}`, `id${i}`, new Date(NOW.getTime() - 2 * day));
    await store.recordIgHashtag('stale', 'idstale', new Date(NOW.getTime() - 8 * day)); // outside the window: does not count
    const f = fakeFetch(route);
    const { ctx } = makeCtx(ENV, f.fn, store);
    const r = await igHashtags(ctx);
    const searched = f.calls.filter((c) => c.url.pathname.endsWith('/ig_hashtag_search')).map((c) => c.url.searchParams.get('q'));
    expect(searched).toEqual([ALL_TAGS[0]]); // only one slot was free
    expect(await store.countIgHashtagsLast7Days(NOW)).toBe(30);
    expect(r.reason).toMatch(/30-hashtags-per-7-days/);
    expect(r.reason).toContain(`#${ALL_TAGS[1]}`);

    // a hashtag already in its window may still be queried (cached id, no new search)
    const f2 = fakeFetch(route);
    await igHashtags({ ...ctx, fetch: f2.fn });
    expect(f2.calls.filter((c) => c.url.pathname.endsWith('/ig_hashtag_search'))).toHaveLength(0);
    expect(f2.calls.some((c) => c.url.pathname.includes(`h_${ALL_TAGS[0]}`))).toBe(true);
    expect(f2.calls).toHaveLength(4);
  });

  it('stops on a Graph rate-limit error and keeps the token out of the reason', async () => {
    const f = fakeFetch(() => ({ status: 400, body: { error: { message: `(#4) Application request limit reached access_token=${TOKEN}`, type: 'OAuthException', code: 4 } } }));
    const { ctx, logs } = makeCtx(ENV, f.fn);
    const r = await igHashtags(ctx);
    expect(f.calls).toHaveLength(1);
    expect(r.reason).toMatch(/rate limit/);
    expect([r.reason, ...logs].join('\n')).not.toContain(TOKEN);
  });
});
