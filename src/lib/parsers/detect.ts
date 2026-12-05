import { stripBom } from './normalize';

export type FileKind =
  | 'li.connections' | 'li.profile' | 'li.positions' | 'li.education' | 'li.skills' | 'li.invitations'
  /** Optional relationship-signal files. Only counted; their text never reaches the output. */
  | 'li.messages' | 'li.endorsements_received' | 'li.endorsements_given'
  | 'li.recommendations_received' | 'li.recommendations_given'
  | 'ig.followers' | 'ig.following' | 'ig.profile' | 'ig.html'
  /** Optional Instagram closeness files. DMs, likes, comments and story likes are only counted per account. */
  | 'ig.dm' | 'ig.likes' | 'ig.comments' | 'ig.story_likes' | 'ig.topics'
  /** Recognized as part of an export but deliberately not read (contacts, blocked lists, ...). */
  | 'li.ignored' | 'ig.ignored'
  | 'unknown';

const LI_IGNORED = /^(contacts|importedcontacts|email addresses|phonenumbers|registration|logins|company follows|ad_targeting|rich media|reactions|comments|shares|learning|certifications|languages|honors|projects|courses|whatsapp phone numbers|member_follows|saved jobs|job applications?.*|searchqueries|security challenges)\.csv$/i;
const IG_IGNORED = /^(close_friends|pending_follow_requests|recent_follow_requests|follow_requests_you've_received|recently_unfollowed_(profiles|accounts)|blocked_profiles|restricted_profiles|hide_story_from|removed_suggestions)\.json$/i;

/** Classification by basename only (case-insensitive). Returns 'unknown' when the name says nothing. */
export function classifyByName(name: string): FileKind {
  const base = (name.split(/[\\/]/).pop() ?? '').trim();
  if (/^connections[\s\-_(\d)]*\.csv$/i.test(base)) return 'li.connections';
  const m = base.match(/^(profile|positions|education|skills|invitations)[\s\-_(\d)]*\.csv$/i);
  if (m) return `li.${m[1].toLowerCase()}` as FileKind;
  if (/^messages[\s\-_(\d)]*\.csv$/i.test(base)) return 'li.messages';
  const sig = base.match(/^(endorsement|recommendation)s?_(received|given)(?:_info)?[\s\-_(\d)]*\.csv$/i);
  if (sig) return `li.${sig[1].toLowerCase()}s_${sig[2].toLowerCase()}` as FileKind;
  if (/^followers(_\d+)?(\s*\(\d+\))?\.json$/i.test(base)) return 'ig.followers';
  if (/^following(_\d+)?(\s*\(\d+\))?\.json$/i.test(base)) return 'ig.following';
  if (/^personal_information\.json$/i.test(base)) return 'ig.profile';
  if (/^(followers(_\d+)?|following(_\d+)?)\.html?$/i.test(base)) return 'ig.html';
  if (/^message_\d+(\s*\(\d+\))?\.json$/i.test(base)) return 'ig.dm';
  if (/^liked_(posts|comments)(\s*\(\d+\))?\.json$/i.test(base)) return 'ig.likes';
  if (/^(post_comments(_\d+)?|reels_comments)(\s*\(\d+\))?\.json$/i.test(base)) return 'ig.comments';
  if (/^story_likes(\s*\(\d+\))?\.json$/i.test(base)) return 'ig.story_likes';
  if (/^(other_categories_used_to_reach_you|your_topics)(\s*\(\d+\))?\.json$/i.test(base)) return 'ig.topics';
  if (IG_IGNORED.test(base)) return 'ig.ignored';
  if (LI_IGNORED.test(base)) return 'li.ignored';
  return 'unknown';
}

/** Classification by content. Pass the whole text for JSON (it is parsed); CSV only needs the head. */
export function sniffContent(text: string, nameHint: FileKind = 'unknown'): FileKind {
  const body = stripBom(text ?? '').replace(/^\s+/, '');
  if (!body) return 'unknown';
  const c = body[0];
  if (c === '[' || c === '{') {
    let root: unknown;
    try {
      root = JSON.parse(body);
    } catch {
      return 'unknown';
    }
    const IG_SIGNAL_KINDS: FileKind[] = ['ig.dm', 'ig.likes', 'ig.comments', 'ig.story_likes', 'ig.topics'];
    if (Array.isArray(root)) {
      // Newer likes / comments files are bare arrays too; their name is the only reliable hint.
      if (IG_SIGNAL_KINDS.includes(nameHint)) return nameHint;
      const first = root[0];
      const isList = root.length === 0 || (first && typeof first === 'object' && 'string_list_data' in (first as object));
      if (!isList) return 'unknown';
      if (root.length === 0 && nameHint === 'unknown') return 'unknown';
      return nameHint === 'ig.following' ? 'ig.following' : 'ig.followers';
    }
    if (root && typeof root === 'object') {
      const keys = Object.keys(root as object);
      if (keys.includes('relationships_following')) return 'ig.following';
      if (keys.includes('relationships_followers')) return 'ig.followers';
      if (keys.includes('profile_user')) return 'ig.profile';
      if (keys.includes('participants') && keys.includes('messages')) return 'ig.dm';
      if (keys.includes('likes_media_likes') || keys.includes('likes_comment_likes')) return 'ig.likes';
      if (keys.some((k) => k.startsWith('comments_'))) return 'ig.comments';
      if (keys.includes('story_activities_story_likes')) return 'ig.story_likes';
      if (keys.includes('topics_your_topics') || keys.includes('inferred_topics')) return 'ig.topics';
      if (IG_SIGNAL_KINDS.includes(nameHint)) return nameHint;
      if (keys.some((k) => k.startsWith('relationships_'))) return 'ig.ignored';
    }
    return 'unknown';
  }
  if (c === '<') return /instagram\.com\//i.test(body) ? 'ig.html' : 'unknown';

  const head = body.slice(0, 4096).toLowerCase();
  const lines = head.split(/\r?\n/).slice(0, 15);
  const has = (...cols: string[]) => lines.some((l) => cols.every((col) => l.includes(col)));
  if (has('conversation id')) return 'li.messages';
  if (has('endorser first name') || has('endorser public url')) return 'li.endorsements_received';
  if (has('endorsee first name') || has('endorsee public url')) return 'li.endorsements_given';
  if (has('first name', 'job title', 'text', 'creation date')) {
    // Received and given recommendations have the same columns; only the file name tells them apart.
    return nameHint === 'li.recommendations_received' || nameHint === 'li.recommendations_given' ? nameHint : 'li.ignored';
  }
  if (has('inviterprofileurl')) return 'li.invitations';
  if (has('company name', 'started on')) return 'li.positions';
  if (has('school name')) return 'li.education';
  if (has('first name', 'headline')) return 'li.profile';
  if (has('first name', 'connected on') || has('first name', 'url')) return 'li.connections';
  if (/^notes:/.test(head) && has('first name')) return 'li.connections';
  if (/^"?name"?\s*$/.test(lines[0] ?? '') && lines.length > 1) return 'li.skills';
  return 'unknown';
}
