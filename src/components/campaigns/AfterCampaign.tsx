'use client';

import Link from 'next/link';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { ADVERTISER_KEY, ApiError, RATING_TAGS, api, type AdvertiserSession, type Campaign, type CampaignTeam, type RatingTag } from '@/lib/api-client';
import { Button, Spinner } from '@/components/ui';
import { AlertIcon, CheckIcon } from '@/components/ui/icons';
import type { PersonId } from '@/lib/types';
import { CreditBadge } from '@/components/credit/CreditBadge';
import { creditHref, refreshCredit, signed, useCredit } from '@/components/credit/useCredit';
import { Monogram, SmallLabel, fieldClass, firstName } from './bits';
import { Modal } from './Modal';
import { memberToken } from './teamUtil';

/** The brand's saved session, when this browser created the campaign's brand account. */
function advertiserToken(advertiserId: string | undefined): string | undefined {
  if (!advertiserId || typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem(ADVERTISER_KEY);
    const s = raw ? (JSON.parse(raw) as AdvertiserSession) : null;
    return s && s.advertiserId === advertiserId ? s.token : undefined;
  } catch {
    return undefined;
  }
}

const num = (v: string) => {
  const n = Number(v.replace(/[,\s]/g, ''));
  return v.trim() === '' || !Number.isFinite(n) || n < 0 ? undefined : Math.round(n);
};

/* ---------- complete (demo) ---------- */

function CompleteDialog({ campaign, team, onClose, onDone }: {
  campaign: Campaign; team: CampaignTeam; onClose: () => void; onDone: () => void;
}) {
  const [completed, setCompleted] = useState(true);
  const [onTime, setOnTime] = useState(true);
  const [views, setViews] = useState('');
  const [likes, setLikes] = useState('');
  const [comments, setComments] = useState('');
  const [state, setState] = useState<{ s: 'idle' | 'busy' } | { s: 'error'; message: string }>({ s: 'idle' });
  const creators = team.members.filter((m) => m.joined);
  const id = useId();

  const submit = async () => {
    setState({ s: 'busy' });
    try {
      const token = advertiserToken(campaign.advertiserId);
      for (const m of creators) {
        await api.completeCampaign(campaign.id, campaign.advertiserId ?? '', token, {
          creator: m.id, completed, onTime: completed ? onTime : undefined,
          views: num(views), likes: num(likes), comments: num(comments),
        });
      }
      refreshCredit();
      onDone();
    } catch (err) {
      // A brand's own campaign needs that brand's key, which lives only in the browser that created it.
      const denied = err instanceof ApiError && err.status === 403;
      setState({
        s: 'error',
        message: denied
          ? `Only ${campaign.brand} can record the outcome. Open this page in the browser that set up ${campaign.brand} on Stan Campaigns.`
          : err instanceof Error ? err.message : 'Could not record the outcome.',
      });
    }
  };

  const check = 'size-4 shrink-0 accent-[var(--accent)]';
  return (
    <Modal
      title="Mark complete (demo)"
      subtitle={<>Records the outcome the way {campaign.brand} would after the videos go live, for {creators.length === 1 ? '1 creator' : `${creators.length} creators`} who joined. No money moves.</>}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={state.s === 'busy' || creators.length === 0}>
            {state.s === 'busy' && <Spinner size={14} />} {state.s === 'busy' ? 'Recording' : 'Record outcome'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex items-center gap-3 text-[14px]"><input type="checkbox" className={check} checked={completed} onChange={(e) => setCompleted(e.target.checked)} /> The team delivered the campaign</label>
        <label className={`flex items-center gap-3 text-[14px] ${completed ? '' : 'opacity-50'}`}><input type="checkbox" className={check} checked={onTime && completed} disabled={!completed} onChange={(e) => setOnTime(e.target.checked)} /> Delivered on time</label>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {([['Views', views, setViews], ['Likes', likes, setLikes], ['Comments', comments, setComments]] as const).map(([label, v, set]) => (
          <div key={label} className="min-w-0">
            <label htmlFor={`${id}-${label}`} className="text-[13px] font-medium">{label} <span className="font-normal text-faint">optional</span></label>
            <input id={`${id}-${label}`} inputMode="numeric" value={v} onChange={(e) => set(e.target.value)} placeholder="0" className={`${fieldClass} mt-1.5 font-mono`} />
          </div>
        ))}
      </div>
      <p className="mt-4 text-[12px] leading-[17px] text-muted">Totals for the team&apos;s videos. They feed each creator&apos;s performance factor.</p>
      {state.s === 'error' && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-[13px] leading-[18px] text-danger"><AlertIcon className="mt-px shrink-0" />{state.message}</p>
      )}
    </Modal>
  );
}

/* ---------- rate one person ---------- */

const TAG_LABELS: Record<RatingTag, string> = {
  on_time: 'On time', great_on_camera: 'Great on camera', good_ideas: 'Good ideas',
  easy_to_work_with: 'Easy to work with', hard_to_reach: 'Hard to reach', missed_deadline: 'Missed the deadline',
};
const BRAND_TAGS: RatingTag[] = ['on_time', 'easy_to_work_with', 'hard_to_reach'];

function RateRow({ campaignId, viewerId, to, name, kind }: { campaignId: string; viewerId: PersonId; to: string; name: string; kind: 'teammate' | 'brand' }) {
  const [stars, setStars] = useState<0 | 1 | 2 | 3 | 4 | 5>(0);
  const [note, setNote] = useState('');
  const [tags, setTags] = useState<RatingTag[]>([]);
  const [bonus, setBonus] = useState<number | null>(null);
  const [state, setState] = useState<{ s: 'idle' | 'busy' | 'sent' } | { s: 'error'; message: string }>({ s: 'idle' });
  const group = useId();
  const btns = useRef<(HTMLButtonElement | null)[]>([]);

  const send = async () => {
    if (!stars) return;
    setState({ s: 'busy' });
    try {
      const r = await api.rate(campaignId, { from: viewerId, token: memberToken(viewerId), to, stars, note: note.trim() || undefined, tags: tags.length ? tags : undefined });
      setBonus(typeof r.feedbackBonus === 'number' ? r.feedbackBonus : null);
      setState({ s: 'sent' });
      refreshCredit(to);
      refreshCredit(viewerId);
    } catch (err) {
      setState({ s: 'error', message: err instanceof Error ? err.message : 'Could not save the rating.' });
    }
  };

  const onKey = (e: KeyboardEvent, i: number) => {
    const next = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? Math.min(5, i + 1) : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? Math.max(1, i - 1) : 0;
    if (next) { e.preventDefault(); setStars(next as 1 | 2 | 3 | 4 | 5); btns.current[next - 1]?.focus(); }
  };

  return (
    <li className="border-t border-border py-4 first:border-t-0 first:pt-1">
      <div className="flex items-center gap-3">
        <Monogram name={name} size={32} tone={kind === 'brand' ? 'square' : 'soft'} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-medium">{name}</div>
          <div className="text-[12px] text-muted">{kind === 'brand' ? 'The brand' : 'Teammate'}</div>
        </div>
        {state.s === 'sent' && (
          <span className="inline-flex items-center gap-1 text-[13px] font-medium text-success">
            <CheckIcon size={14} />Review sent{bonus ? <span className="num ml-1 rounded-full bg-success/12 px-1.5 py-0.5 text-[11.5px]">+{bonus} credit</span> : null}
          </span>
        )}
      </div>
      {state.s !== 'sent' && (
        <div className="mt-3 flex flex-col gap-2 pl-0 sm:pl-11">
          <div role="radiogroup" aria-label={`Rate ${name}, 1 to 5 stars`} className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                ref={(el) => { btns.current[n - 1] = el; }}
                type="button"
                role="radio"
                aria-checked={stars === n}
                aria-label={`${n} star${n > 1 ? 's' : ''}`}
                tabIndex={stars === n || (!stars && n === 1) ? 0 : -1}
                onClick={() => setStars(n as 1 | 2 | 3 | 4 | 5)}
                onKeyDown={(e) => onKey(e, n)}
                className={`grid size-9 place-items-center rounded-full text-[20px] leading-none transition-colors duration-150 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${n <= stars ? 'text-warning' : 'text-border-strong'}`}
              >
                <span aria-hidden>★</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick tags (optional)">
            {(kind === 'brand' ? BRAND_TAGS : [...RATING_TAGS]).map((t) => {
              const on = tags.includes(t);
              return (
                <button key={t} type="button" aria-pressed={on} onClick={() => setTags((cur) => (on ? cur.filter((x) => x !== t) : [...cur, t]))}
                  className={`h-8 rounded-full border px-3 text-[12.5px] transition-colors ${on ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted hover:text-text'}`}>
                  {TAG_LABELS[t]}
                </button>
              );
            })}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor={`${group}-note`} className="sr-only">Short note for {name}</label>
            <input id={`${group}-note`} value={note} maxLength={280} onChange={(e) => setNote(e.target.value)} placeholder="Anything they should know? (optional, anonymous)" className={`${fieldClass} min-w-0 flex-1 py-2 text-[14px]`} />
            <Button size="sm" className="h-10 shrink-0" onClick={send} disabled={!stars || state.s === 'busy'}>
              {state.s === 'busy' ? <Spinner size={14} /> : null} Send review
            </Button>
          </div>
          {state.s === 'error' && (
            <p role="alert" className="flex items-start gap-2 text-[13px] leading-[18px] text-danger"><AlertIcon className="mt-px shrink-0" />{state.message}</p>
          )}
        </div>
      )}
    </li>
  );
}

/* ---------- section ---------- */

export function AfterCampaign({ campaign, team, viewerId }: { campaign: Campaign; team: CampaignTeam; viewerId: PersonId }) {
  const [done, setDone] = useState(campaign.status === 'completed');
  const [dialog, setDialog] = useState(false);
  const credit = useCredit(viewerId);
  // The viewer's score just before the demo completion, to show how it moved.
  const [before, setBefore] = useState<number | null>(null);
  const now = credit.state === 'ready' ? credit.credit.score : null;

  if (!done) {
    return (
      <div className="mt-5 rounded-[12px] border border-dashed border-border-strong p-4">
        <SmallLabel>After the campaign</SmallLabel>
        <p className="mt-1 text-[13px] leading-[19px] text-muted">
          When the videos are live the brand records the outcome, then everyone rates each other and Stan credit updates. For the demo you can do the brand&apos;s step here.
        </p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => { setBefore(now); setDialog(true); }}>Mark complete (demo)</Button>
        {dialog && <CompleteDialog campaign={campaign} team={team} onClose={() => setDialog(false)} onDone={() => { setDialog(false); setDone(true); }} />}
      </div>
    );
  }

  // Only people who joined worked on it with you, so only they can be rated.
  const mates = team.members.filter((m) => m.id !== viewerId && m.joined);
  const notJoined = team.members.filter((m) => m.id !== viewerId && !m.joined);
  return (
    <div className="mt-5 border-t border-border pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[17px] font-semibold tracking-[-0.01em]">Campaign complete</h3>
          <p className="text-[13px] text-muted">Optional and anonymous: nobody sees who wrote a review. Each review you leave adds +3 to your credit (up to +15). Good reviews raise their score, poor ones lower it.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-muted">Your credit</span>
          <CreditBadge subject={viewerId} size="lg" viewer={viewerId} />
          {before !== null && now !== null && now !== before && (
            <span className={`num text-[13px] ${now > before ? 'text-success' : 'text-danger'}`}>{signed(now - before)}</span>
          )}
        </div>
      </div>
      <ul className="mt-3 flex flex-col">
        {mates.map((m) => <RateRow key={m.id} campaignId={campaign.id} viewerId={viewerId} to={m.id} name={m.name} kind="teammate" />)}
        {campaign.advertiserId && <RateRow campaignId={campaign.id} viewerId={viewerId} to={campaign.advertiserId} name={campaign.brand} kind="brand" />}
      </ul>
      {mates.length === 0 && !campaign.advertiserId && <p className="mt-2 text-[13px] text-muted">There is no one else to rate on this campaign.</p>}
      {notJoined.length > 0 && <p className="mt-2 text-[13px] text-muted">{notJoined.map((m) => firstName(m.name)).join(', ')} did not join, so there is nothing to rate there.</p>}
      <p className="mt-3 text-[12px] text-faint">
        Earnings for this campaign stay pending until payments are switched on. <Link href={creditHref(viewerId, viewerId)} className="text-accent underline-offset-4 hover:underline">See what changed in your score</Link>
        {mates.length > 0 && <> · Thanks for working with {firstName(mates[0].name)}{mates.length > 1 ? ' and the team' : ''}.</>}
      </p>
    </div>
  );
}
