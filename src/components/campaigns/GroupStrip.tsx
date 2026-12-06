'use client';

import { Check, Plus, Search, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, reliabilityColor, type CampaignGroup, type UploaderSummary } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Button, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { Monogram, firstName } from './bits';
import { memberToken } from './teamUtil';
import { sharedUploaders } from '@/components/shell/uploaders';
import { MatchPrefsButton, PrefHits } from '@/components/matches/MatchPrefsButton';

type Suggestion = Awaited<ReturnType<typeof api.groupSuggestions>>['suggestions'][number];

/**
 * "Your group": four spots, you first. Invite people (they join only when they accept),
 * or press Find match for the best fits for this campaign by personality and on-camera role.
 */
export function GroupStrip({ campaignId, viewerId, viewerName, hostId }: {
  campaignId: string; viewerId: PersonId; viewerName: string;
  /** Growth campaigns: the host. Anyone else who is not in the group sees it read-only, with Ask to join. */
  hostId?: PersonId;
}) {
  const [group, setGroup] = useState<CampaignGroup | null>(null);
  const [failed, setFailed] = useState(false);
  const [panel, setPanel] = useState<'match' | 'invite' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showFit, setShowFit] = useState(false);
  const [prefsVersion, setPrefsVersion] = useState(0);
  const token = memberToken(viewerId);

  const load = useCallback(() => {
    api.campaignGroup(campaignId, viewerId).then(setGroup, () => setFailed(true));
  }, [campaignId, viewerId]);
  useEffect(() => { load(); }, [load]);

  const act = async (key: string, run: () => Promise<CampaignGroup>) => {
    setBusy(key);
    setError(null);
    try { setGroup(await run()); }
    catch (e) { setError(e instanceof Error ? e.message : 'That did not work.'); }
    finally { setBusy(null); }
  };
  const invite = (invitee: PersonId) => act(`inv:${invitee}`, () => api.inviteToGroup(campaignId, { viewer: viewerId, token, invitee }));
  const remove = (personId: PersonId) => act(`rm:${personId}`, () => api.removeFromGroup(campaignId, { viewer: viewerId, token, personId }));
  const respond = (groupId: string, accept: boolean) => act(`re:${groupId}`, () => api.respondToGroup(campaignId, { viewer: viewerId, token, groupId, accept }));
  const askJoin = () => act('jr:ask', () => api.requestToJoin(campaignId, { viewer: viewerId, token }));
  const cancelJoin = () => act('jr:cancel', () => api.cancelJoinRequest(campaignId, { viewer: viewerId, token, requestId: group?.myRequest?.id }));
  const answer = (requestId: string, accept: boolean) => act(`jr:${requestId}`, () => api.answerJoinRequest(campaignId, { viewer: viewerId, token, requestId, accept }));

  if (failed) return null;
  const max = group?.maxSize ?? 4;
  const others = (group?.members ?? []).filter((m) => m.person.id !== viewerId);
  const me = group?.members.find((m) => m.person.id === viewerId);
  const inGroup = !!me;
  const invited = (group?.invitesForMe.length ?? 0) > 0;
  // A visitor to someone else's growth campaign: sees the group, can ask to join, cannot invite.
  const visitor = !!hostId && viewerId !== hostId && !inGroup && !invited;
  const iLead = !visitor && (group?.leaderId ? group.leaderId === viewerId : !hostId || hostId === viewerId);
  const full = others.length >= max - 1;
  const taken = new Set((group?.members ?? []).map((m) => m.person.id));

  return (
    <section aria-labelledby="group-title" className="mt-5 rounded-[16px] border border-border p-4 sm:p-5">
      {group?.invitesForMe.map((inv) => (
        <div key={inv.groupId} className="mb-4 flex flex-wrap items-center gap-3 rounded-[12px] bg-accent/8 px-4 py-3">
          <Monogram name={inv.from.name} person={inv.from} size={32} />
          <p className="min-w-0 flex-1 text-[14px]"><span className="font-medium">{inv.from.name}</span> invited you to their group for this campaign.</p>
          <Button size="sm" onClick={() => respond(inv.groupId, true)} disabled={!!busy}>{busy === `re:${inv.groupId}` ? <Spinner size={13} /> : <Check size={14} aria-hidden />}Accept</Button>
          <Button size="sm" variant="ghost" onClick={() => respond(inv.groupId, false)} disabled={!!busy}>Decline</Button>
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 id="group-title" className="text-[15px] font-semibold">{visitor ? 'The group' : 'Your group'}</h2>
          {visitor ? (
            <p className="text-[13px] text-muted">{(group?.members ?? []).filter((m) => m.status !== 'invited').length || 1} of {max}. Ask to join and the host decides.</p>
          ) : <p className="text-[13px] text-muted">{others.filter((m) => m.status !== 'invited').length + 1} of {max}. {iLead ? 'People join when they accept your invite.' : `${firstName(group?.members.find((m) => m.status === 'leader')?.person.name ?? 'The leader')} leads this group and sends the invites.`}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {visitor && (group?.myRequest ? (
            <span className="inline-flex items-center gap-2 text-[13px] text-muted">
              <Check size={14} aria-hidden className="text-success" />Requested
              <button type="button" onClick={cancelJoin} disabled={!!busy} className="text-text underline-offset-2 hover:underline">Cancel</button>
            </span>
          ) : (
            <Button size="sm" onClick={askJoin} disabled={!!busy || full}>{busy?.startsWith('jr:ask') ? <Spinner size={13} /> : <Plus size={14} aria-hidden />}{full ? 'Group is full' : 'Ask to join'}</Button>
          ))}
          {iLead && <MatchPrefsButton viewerId={viewerId} onSaved={() => setPrefsVersion((n) => n + 1)} />}
          {group?.compatibility && (
            <button type="button" onClick={() => setShowFit((o) => !o)} aria-expanded={showFit}
              className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3 text-left hover:bg-surface-2" title="How well this group fits together">
              <ScoreRing score={group.compatibility.score} muted={group.compatibility.label === 'Early'} />
              <span className="leading-tight">
                <span className="block text-[13px] font-semibold">{group.compatibility.label === 'Early' ? 'Invite people to see your fit' : group.compatibility.label}</span>
                <span className="block text-[11.5px] text-muted">Group compatibility</span>
              </span>
            </button>
          )}
          {!visitor && (
            <Button size="sm" onClick={() => setPanel(panel === 'match' ? null : 'match')} disabled={full || !iLead} aria-expanded={panel === 'match'}>
              <Sparkles size={14} aria-hidden />Find match
            </Button>
          )}
        </div>
      </div>

      <ol className="mt-4 grid grid-cols-4 gap-1 sm:flex sm:flex-wrap sm:gap-6">
        {!visitor && (
          <Spot label="You" sub={me?.videoRole?.label}>
            <LevelRing level={me?.level}><Monogram name={viewerName || 'You'} size={56} tone="you" person={{ id: viewerId, name: viewerName, isUploader: true }} /></LevelRing>
          </Spot>
        )}
        {Array.from({ length: visitor ? max : max - 1 }, (_, i) => {
          const m = (visitor ? group?.members ?? [] : others)[i];
          if (!m) {
            return (
              <Spot key={`empty-${i}`} label="Open" muted>
                <button type="button" onClick={() => setPanel(panel === 'invite' ? null : 'invite')} disabled={!iLead}
                  aria-label="Invite someone" className="grid size-14 place-items-center rounded-full border-2 border-dashed border-border text-muted transition-colors hover:border-accent hover:text-accent disabled:opacity-50">
                  <Plus size={20} aria-hidden />
                </button>
              </Spot>
            );
          }
          const pending = m.status === 'invited';
          return (
            <Spot key={m.person.id} label={firstName(m.person.name)} sub={pending ? (typeof m.compatibilityIfAdded === 'number' && group?.compatibility && group.compatibility.label !== 'Early' ? `Pending · ${m.compatibilityIfAdded - group.compatibility.score >= 0 ? '+' : ''}${m.compatibilityIfAdded - group.compatibility.score} fit` : 'Pending') : m.videoRole?.label ?? (m.status === 'leader' ? 'Leader' : 'In the group')} muted={pending}>
              <span className="relative block rounded-full">
                <LevelRing level={m.level} pending={pending}>
                  <span className={cn('block rounded-full transition-opacity', pending && 'opacity-45')}><Monogram name={m.person.name} person={m.person} size={56} /></span>
                </LevelRing>
                {!pending && (
                  <span aria-hidden className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-accent text-white ring-2 ring-bg"><Check size={11} strokeWidth={3} /></span>
                )}
                {iLead && m.status !== 'leader' && (
                  <button type="button" onClick={() => remove(m.person.id)} disabled={!!busy} aria-label={pending ? `Cancel invite to ${m.person.name}` : `Remove ${m.person.name}`}
                    className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full border border-border bg-surface text-muted hover:text-text">
                    <X size={11} aria-hidden />
                  </button>
                )}
              </span>
            </Spot>
          );
        })}
      </ol>

      {showFit && group?.compatibility && (
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-[14px]">{group.compatibility.summary}</p>
          <ul className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {group.compatibility.parts.map((pt) => (
              <li key={pt.key}>
                <div className="flex items-baseline justify-between gap-3 text-[13px]"><span className="font-medium">{pt.label}</span><span className="font-mono tabular-nums">{Math.round(pt.score)}</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className={cn('h-full rounded-full', pt.score >= 75 ? 'bg-success' : pt.score >= 60 ? 'bg-accent' : 'bg-warning')} style={{ width: `${Math.max(3, Math.min(100, pt.score))}%` }} /></div>
                <p className="mt-1 text-[12px] leading-[17px] text-muted">{pt.note}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {iLead && (group?.requests?.length ?? 0) > 0 && (
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-[14px] font-semibold">Wants to join <span className="font-mono text-[12px] font-normal text-muted">{group!.requests.length}</span></p>
          <ul className="mt-2 flex flex-col divide-y divide-border">
            {group!.requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <LevelRing level={r.level}><Monogram name={r.person.name} person={r.person} size={36} /></LevelRing>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{r.person.name}</p>
                  <p className="truncate text-[12px] text-muted">{r.fit ? `${Math.round(r.fit.score)}% fit · ` : ''}{r.note || [r.person.position, r.person.company].filter(Boolean).join(' at ') || 'Asked to join'}</p>
                </div>
                <Button size="sm" onClick={() => answer(r.id, true)} disabled={!!busy || full}>{busy === `jr:${r.id}` ? <Spinner size={13} /> : <Check size={14} aria-hidden />}Accept</Button>
                <Button size="sm" variant="ghost" onClick={() => answer(r.id, false)} disabled={!!busy}>Decline</Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}

      {panel === 'match' && <MatchPanel key={prefsVersion} campaignId={campaignId} viewerId={viewerId} taken={taken} busy={busy} onInvite={invite} onClose={() => setPanel(null)} />}
      {panel === 'invite' && <InvitePanel viewerId={viewerId} taken={taken} busy={busy} onInvite={invite} onMatch={() => setPanel('match')} onClose={() => setPanel(null)} />}
    </section>
  );
}

/** A small ring filled to the score, number in the middle. */
function ScoreRing({ score, muted }: { score: number; muted?: boolean }) {
  const r = 17, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, score));
  const color = muted ? 'var(--faint)' : v >= 75 ? 'var(--success)' : v >= 60 ? 'var(--accent)' : 'var(--warning)';
  return (
    <span className="relative grid size-10 shrink-0 place-items-center">
      <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="20" cy="20" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="4" />
        <circle cx="20" cy="20" r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} />
      </svg>
      <span className="font-mono text-[12px] font-semibold tabular-nums">{muted ? '–' : Math.round(v)}</span>
    </span>
  );
}

/** A coloured ring and soft glow for someone's reliability level: 0 is red, 1000 is green. Pending invites breathe. */
function LevelRing({ level, pending, children }: { level?: number; pending?: boolean; children: React.ReactNode }) {
  if (typeof level !== 'number') return <span className={cn('block rounded-full', pending && 'glow-pending')}>{children}</span>;
  const color = reliabilityColor(level);
  return (
    <span className={cn('relative block rounded-full', pending && 'glow-pending')} title={`Reliability level ${Math.round(level)} of 1000`}
      style={{ '--glow': color, boxShadow: pending ? undefined : `0 0 0 2px var(--bg), 0 0 0 4px ${color}, 0 0 16px 2px ${color}` } as React.CSSProperties}>
      {children}
      <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full px-1.5 py-px font-mono text-[10px] font-semibold leading-[14px] text-black" style={{ background: color }}>{Math.round(level)}</span>
    </span>
  );
}

function Spot({ label, sub, muted, children }: { label: string; sub?: string; muted?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex min-w-0 flex-col items-center gap-1.5 text-center sm:w-[72px]">
      {children}
      <span className={cn('w-full truncate text-[13px] font-medium', muted && 'text-muted')}>{label}</span>
      {sub && <span className="-mt-1 w-full text-[11px] leading-[14px] text-muted">{sub}</span>}
    </li>
  );
}

/** Best matches for this campaign: personality fit and parts that play off each other on camera. */
function MatchPanel({ campaignId, viewerId, taken, busy, onInvite, onClose }: {
  campaignId: string; viewerId: PersonId; taken: Set<PersonId>; busy: string | null; onInvite: (id: PersonId) => void; onClose: () => void;
}) {
  const [list, setList] = useState<Suggestion[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api.groupSuggestions(campaignId, viewerId, 6)
      .then((r) => { if (alive) setList(r.suggestions); })
      .catch((e: unknown) => { if (alive) setErr(e instanceof Error ? e.message : 'Could not find matches.'); });
    return () => { alive = false; };
  }, [campaignId, viewerId]);
  return (
    <div className="mt-4 border-t border-border pt-4">
      <PanelHead title="Best matches for this campaign" sub="Picked for personality fit and parts that play off each other on camera." onClose={onClose} />
      {err ? <p className="mt-3 text-[14px] text-muted">{err}</p> : !list ? (
        <div className="mt-3 flex items-center gap-2 text-[14px] text-muted"><Spinner size={14} />Finding your best matches…</div>
      ) : list.length === 0 ? <p className="mt-3 text-[14px] text-muted">No new matches right now. Grow your web to see more people.</p> : (
        <ul className="mt-3 grid gap-2 md:grid-cols-2">
          {list.map((s) => {
            const invited = taken.has(s.person.id);
            return (
              <li key={s.person.id} className="flex items-start gap-3 rounded-[12px] border border-border p-3">
                <Monogram name={s.person.name} person={s.person} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[14px] font-semibold">{s.person.name}</span>
                    <span className="font-mono text-[12px] text-accent">{Math.round(s.score)}% fit</span>
                  {typeof s.level === 'number' && <span className="inline-flex items-center gap-1 font-mono text-[11.5px] text-muted" title="Reliability level, 0 to 1000"><span className="size-2 rounded-full" style={{ background: reliabilityColor(s.level), boxShadow: `0 0 6px ${reliabilityColor(s.level)}` }} />{Math.round(s.level)}</span>}
                  </div>
                  <p className="truncate text-[12px] text-muted">{[s.videoRole?.label, s.reach].filter(Boolean).join(' · ')}</p>
                  <PrefHits hits={s.prefHits} className="mt-1" />
                  <p className="mt-1 line-clamp-2 text-[13px] leading-[18px]">{s.reason}</p>
                </div>
                <Button size="sm" variant={invited ? 'ghost' : 'secondary'} disabled={invited || !!busy} onClick={() => onInvite(s.person.id)}>
                  {busy === `inv:${s.person.id}` ? <Spinner size={13} /> : invited ? <Check size={14} aria-hidden /> : null}{invited ? 'Invited' : 'Invite'}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Invite anyone on Stan Campaigns by name. */
function InvitePanel({ viewerId, taken, busy, onInvite, onMatch, onClose }: {
  viewerId: PersonId; taken: Set<PersonId>; busy: string | null; onInvite: (id: PersonId) => void; onMatch: () => void; onClose: () => void;
}) {
  const [people, setPeople] = useState<UploaderSummary[]>([]);
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { sharedUploaders().then(setPeople, () => setPeople([])); input.current?.focus(); }, []);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return people.filter((p) => p.id !== viewerId && (!t || p.name.toLowerCase().includes(t) || p.headline?.toLowerCase().includes(t))).slice(0, 6);
  }, [people, q, viewerId]);
  return (
    <div className="mt-4 border-t border-border pt-4">
      <PanelHead title="Invite someone" sub="They join your group when they accept." onClose={onClose} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-border px-3.5 focus-within:border-accent">
          <Search size={15} aria-hidden className="text-muted" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" className="min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
        </label>
        <Button size="sm" variant="secondary" onClick={onMatch}><Sparkles size={14} aria-hidden />Find match instead</Button>
      </div>
      <ul className="mt-3 flex flex-col divide-y divide-border">
        {shown.map((p) => {
          const invited = taken.has(p.id);
          return (
            <li key={p.id} className="flex items-center gap-3 py-2.5">
              <Monogram name={p.name} person={p} size={32} />
              <div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{p.name}</p>{p.headline && <p className="truncate text-[12px] text-muted">{p.headline}</p>}</div>
              <Button size="sm" variant={invited ? 'ghost' : 'secondary'} disabled={invited || !!busy} onClick={() => onInvite(p.id)}>
                {busy === `inv:${p.id}` ? <Spinner size={13} /> : invited ? <Check size={14} aria-hidden /> : null}{invited ? 'Invited' : 'Invite'}
              </Button>
            </li>
          );
        })}
        {shown.length === 0 && <li className="py-3 text-[14px] text-muted">No one by that name yet.</li>}
      </ul>
    </div>
  );
}

function PanelHead({ title, sub, onClose }: { title: string; sub: string; onClose: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div><p className="text-[14px] font-semibold">{title}</p><p className="text-[12.5px] text-muted">{sub}</p></div>
      <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"><X size={16} /></button>
    </div>
  );
}
