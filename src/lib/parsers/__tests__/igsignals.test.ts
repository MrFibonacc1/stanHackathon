import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  buildIgSignals, classifyByName, createDmTally, finalizeUpload, igNameKey, inboxFolder, parseFiles, parseIgActivity,
  parseIgTopics, sniffContent, tallyIgThread,
} from '../index';

const ME = 'Jordan Avery';
const ts = (iso: string) => Date.parse(iso);
/** A DM thread full of things that must never reach the output. */
const thread = (participants: string[], messages: [string, string][]) => JSON.stringify({
  participants: participants.map((name) => ({ name })),
  messages: messages.map(([sender, day], i) => ({
    sender_name: sender,
    timestamp_ms: ts(`${day}T12:00:00Z`),
    content: `TOPSECRET-DM-${i} call me at +1 415 555 0100`,
    share: { link: 'https://secret-link.example/xyz', share_text: 'SHARED-TEXT-LEAK' },
    reactions: [{ reaction: 'â\u009d¤', actor: 'REACTOR-LEAK' }],
    photos: [{ uri: 'messages/inbox/x/photos/PHOTO-LEAK.jpg' }],
  })),
  title: 'THREAD-TITLE-LEAK',
  thread_path: 'inbox/THREAD-PATH-LEAK',
});
const ref = (u: string) => ({ title: '', media_list_data: [], string_list_data: [{ href: `https://www.instagram.com/${u}`, value: u, timestamp: 1700000000 }] });
const FOLLOWERS = JSON.stringify(['lena.films', 'maya.chen', 'ava_stone', 'kai.reid', 'kaireid', 'omarhaddad', 'jordan.avery'].map(ref));
const FOLLOWING = JSON.stringify({
  relationships_following: ['lena.films', 'maya.chen', 'priya.draws', 'blogto', 'omarhaddad'].map((u) => ({
    title: u, string_list_data: [{ href: `https://www.instagram.com/_u/${u}`, timestamp: 1700000000 }],
  })),
});
const likeEntry = (u: string, t = 1730000000) => ({ title: u, string_list_data: [{ href: 'https://www.instagram.com/p/LINK-LEAK/', value: 'ð\u009f\u0091\u008d', timestamp: t }] });
const LIKED_POSTS = JSON.stringify({ likes_media_likes: [likeEntry('priya.draws'), likeEntry('priya.draws'), likeEntry('blogto'), likeEntry('not.followed')] });
const LIKED_COMMENTS = JSON.stringify({ likes_comment_likes: [likeEntry('lena.films')] });
const commentEntry = (owner: string) => ({
  media_list_data: [{ uri: '' }],
  string_map_data: { Comment: { value: 'SECRET-COMMENT-TEXT so good' }, 'Media Owner': { value: owner }, Time: { timestamp: 1731000000 } },
});
const POST_COMMENTS = JSON.stringify([commentEntry('lena.films'), commentEntry('priya.draws')]);
const REELS_COMMENTS = JSON.stringify({ comments_reels_comments: [commentEntry('lena.films')] });
const STORY_LIKES = JSON.stringify({ story_activities_story_likes: [likeEntry('maya.chen'), likeEntry('maya.chen'), likeEntry('omarhaddad')] });
const TOPICS = JSON.stringify({
  label_values: [{ label: 'Name', vec: [{ value: 'Design' }, { value: 'Film' }, { value: 'CafÃ©s' }, { value: 'design' }, { value: 'https://x.com' }] }],
});
const OLD_TOPICS = JSON.stringify({ topics_your_topics: [{ string_map_data: { Name: { href: '', value: 'Photography', timestamp: 0 } } }] });
const PROFILE = JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'jordan.avery' }, Name: { value: ME } } }] });

const LEAK = /TOPSECRET|SHARED-TEXT|REACTOR|PHOTO-LEAK|THREAD-TITLE|THREAD-PATH|SECRET-COMMENT|LINK-LEAK|secret-link|555|Secret Stranger|Kai Reid|Group Pal|Request Person|❤|\u{1F44D}/u;

async function exportZip(root: 'new' | 'old'): Promise<File> {
  const zip = new JSZip();
  const act = root === 'new' ? 'your_instagram_activity/' : '';
  zip.file('connections/followers_and_following/followers_1.json', FOLLOWERS);
  zip.file('connections/followers_and_following/following.json', FOLLOWING);
  zip.file('personal_information/personal_information/personal_information.json', PROFILE);
  // folder is the username: two files of one thread
  zip.file(`${act}messages/inbox/lena.films_1712345678/message_1.json`, thread([ME, 'Lena Park'], [[ME, '2026-11-01'], ['Lena Park', '2026-11-02'], [ME, '2026-11-03']]));
  zip.file(`${act}messages/inbox/lena.films_1712345678/message_2.json`, thread([ME, 'Lena Park'], [['Lena Park', '2025-01-01']]));
  // folder is the squashed display name; matches maya.chen without dots
  zip.file(`${act}messages/inbox/mayachen_998877/message_1.json`, thread([ME, 'Maya Chen'], [['Maya Chen', '2026-10-10']]));
  // folder says nothing; display name matches exactly one username
  zip.file(`${act}messages/inbox/instagramuser_111/message_1.json`, thread([ME, 'Ava Stone'], [[ME, '2026-09-09'], [ME, '2026-09-10']]));
  // display name shared by two accounts (kai.reid, kaireid): skipped
  zip.file(`${act}messages/inbox/somebody_222/message_1.json`, thread([ME, 'Kai Reid'], [['Kai Reid', '2026-08-08']]));
  // not followed either way: skipped
  zip.file(`${act}messages/inbox/secretstranger_333/message_1.json`, thread([ME, 'Secret Stranger'], [['Secret Stranger', '2026-07-07']]));
  // group thread: skipped
  zip.file(`${act}messages/inbox/groupchat_444/message_1.json`, thread([ME, 'Lena Park', 'Group Pal'], [['Group Pal', '2026-06-06'], [ME, '2026-06-07']]));
  // message request: not a conversation
  zip.file(`${act}messages/message_requests/omarhaddad_555/message_1.json`, thread([ME, 'Request Person'], [['Request Person', '2026-05-05']]));
  // the Threads app's own following list: not Instagram follows
  zip.file(`${act}threads/following.json`, JSON.stringify({ text_post_app_text_app_following: [ref('threads.only')] }));
  zip.file(`${act}likes/liked_posts.json`, LIKED_POSTS);
  zip.file(`${act}likes/liked_comments.json`, LIKED_COMMENTS);
  zip.file(`${act}comments/post_comments_1.json`, POST_COMMENTS);
  zip.file(`${act}comments/reels_comments.json`, REELS_COMMENTS);
  zip.file(`${act}story_interactions/story_likes.json`, STORY_LIKES);
  if (root === 'new') zip.file('ads_information/instagram_ads_and_businesses/other_categories_used_to_reach_you.json', TOPICS);
  else zip.file('your_topics/your_topics.json', OLD_TOPICS);
  zip.file('media/posts/PHOTO.jpg', 'not read');
  const blob = await zip.generateAsync({ type: 'uint8array' });
  return new File([blob as BlobPart], 'instagram-jordan.avery-2026-12-05-abc.zip');
}

describe('Instagram file detection', () => {
  it('classifies the closeness files by name and content', () => {
    expect(classifyByName('your_instagram_activity/messages/inbox/a_1/message_1.json')).toBe('ig.dm');
    expect(classifyByName('liked_posts.json')).toBe('ig.likes');
    expect(classifyByName('liked_comments.json')).toBe('ig.likes');
    expect(classifyByName('post_comments_1.json')).toBe('ig.comments');
    expect(classifyByName('reels_comments.json')).toBe('ig.comments');
    expect(classifyByName('story_likes.json')).toBe('ig.story_likes');
    expect(classifyByName('other_categories_used_to_reach_you.json')).toBe('ig.topics');
    expect(classifyByName('your_topics.json')).toBe('ig.topics');
    expect(sniffContent(thread(['a', 'b'], []))).toBe('ig.dm');
    expect(sniffContent(LIKED_POSTS)).toBe('ig.likes');
    expect(sniffContent(STORY_LIKES)).toBe('ig.story_likes');
    expect(sniffContent(REELS_COMMENTS)).toBe('ig.comments');
    expect(sniffContent(OLD_TOPICS)).toBe('ig.topics');
    expect(sniffContent('[]', 'ig.comments')).toBe('ig.comments');
    expect(sniffContent(POST_COMMENTS, 'ig.comments')).toBe('ig.comments');
    expect(sniffContent(FOLLOWERS, 'ig.followers')).toBe('ig.followers');
  });

  it('reads the inbox folder from a path', () => {
    expect(inboxFolder('your_instagram_activity/messages/inbox/lena.films_17/message_1.json')).toBe('lena.films_17');
    expect(inboxFolder('messages/inbox/x_1/message_2.json')).toBe('x_1');
    expect(inboxFolder('message_1.json')).toBe('');
    expect(igNameKey('ZoÃ« MÃ¼ller')).toBe('zoemuller');
    expect(igNameKey('Zoë Müller \u{1F680}')).toBe('zoemuller');
  });
});

describe('Instagram activity and topics', () => {
  it('counts likes, comments and story likes per owner without reading the text', () => {
    const likes = parseIgActivity(LIKED_POSTS);
    expect(Object.fromEntries([...likes.counts].map(([u, c]) => [u, c.n]))).toEqual({ 'priya.draws': 2, blogto: 1, 'not.followed': 1 });
    const comments = parseIgActivity(POST_COMMENTS);
    parseIgActivity(REELS_COMMENTS, comments);
    expect(comments.counts.get('lena.films')?.n).toBe(2);
    expect(comments.rows).toBe(3);
    expect(JSON.stringify([...comments.counts])).not.toMatch(LEAK);
    // newer shape: owner nested in label_values
    const newer = JSON.stringify([{ timestamp: 1730000000, label_values: [
      { label: 'URL', value: 'https://www.instagram.com/p/LINK-LEAK/' },
      { title: 'Owner', dict: [{ dict: [{ label: 'URL', value: 'x' }, { label: 'Name', value: 'Priya D' }, { label: 'Username', value: 'priya.draws' }] }] },
    ] }]);
    expect([...parseIgActivity(newer).counts.keys()]).toEqual(['priya.draws']);
  });

  it('reads the uploader topics from both shapes, cleaned and de-duplicated', () => {
    expect(parseIgTopics(TOPICS)).toEqual(['Design', 'Film', 'Cafés']);
    expect(parseIgTopics(OLD_TOPICS)).toEqual(['Photography']);
    expect(parseIgTopics(JSON.stringify({ inferred_topics: [{ topic: 'Music' }, { name: 'Food' }] }))).toEqual(['Music', 'Food']);
    expect(parseIgTopics('not json')).toEqual([]);
  });
});

describe('buildIgSignals', () => {
  const known = { followers: [{ username: 'lena.films' }, { username: 'omarhaddad' }], following: [{ username: 'lena.films' }, { username: 'zoe.t' }] };

  it('finds the uploader as the one person in every thread when no name is known', () => {
    const t = createDmTally();
    tallyIgThread(thread(['Sam Q', 'Lena Park'], [['Sam Q', '2026-01-01'], ['Lena Park', '2026-01-02']]), 'messages/inbox/lena.films_1/message_1.json', t);
    tallyIgThread(thread(['Sam Q', 'Omar Haddad'], [['Omar Haddad', '2026-02-01']]), 'messages/inbox/omarhaddad_2/message_1.json', t);
    tallyIgThread(thread(['Sam Q', 'Zoe T'], [['Sam Q', '2026-03-01']]), 'messages/inbox/zoe.t_3/message_1.json', t);
    const r = buildIgSignals(known, { dms: t });
    expect(r.signals).toEqual({
      'lena.films': { dmSent: 1, dmReceived: 1, lastDmAt: '2026-01-02' },
      omarhaddad: { dmReceived: 1, lastDmAt: '2026-02-01' },
      'zoe.t': { dmSent: 1, lastDmAt: '2026-03-01' },
    });
    expect(r.summary).toMatchObject({ accounts: 3, dmPeople: 3, twoWayDms: 1, dms: 4 });
  });

  it('does not guess with a single thread and no name, and says so', () => {
    const t = createDmTally();
    tallyIgThread(thread(['Sam Q', 'Pat Q'], [['Sam Q', '2026-01-01']]), 'message_1.json', t);
    const r = buildIgSignals(known, { dms: t });
    expect(r.signals).toEqual({});
    expect(r.warnings.join(' ')).toMatch(/which side/);
  });
});

describe('parseFiles with an Instagram export', () => {
  for (const layout of ['new', 'old'] as const) {
    it(`counts DMs, likes, comments and story likes per account (${layout} layout)`, async () => {
      const steps: string[] = [];
      const { partial, summary } = await parseFiles([await exportZip(layout)], (_p, label) => steps.push(label));
      const s = partial.instagram!.signals!;
      expect(s['lena.films']).toEqual({ dmSent: 2, dmReceived: 2, lastDmAt: '2026-11-03', likesGiven: 1, commentsGiven: 2 });
      expect(s['maya.chen']).toEqual({ dmReceived: 1, lastDmAt: '2026-10-10', storyLikes: 2 });
      expect(s.ava_stone).toEqual({ dmSent: 2, lastDmAt: '2026-09-10' });
      expect(s['priya.draws']).toEqual({ likesGiven: 2, commentsGiven: 1 });
      expect(s.blogto).toEqual({ likesGiven: 1 });
      expect(s.omarhaddad).toEqual({ storyLikes: 1 });
      // ambiguous name, stranger, group thread, request, liked post of an account not in the lists
      expect(Object.keys(s).sort()).toEqual(['ava_stone', 'blogto', 'lena.films', 'maya.chen', 'omarhaddad', 'priya.draws']);
      expect(partial.instagram!.following.map((r) => r.username)).not.toContain('threads.only');
      expect(summary.igSignals).toMatchObject({ dmPeople: 3, twoWayDms: 1, groupThreads: 1, unmatchedThreads: 2 });
      expect(partial.instagram!.topics).toEqual(layout === 'new' ? ['Design', 'Film', 'Cafés'] : ['Photography']);
      expect(summary.files.find((f) => f.kind === 'messages')).toMatchObject({ name: 'messages/inbox', source: 'instagram' });
      expect(summary.files.filter((f) => f.kind === 'messages')).toHaveLength(1);
      expect(steps.at(-1)).toBe('Done');
    });
  }

  it('serializes no message text, reactions, links or display names of unmatched people', async () => {
    const { partial, summary } = await parseFiles([await exportZip('new')]);
    const payload = finalizeUpload(partial, { name: ME, instagram: 'jordan.avery' });
    for (const out of [partial, summary, payload]) expect(JSON.stringify(out)).not.toMatch(LEAK);
    // Only usernames and numbers in the signals.
    for (const [u, sig] of Object.entries(payload.instagram!.signals!)) {
      expect(u).toMatch(/^[a-z0-9._]+$/);
      for (const [k, v] of Object.entries(sig)) {
        expect(['dmSent', 'dmReceived', 'lastDmAt', 'likesGiven', 'commentsGiven', 'storyLikes']).toContain(k);
        if (k === 'lastDmAt') expect(v).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        else expect(Number.isInteger(v)).toBe(true);
      }
    }
    // Display names of matched people do not appear either: only their usernames.
    expect(JSON.stringify(payload)).not.toMatch(/Lena Park|Maya Chen|Ava Stone/);
    expect(payload.instagram!.signals!['jordan.avery']).toBeUndefined();
  });

  it('accepts loose activity files next to the follow lists', async () => {
    const files = [
      new File([FOLLOWERS], 'followers_1.json'), new File([FOLLOWING], 'following.json'),
      new File([LIKED_POSTS], 'liked_posts.json'), new File([STORY_LIKES], 'story_likes.json'),
      new File([TOPICS], 'other_categories_used_to_reach_you.json'),
      new File([thread([ME, 'Lena Park'], [[ME, '2026-11-01']])], 'message_1.json'),
      new File([PROFILE], 'personal_information.json'),
    ];
    const { partial, summary } = await parseFiles(files);
    expect(partial.instagram!.signals!['priya.draws']).toEqual({ likesGiven: 2 });
    expect(partial.instagram!.signals!['maya.chen']).toEqual({ storyLikes: 2 });
    // A loose message file has no folder; "Lena Park" does not spell any username, so it is not counted.
    expect(partial.instagram!.signals!['lena.films']).toBeUndefined();
    expect(summary.igTopics).toEqual(['Design', 'Film', 'Cafés']);
  });

  it('ignores closeness files without follow lists, with a warning', async () => {
    const { partial, summary } = await parseFiles([new File([LIKED_POSTS], 'liked_posts.json')]);
    expect(partial.instagram).toBeUndefined();
    expect(summary.warnings.join(' ')).toMatch(/only used together with followers/);
  });
});

describe('the bundled Instagram sample (Jordan Avery)', () => {
  it('yields signals for about 20 accounts, skips the group chat and the stranger, and keeps the text out', async () => {
    const name = 'instagram-jordan.avery-2026-12-05-aB3xK9Qz.zip';
    const bytes = readFileSync(join(process.cwd(), 'public', 'samples', name));
    const { partial, summary } = await parseFiles([new File([bytes as BlobPart], name)]);
    expect(summary.igSignals).toMatchObject({ accounts: 22, dmPeople: 7, twoWayDms: 5, groupThreads: 1, unmatchedThreads: 1 });
    expect(summary.guess).toMatchObject({ name: 'Jordan Avery', instagram: 'jordan.avery' });
    expect(partial.instagram!.topics).toContain('Cafés');
    const s = partial.instagram!.signals!;
    expect(s['maya.builds'].dmSent! > 0 && s['maya.builds'].dmReceived! > 0).toBe(true);
    expect(JSON.stringify(partial)).not.toMatch(/Kowalski|weekend crew|FAKE\d|share_text|so good|Promo Account/);
  });
});
