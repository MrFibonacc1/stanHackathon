import type { IgRef, IgSignals, LiConnectionRow, LiEducationRow, LiPositionRow, LiSignals, Upload } from '../../types';

/** Fixed clock so age-based strengths are deterministic. */
export const NOW = Date.parse('2026-12-01T00:00:00Z');

export interface Conn { slug: string; name?: string; company?: string; position?: string; on?: string; signals?: LiSignals }

export interface UploadSpec {
  name: string;
  li?: string;
  ig?: string;
  headline?: string;
  conns?: (Conn | string)[];
  followers?: (IgRef | string)[];
  following?: (IgRef | string)[];
  positions?: LiPositionRow[];
  education?: LiEducationRow[];
  skills?: string[];
  niches?: string[];
  /** Instagram interest topics (the uploader's own). */
  topics?: string[];
  /** Instagram interaction counts keyed by username. */
  igSignals?: Record<string, IgSignals>;
}

function row(c: Conn | string): LiConnectionRow {
  const conn = typeof c === 'string' ? { slug: c } : c;
  const [firstName, ...rest] = (conn.name ?? conn.slug).split(' ');
  return {
    slug: conn.slug, firstName, lastName: rest.join(' '),
    company: conn.company, position: conn.position, connectedOn: conn.on,
    ...(conn.signals ? { signals: conn.signals } : {}),
  };
}

const ref = (r: IgRef | string): IgRef => (typeof r === 'string' ? { username: r } : r);

export function upload(spec: UploadSpec): Upload {
  const hasLi = spec.li !== undefined || spec.conns || spec.positions || spec.education || spec.skills;
  const hasIg = spec.followers || spec.following || spec.topics || spec.igSignals;
  return {
    uploaderId: spec.li ? `li:${spec.li}` : `ig:${spec.ig}`,
    uploadedAt: '2026-11-30T00:00:00Z',
    deleteToken: 'token',
    data: {
      version: 1,
      uploader: { name: spec.name, linkedin: spec.li, instagram: spec.ig, headline: spec.headline },
      consent: { acceptedAt: '2026-11-30T00:00:00Z', shareContactsInWeb: true },
      linkedin: hasLi
        ? {
            connections: (spec.conns ?? []).map(row),
            positions: spec.positions ?? [],
            education: spec.education ?? [],
            skills: spec.skills ?? [],
          }
        : undefined,
      instagram: hasIg
        ? {
            followers: (spec.followers ?? []).map(ref), following: (spec.following ?? []).map(ref),
            ...(spec.igSignals ? { signals: spec.igSignals } : {}),
            ...(spec.topics ? { topics: spec.topics } : {}),
          }
        : undefined,
      niches: spec.niches,
      stats: { rowsSeen: 0, rowsDropped: 0 },
    },
  };
}
