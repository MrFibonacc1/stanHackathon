'use client';

import { CreditBadge } from '@/components/credit/CreditBadge';
import { ArchetypePill } from '@/components/personality/Personality';
import { VouchedBy } from '@/components/intros/Vouches';
import { displayName, firstName as introFirst, introsHref } from '@/components/intros/shared';
import { INTRO_WITH_LABEL, useIntroWith } from '@/components/intros/useOutgoingIntros';
import Link from 'next/link';
import { InviteStatusGate } from '@/components/invites/InviteStatus';
import type { PersonDetail } from '@/lib/api-client';
import type { Confidence, GraphNode, NetworkRole, PathResult, PersonId, TieCategory, WebId } from '@/lib/types';
import { HOP_CSS, LAYER_VARS, hubLayer } from '@/components/web3d/palette';
import { ConfDot, RoleChip, TieChip } from './bits';
import { IconClose, IconExternal, IconFlag, IconRetry, IconSend, IconUserPlus } from './icons';
import { CONFIDENCE_HINTS, CONFIDENCE_LABELS, ROLE_HINTS, WEB_OPTIONS, avatarStyle, hopBadgeStyle, initials, plural, roleLine, webOption } from './meta';

export type PathMode = 'warmest' | 'shortest';

interface PersonProps {
  detail: PersonDetail | null;
  fallbackName: string;
  error: string | null;
  onRetry: () => void;
  web: WebId;
  onWeb: (w: WebId) => void;
  mode: PathMode;
  onMode: (m: PathMode) => void;
  path: PathResult | null;
  onPick: (id: PersonId, name?: string) => void;
  onClose: () => void;
  onDraft: () => void;
  /** Link to the roadmap page for this person ("Plan a way in"). */
  planHref?: string;
  /** Closeness signals for a direct contact, when the web has them. All optional. */
  signals?: { role?: NetworkRole; tie?: TieCategory; confidence?: Confidence };
  /** "Invite to Stan Campaigns" for people who are not members; `rewardLine` is the terms text. */
  onInvite?: () => void;
  rewardLine?: string;
  /** Sends a real intro request (through the best mutual who is a member). `askVia` names them. */
  onAskIntro?: () => void;
  askVia?: string;
  /** Whose web this is, for "Vouched for by" and the vouch button. */
  viewerId?: PersonId | null;
  /** The person on screen is a demo persona (they may invite without a token). */
  viewerIsSeed?: boolean;
  /** Bumps after an invite is sent, so the invite status re-checks. */
  inviteVersion?: number;
}

export function PersonPanel({ detail, fallbackName, error, onRetry, web, onWeb, mode, onMode, path, onPick, onClose, onDraft, planHref, signals, onInvite, rewardLine, onAskIntro, askVia, viewerId, viewerIsSeed, inviteVersion }: PersonProps) {
  const person = detail?.person;
  const name = person?.name ?? fallbackName;
  const hops = path?.found ? path.hops : null;
  const isYou = hops === 0;
  const best = detail?.hops.best;
  const wo = webOption(web);
  // The graph node carries the signals for direct contacts; a one-step path carries them too.
  const step0 = path?.found && path.hops === 1 ? path.steps[0] : undefined;
  const role = signals?.role;
  const tie = signals?.tie ?? step0?.tie;
  const confidence = signals?.confidence ?? step0?.confidence;
  const hasSignals = !isYou && !!(role || tie || confidence);
  // Not on Stan Campaigns: anyone can invite them; when they are one step away the viewer is the likely introducer.
  const canInvite = !!onInvite && !!person && !person.isUploader && !isYou;
  const inviteFirst = name.split(/\s+/)[0];
  // "You know them directly" only holds for a social tie (LinkedIn or Instagram), not a shared school, company or field.
  const inviteProminent = canInvite && (detail ? detail.hops.social === 1 : hops === 1);
  // Already asked (or already introduced): say so instead of offering to ask again.
  const introState = useIntroWith(onAskIntro ? viewerId : null, person?.id);

  return (
    <aside className="wx-right wx-glass" aria-label={`Details for ${name}`}>
      <header className="wx-person-head">
        <span className="wx-avatar" style={avatarStyle(hops)}>
          {initials(name)}
        </span>
        <div className="wx-person-id">
          <h2>{name}</h2>
          <p>{person ? roleLine(person) || (person.isUploader ? 'Stan Campaigns member' : 'No role listed') : ' '}</p>
          {person?.schoolInferred && <p className="wx-note" title="From the company on their LinkedIn, not their own education">Likely at {person.schoolInferred} (from their job)</p>}
          {person && (
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {(person.isUploader || hops === 1) && <CreditBadge subject={person.id} />}
              <ArchetypePill person={person.id} />
            </span>
          )}
        </div>
        {person?.profileUrl && (
          <a className="wx-icon-btn" href={person.profileUrl} target="_blank" rel="noreferrer noopener" aria-label={`Open ${name}'s profile`} title="Open profile">
            <IconExternal />
          </a>
        )}
        <button type="button" className="wx-icon-btn" onClick={onClose} aria-label="Close details" title="Close (Esc)">
          <IconClose />
        </button>
      </header>

      {error ? (
        <div className="wx-inline-error">
          <p>{error}</p>
          <button type="button" className="wx-btn" onClick={onRetry}>
            <IconRetry /> Try again
          </button>
        </div>
      ) : !detail || !path ? (
        <div className="wx-panel-body">
          <div className="wx-skel" style={{ height: 64 }} />
          <div className="wx-skel" style={{ height: 150 }} />
          <div className="wx-skel" style={{ height: 96 }} />
        </div>
      ) : (
        <div className="wx-panel-body">
          <section className="wx-hopline">
            {isYou ? (
              <p className="wx-hop-none">This is you. Everyone else is measured from here.</p>
            ) : hops !== null ? (
              <>
                <span className="wx-hop-big">{hops}</span>
                <span className="wx-hop-caption">
                  {hops === 1 ? 'step' : 'steps'} away
                  <span>
                    <i className="wx-dot" style={{ background: `var(${wo.cssVar}, ${wo.hex})` }} /> {wo.id === 'all' ? 'across all webs' : `through ${wo.long}`}
                  </span>
                </span>
              </>
            ) : (
              <div className="wx-hop-none">
                <p>Not linked in this web.</p>
                {best && best.web !== web && (
                  <button type="button" className="wx-link" onClick={() => onWeb(best.web)}>
                    {plural(best.hops, 'step')} away through {webOption(best.web).long}
                  </button>
                )}
              </div>
            )}
          </section>

          {person && !isYou && (
            <VouchedBy
              person={person.id}
              personName={name}
              viewerId={viewerId}
              canVouch={detail.hops.social === 1}
              className="wx-section"
              buttonClassName="wx-btn"
            />
          )}

          {inviteProminent && (
            <section className="wx-section wx-invite">
              <h3 className="wx-label">Not on Stan Campaigns yet</h3>
              <p className="wx-note">
                You know {inviteFirst} directly, so you are the one who can bring them in.{rewardLine ? ` ${rewardLine}.` : ''}
              </p>
              <InviteStatusGate target={{ id: person!.id, name }} viewerId={viewerId} viewerIsSeed={viewerIsSeed} version={inviteVersion} onInvite={onInvite!}>
                <button type="button" className="wx-btn wx-btn-primary wx-draft" onClick={onInvite}>
                  <IconUserPlus /> Invite {inviteFirst} to Stan Campaigns
                </button>
              </InviteStatusGate>
            </section>
          )}

          {hasSignals && (
            <section className="wx-section wx-tie">
              <h3 className="wx-label">Your tie</h3>
              {(role || tie) && (
                <div className="wx-tags">
                  <TieChip tie={tie} />
                  <RoleChip role={role} />
                </div>
              )}
              {role && <p className="wx-note">{ROLE_HINTS[role]}</p>}
              {confidence && (
                <p className="wx-conf-line">
                  <ConfDot level={confidence} />
                  <span>
                    <b>{CONFIDENCE_LABELS[confidence]} confidence:</b> {CONFIDENCE_HINTS[confidence]}.
                  </span>
                </p>
              )}
            </section>
          )}

          {path.found && !isYou && (
            <section className="wx-section">
              <div className="wx-label-row">
                <h3 className="wx-label">Path</h3>
                {detail.shortest && (
                  <div className="wx-seg wx-seg-sm" role="radiogroup" aria-label="Which path">
                    <button type="button" role="radio" aria-checked={mode === 'warmest'} data-active={mode === 'warmest' || undefined} onClick={() => onMode('warmest')}>
                      Warmest
                    </button>
                    <button type="button" role="radio" aria-checked={mode === 'shortest'} data-active={mode === 'shortest' || undefined} onClick={() => onMode('shortest')}>
                      Shortest
                    </button>
                  </div>
                )}
              </div>
              <ol className="wx-stepper">
                {path.people.map((p, i) => (
                  <li key={p.id}>
                    {i > 0 && (
                      <span className="wx-step-reason">
                        {path.steps[i - 1]?.label}
                        {path.steps[i - 1]?.confidence && (
                          <span className="wx-step-conf">
                            <ConfDot level={path.steps[i - 1].confidence} /> {path.steps[i - 1].confidence}
                          </span>
                        )}
                      </span>
                    )}
                    <button type="button" className="wx-step" onClick={() => onPick(p.id, p.name)} aria-current={i === path.people.length - 1 ? 'true' : undefined}>
                      <span className="wx-step-node" data-you={i === 0 || undefined} style={i === 0 ? undefined : { background: HOP_CSS[Math.min(i, 3)] }} />
                      <span className="wx-step-text">
                        <span>{i === 0 ? 'You' : p.name}</span>
                        {i > 0 && roleLine(p) && <span>{roleLine(p)}</span>}
                      </span>
                      <span className="wx-hop" style={hopBadgeStyle(i)}>{i}</span>
                    </button>
                  </li>
                ))}
              </ol>
              <p className="wx-pathline wx-mono">{path.people.map((p, i) => (i === 0 ? 'You' : p.name)).join(' → ')}</p>
            </section>
          )}

          {!isYou && (
            <section className="wx-section">
              <h3 className="wx-label">By web</h3>
              <ul className="wx-byweb">
                {WEB_OPTIONS.filter((w) => w.id !== 'all').map((w) => {
                  const h = detail.hops.perWeb[w.id];
                  return (
                    <li key={w.id}>
                      <button type="button" onClick={() => onWeb(w.id)} data-active={web === w.id || undefined} title={`Switch to ${w.long}`}>
                        <i className="wx-dot" style={{ background: `var(${w.cssVar}, ${w.hex})` }} />
                        <span>{w.label}</span>
                        <span className="wx-mono">{typeof h === 'number' ? h : '–'}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {detail.introducers.length > 0 && (
            <section className="wx-section">
              <h3 className="wx-label">Best introducers</h3>
              <ul className="wx-intros">
                {detail.introducers.slice(0, 3).map((r, i) => (
                  <li key={r.introducer.id}>
                    <button type="button" className="wx-intro" onClick={() => onPick(r.introducer.id, r.introducer.name)}>
                      <span className="wx-mono wx-rank">{i + 1}</span>
                      <span className="wx-step-text">
                        <span>{r.introducer.name}</span>
                        <span>{r.reasons.slice(0, 2).join(' · ') || roleLine(r.introducer)}</span>
                      </span>
                      <span className="wx-score" title="Introduction strength" aria-label={`Strength ${Math.round(r.score * 100)} percent`}>
                        <span style={{ width: `${Math.round(Math.max(0.06, Math.min(1, r.score)) * 100)}%` }} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {path.found && !isYou && onAskIntro && (introState ? (
            <Link
              href={introsHref(viewerId ?? null)}
              prefetch={false}
              className="wx-btn wx-draft"
              style={{ color: introState === 'accepted' ? 'var(--x-success)' : 'var(--x-muted)' }}
              title={introState === 'accepted' ? `You and ${displayName(name)} were introduced. See your intros.` : 'Your request is still open. See your intros.'}
            >
              {INTRO_WITH_LABEL[introState]}
            </Link>
          ) : (
            <button type="button" className={`wx-btn wx-draft${inviteProminent ? '' : ' wx-btn-primary'}`} onClick={onAskIntro} title="The mutual approves first, then they decide">
              <IconUserPlus /> {askVia ? `Ask ${introFirst(askVia)} for an intro` : 'Ask for an intro'}
            </button>
          ))}
          {path.found && !isYou && (
            <button type="button" className={`wx-btn wx-draft${inviteProminent || onAskIntro ? '' : ' wx-btn-primary'}`} onClick={onDraft}>
              <IconSend /> {path.hops >= 2 ? 'Draft intro request' : tie === 'dormant' || role === 'dormant' ? 'Draft a reconnect note' : 'Draft a message'}
            </button>
          )}
          {!isYou && planHref && (
            <Link href={planHref} className={`wx-btn wx-draft${path.found ? '' : ' wx-btn-primary'}`} prefetch={false} title="A step-by-step plan to get closer to them">
              <IconFlag /> Plan a way in
            </Link>
          )}
          {canInvite && !inviteProminent && (
            <InviteStatusGate target={{ id: person!.id, name }} viewerId={viewerId} viewerIsSeed={viewerIsSeed} version={inviteVersion} onInvite={onInvite!}>
              <button type="button" className="wx-btn wx-draft" onClick={onInvite} title={`${inviteFirst} is not on Stan Campaigns yet${rewardLine ? `. ${rewardLine}` : ''}`}>
                <IconUserPlus /> Invite {inviteFirst} to Stan Campaigns
              </button>
            </InviteStatusGate>
          )}
        </div>
      )}
    </aside>
  );
}

interface HubProps {
  hub: GraphNode;
  members: GraphNode[];
  onPick: (id: PersonId, name?: string) => void;
  onClose: () => void;
}

export function HubPanel({ hub, members, onPick, onClose }: HubProps) {
  const color = `var(${LAYER_VARS[hubLayer(hub.hubKind)]})`;
  return (
    <aside className="wx-right wx-glass" aria-label={`Details for ${hub.label}`}>
      <header className="wx-person-head">
        <span className="wx-avatar wx-avatar-hub" style={{ borderColor: color, color }}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
            <path d="M9 1.5 16 9l-7 7.5L2 9l7-7.5ZM2 9h14M9 1.5v15" />
          </svg>
        </span>
        <div className="wx-person-id">
          <h2>{hub.label}</h2>
          <p>
            {hub.hubKind === 'follows' ? 'An account you both follow' : `Shared ${hub.hubKind ?? 'group'}`}
            {hub.size ? ` · ${plural(hub.size, 'person', 'people')}` : ''}
          </p>
        </div>
        <button type="button" className="wx-icon-btn" onClick={onClose} aria-label="Close details" title="Close (Esc)">
          <IconClose />
        </button>
      </header>
      <div className="wx-panel-body">
        <section className="wx-section">
          <h3 className="wx-label">In your web · {members.length}</h3>
          {members.length === 0 ? (
            <p className="wx-note">No members are loaded at this depth.</p>
          ) : (
            <ul className="wx-intros">
              {members.slice(0, 60).map((m) => (
                <li key={m.id}>
                  <button type="button" className="wx-intro" onClick={() => onPick(m.id, m.label)}>
                    <span className="wx-hop" style={hopBadgeStyle(m.hop)}>{m.hop === 0 ? 'You' : (m.hop ?? '–')}</span>
                    <span className="wx-step-text">
                      <span>{m.label}</span>
                      {roleLine(m) && <span>{roleLine(m)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </aside>
  );
}
