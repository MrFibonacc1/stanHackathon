// Who may store a cover image: a brand (advertiserId + token) or a member (viewer + token). Seed ones: demo.
import { requireAdvertiser } from '../advertisers/store';
import { checkMember } from '../store';
import { CoverError } from './index';

export function coverActor(fields: { advertiserId?: unknown; viewer?: unknown }, token: string | null | undefined): string {
  if (typeof fields.advertiserId === 'string' && fields.advertiserId.trim()) {
    return requireAdvertiser(fields.advertiserId.trim().toLowerCase(), token).id;
  }
  if (typeof fields.viewer === 'string' && fields.viewer.trim()) {
    const m = checkMember(fields.viewer.trim().toLowerCase(), token ?? null);
    if (!m) throw new CoverError('Upload your data or sign in as a brand first.', 403);
    if (!m.isSeed && !m.tokenOk) throw new CoverError('That token does not match.', 403);
    return m.id;
  }
  throw new CoverError('Say who is adding the image (a brand or a member).', 401);
}
