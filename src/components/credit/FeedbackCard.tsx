'use client';

import { Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type MyFeedback } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { cardClass } from '@/components/campaigns/bits';
import { memberToken } from '@/components/campaigns/teamUtil';

const TAG_LABELS: Record<string, string> = {
  on_time: 'On time', great_on_camera: 'Great on camera', good_ideas: 'Good ideas',
  easy_to_work_with: 'Easy to work with', hard_to_reach: 'Hard to reach', missed_deadline: 'Missed the deadline',
};
const NEGATIVE = new Set(['hard_to_reach', 'missed_deadline']);

/** Your own reviews from campaigns, anonymous: stars, tags and notes, never who wrote them. */
export function FeedbackCard({ viewerId }: { viewerId: PersonId }) {
  const [data, setData] = useState<MyFeedback | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    api.myFeedback(viewerId, memberToken(viewerId)).then((d) => alive && setData(d), () => alive && setFailed(true));
    return () => { alive = false; };
  }, [viewerId]);
  if (failed) return null;

  return (
    <section className={`${cardClass} p-5 sm:p-6`} aria-labelledby="feedback-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="feedback-title" className="text-[17px] font-semibold tracking-[-0.01em]">Feedback about you</h2>
        <span className="inline-flex items-center gap-1 text-[12px] text-muted"><Lock size={12} aria-hidden />Anonymous</span>
      </div>
      {!data ? <div className="mt-3 h-16 animate-pulse rounded-[12px] bg-surface-2" /> : data.count === 0 ? (
        <p className="mt-2 text-[14px] text-muted">No reviews yet. After a campaign, teammates and the brand can leave one.</p>
      ) : (
        <>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="num text-[28px] font-semibold">{data.avgStars?.toFixed(1) ?? '–'}</span>
            <span className="text-warning" aria-hidden>{'★'.repeat(Math.round(data.avgStars ?? 0))}<span className="text-border-strong">{'★'.repeat(5 - Math.round(data.avgStars ?? 0))}</span></span>
            <span className="text-[13px] text-muted">from {data.count} {data.count === 1 ? 'review' : 'reviews'}</span>
          </div>
          {data.tags.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {data.tags.map((t) => (
                <li key={t.tag} className={`rounded-full px-2.5 py-1 text-[12.5px] ${NEGATIVE.has(t.tag) ? 'bg-warning/12 text-warning' : 'bg-success/12 text-success'}`}>
                  {TAG_LABELS[t.tag] ?? t.tag} <span className="num">×{t.count}</span>
                </li>
              ))}
            </ul>
          )}
          {data.notes.length > 0 && (
            <ul className="mt-4 flex flex-col gap-2">
              {data.notes.map((n, i) => (
                <li key={i} className="rounded-[12px] bg-surface-2/70 px-3.5 py-2.5">
                  <p className="text-[14px] leading-[20px]">“{n.note}”</p>
                  <p className="mt-1 text-[12px] text-muted">{'★'.repeat(n.stars)} · {n.campaignTitle}</p>
                </li>
              ))}
            </ul>
          )}
          {data.hidden > 0 && <p className="mt-3 text-[12.5px] text-muted">{data.hidden} written {data.hidden === 1 ? 'note shows' : 'notes show'} once you have 2 or more reviews, so no one can tell who wrote it.</p>}
        </>
      )}
    </section>
  );
}
