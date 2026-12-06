'use client';

import { ArrowRight, Check, Send, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, ApiError, type IntroRequest, type PersonLite } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Avatar, Button, Spinner, buttonClass } from '@/components/ui';
import { AlertIcon } from '@/components/ui/icons';
import { Modal } from '@/components/campaigns/Modal';
import { fieldClass } from '@/components/campaigns/bits';
import { InviteDialog } from '@/components/invites/InviteDialog';
import { NOTE_MAX, displayName, errMessage, firstName, introsHref, tokenFor, usd } from './shared';
import { loadOutgoing, rememberIntro } from './useOutgoingIntros';
import { sharedUploaders } from '@/components/shell/uploaders';

type Person = Pick<PersonLite, 'id' | 'name'> & Partial<Pick<PersonLite, 'isUploader' | 'company' | 'position'>>;

type State =
  | { s: 'idle' }
  | { s: 'busy' }
  | { s: 'sent'; intro: IntroRequest }
  | { s: 'error'; message: string; notMember: boolean }
  | { s: 'already'; message: string };

/**
 * "Ask for an intro": sends a real intro request through the mutual connection (`via`).
 * The mutual approves (and may vouch for you), then the person you want to meet accepts.
 */
export function AskIntroDialog({ viewerId, viewerName, target, via, onClose }: {
  viewerId: PersonId;
  viewerName?: string;
  target: Person;
  via?: Person | null;
  onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const [state, setState] = useState<State>({ s: 'idle' });
  const [inviting, setInviting] = useState(false);
  const [viewerIsSeed, setViewerIsSeed] = useState<boolean | undefined>(undefined);
  const viaFirst = via ? firstName(via.name) : null;
  const targetFirst = firstName(target.name);
  // Known up front: the mutual is not a member, so they cannot approve yet.
  const viaNotMember = via?.isUploader === false;

  useEffect(() => {
    let alive = true;
    sharedUploaders()
      .then((list) => { if (alive) setViewerIsSeed(list.find((u) => u.id === viewerId)?.isSeed ?? false); })
      .catch(() => {});
    return () => { alive = false; };
  }, [viewerId]);

  const send = async () => {
    setState({ s: 'busy' });
    try {
      const intro = await api.requestIntro({
        viewer: viewerId,
        token: tokenFor(viewerId),
        target: target.id,
        introducer: via?.id,
        note: note.trim() ? note.trim().slice(0, NOTE_MAX) : undefined,
      });
      rememberIntro(viewerId, intro);
      setState({ s: 'sent', intro });
    } catch (e) {
      const message = errMessage(e, 'Could not send the request. Try again.');
      if (e instanceof ApiError && e.status === 409 && /already introduced/i.test(message)) {
        void loadOutgoing(viewerId, true);
        setState({ s: 'already', message });
        return;
      }
      const notMember = e instanceof ApiError && e.status === 409 && /not on Stan Campaigns|invite/i.test(message);
      setState({ s: 'error', message, notMember });
    }
  };

  if (inviting && via) {
    return (
      <InviteDialog
        target={{ id: via.id, name: via.name }}
        viewerId={viewerId}
        viewerName={viewerName}
        viewerIsSeed={viewerIsSeed}
        onClose={onClose}
      />
    );
  }

  const sent = state.s === 'sent' ? state.intro : null;
  const already = state.s === 'already';
  const targetName = displayName(target.name);
  const offerInvite = !!via && (viaNotMember || (state.s === 'error' && state.notMember));

  // Portalled to <body> so host styles (the explorer's button reset, its stacking) do not leak in.
  return createPortal(
    <Modal
      title={sent ? 'Request sent' : already ? `Already introduced to ${targetFirst}` : viaFirst ? `Ask ${viaFirst} to introduce you` : `Ask to meet ${targetFirst}`}
      subtitle={
        sent || already
          ? null
          : viaFirst
            ? <>{viaFirst} knows {targetName}. They approve first, then {targetFirst} decides.</>
            : <>{targetName} decides. If you share a mutual connection, Stan Campaigns asks them first.</>
      }
      onClose={onClose}
      footer={
        sent || already ? (
          <>
            <Button variant="secondary" onClick={onClose}>Done</Button>
            <Link href={introsHref(viewerId)} className={buttonClass('primary')}>
              See your intros <ArrowRight size={16} aria-hidden />
            </Link>
          </>
        ) : offerInvite ? (
          <>
            <Button variant="secondary" onClick={onClose}>Not now</Button>
            <Button onClick={() => setInviting(true)}>
              <UserPlus size={16} aria-hidden /> Invite {viaFirst}
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button onClick={send} disabled={state.s === 'busy'}>
              {state.s === 'busy' ? <Spinner size={15} label="Sending" /> : <Send size={16} aria-hidden />}
              {state.s === 'error' ? 'Try again' : 'Send request'}
            </Button>
          </>
        )
      }
    >
      <Path you={viewerName} via={sent ? sent.introducer : via ?? null} target={target} />

      {sent ? (
        <div className="mt-5 flex flex-col gap-3 text-[14px] leading-[21px]">
          <p className="flex items-start gap-2 text-text">
            <Check size={16} className="mt-[3px] shrink-0 text-success" aria-hidden />
            {sent.status === 'awaiting_introducer' && sent.introducer
              ? <>Sent to {displayName(sent.introducer.name)}. Once they approve, {targetFirst} gets it.</>
              : <>Sent to {displayName(sent.target.name)}. You already know each other, so no middle step.</>}
          </p>
          {sent.why.length > 0 && (
            <ul className="flex flex-col gap-1 text-[13px] text-muted">
              {sent.why.slice(0, 3).map((w) => <li key={w}>· {w}</li>)}
            </ul>
          )}
          {sent.introducer && (
            <p className="text-[12.5px] text-faint">
              If {targetFirst} accepts: {usd(sent.incentive.introducerUsd)} for {firstName(sent.introducer.name)}, {usd(sent.incentive.targetUsd)} for {targetFirst}
              {sent.incentive.final ? '' : ' · placeholder amounts, not final'}
            </p>
          )}
        </div>
      ) : already ? (
        <p className="mt-5 flex items-start gap-2 text-[14px] leading-[21px] text-text">
          <Check size={16} className="mt-[3px] shrink-0 text-success" aria-hidden />
          <span>You and {targetName} are already introduced, so there is nothing to ask. Say hello wherever you two talk.</span>
        </p>
      ) : offerInvite ? (
        <div className="mt-5 rounded-md bg-surface-2 px-3.5 py-3 text-[14px] leading-[21px] text-muted">
          {state.s === 'error' ? state.message : <>{displayName(via?.name)} is not on Stan Campaigns yet, so they cannot approve. Invite them first, then ask again.</>}
        </div>
      ) : (
        <>
          <label className="mt-5 flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between text-[13px] font-medium text-muted">
              <span>A short note{viaFirst ? ` for ${viaFirst} and ${targetFirst}` : ''} · optional</span>
              <span className="num text-[11.5px] text-faint">{note.length}/{NOTE_MAX}</span>
            </span>
            <textarea
              value={note}
              maxLength={NOTE_MAX}
              rows={3}
              onChange={(e) => setNote(e.target.value)}
              placeholder={`e.g. Would love 15 minutes to hear how ${targetFirst} got started.`}
              className={`${fieldClass} resize-none`}
            />
          </label>
          {state.s === 'error' && (
            <p role="alert" className="mt-3 flex items-start gap-2 text-[14px] leading-[20px] text-danger">
              <AlertIcon className="mt-[3px] shrink-0" />
              {state.message}
            </p>
          )}
        </>
      )}
    </Modal>,
    document.body,
  );
}

/** You → mutual → target, small. */
export function Path({ you, via, target, youLabel = 'You' }: { you?: string; via: Person | null; target: Person; youLabel?: string }) {
  const nodes = [{ id: 'you', name: you || youLabel, label: youLabel, you: true }, ...(via ? [{ id: via.id, name: via.name, label: displayName(via.name), you: false }] : []), { id: target.id, name: target.name, label: displayName(target.name), you: false }];
  return (
    <ol className="flex flex-wrap items-center gap-y-1.5 text-[12.5px] leading-4" aria-label="Path">
      {nodes.map((n, i) => (
        <li key={`${n.id}-${i}`} className="flex min-w-0 items-center">
          {i > 0 && <span aria-hidden className="mx-1.5 h-px w-4 shrink-0 bg-accent" />}
          <span className={`flex min-w-0 items-center gap-1.5 rounded-pill py-0.5 pl-0.5 pr-2 ${n.you ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-text'}`}>
            <Avatar name={n.name} person={n} size={20} you={n.you} className={n.you ? 'ring-0' : undefined} />
            <span className="max-w-[10rem] truncate font-medium">{n.label}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
