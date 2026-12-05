'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { DraftKind } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import type { ExplorerSource } from './dev-fixture';
import { copyText } from './bits';
import { IconCheck, IconClose, IconCopy, IconRetry, IconSpark } from './icons';
import { firstName, roleLine } from './meta';
import { termsLine, termsOf, useRewardTerms } from '@/components/invites/shared';
import { displayName, firstName as shownFirst } from '@/components/intros/shared';

export interface DraftCandidate { id: PersonId; name: string; reason?: string }
/** What the message modal opens with: who it is about, who could introduce, and which kind fits. */
export interface DraftSpec {
  target: { id: PersonId; name: string; company?: string; position?: string; isUploader?: boolean };
  candidates: DraftCandidate[];
  kind: DraftKind;
}

interface Props {
  source: ExplorerSource;
  viewerId: PersonId;
  viewerName: string;
  spec: DraftSpec;
  /** null while unknown. */
  aiEnabled: boolean | null;
  onClose: () => void;
}

const KIND_LABELS: Record<DraftKind, string> = { intro_request: 'Ask for an intro', direct: 'Message directly', reconnect: 'Reconnect' };

/** Local fallback, used at once while the server drafts and kept if the request fails. */
function template(kind: DraftKind, viewer: string, target: DraftSpec['target'], via: DraftCandidate | null): string {
  const me = firstName(viewer);
  const role = roleLine(target);
  const first = firstName(target.name);
  if (kind === 'intro_request' && via) {
    const how = via.reason ? ` (${via.reason})` : '';
    return `Hi ${firstName(via.name)},\n\nHope you are doing well. I am trying to get in touch with ${target.name}${role ? `, ${role}` : ''}, and I noticed you two are connected${how}.\n\nWould you be open to introducing us? I am happy to send a two-line note you can forward, so it takes you ten seconds.\n\nNo worries at all if the timing is off.\n\nThanks,\n${me}`;
  }
  if (kind === 'reconnect') {
    return `Hi ${first},\n\nIt has been a while. I would love to catch up and hear what you are working on${target.company ? ` at ${target.company}` : ''}. Do you have 15 minutes in the next week or two?\n\nThanks,\n${me}`;
  }
  return `Hi ${first},\n\nI came across your work${target.company ? ` at ${target.company}` : ''} and would love to ask you a couple of questions about it. Do you have 15 minutes in the next week or two?\n\nThanks,\n${me}`;
}

export function IntroModal({ source, viewerId, viewerName, spec, aiEnabled, onClose }: Props) {
  const titleId = useId();
  const { target, candidates } = spec;
  const kinds: DraftKind[] = candidates.length ? ['intro_request', 'direct', 'reconnect'] : ['direct', 'reconnect'];
  const [kind, setKind] = useState<DraftKind>(kinds.includes(spec.kind) ? spec.kind : kinds[0]);
  const [viaId, setViaId] = useState<string | null>(candidates[0]?.id ?? null);
  const via = kind === 'intro_request' ? (candidates.find((c) => c.id === viaId) ?? candidates[0] ?? null) : null;
  const [text, setText] = useState(() => template(kind, viewerName, target, via));
  const [goal, setGoal] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [res, setRes] = useState<{ key: string; origin: 'ai' | 'template' | 'local'; kept: boolean }>({ key: '', origin: 'local', kept: false });
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  // Intro requests for someone not on Stan Campaigns can tell the friend they may invite them (and earn the reward).
  const rewardTerms = useRewardTerms();
  const [withInvite, setWithInvite] = useState(true);
  const inviteLine =
    kind === 'intro_request' && via && target.isUploader === false
      ? `P.S. ${firstName(target.name)} is not on Stan Campaigns yet. If you are, you can invite them from their card in your web there and earn a reward when they join${termsOf(rewardTerms) ? `: ${termsLine(termsOf(rewardTerms))}` : ''}.`
      : null;
  const fullText = inviteLine && withInvite ? `${text.trimEnd()}\n\n${inviteLine}` : text;
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const dirty = useRef(false);
  const goalRef = useRef(goal);
  useEffect(() => {
    goalRef.current = goal;
  }, [goal]);

  // Ask the server for the draft (AI when it has a key, a template otherwise).
  const key = `${kind}|${via?.id ?? ''}|${attempt}`;
  useEffect(() => {
    let off = false;
    source
      .draft({ viewer: viewerId, target: target.id, introducer: via?.id, kind, goal: goalRef.current.trim() || undefined })
      .then((r) => {
        if (off) return;
        const usable = typeof r?.text === 'string' && r.text.trim().length > 0;
        if (usable && !dirty.current) setText(r.text);
        setRes({ key, origin: usable ? (r.source === 'ai' ? 'ai' : 'template') : 'local', kept: usable && dirty.current });
      })
      .catch(() => {
        if (!off) setRes({ key, origin: 'local', kept: false });
      });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key covers kind, introducer and regenerate
  }, [source, viewerId, target.id, key]);
  const loading = res.key !== key;

  const restart = (nextKind: DraftKind, nextVia: DraftCandidate | null) => {
    dirty.current = false;
    setText(template(nextKind, viewerName, target, nextKind === 'intro_request' ? nextVia : null));
  };

  useEffect(() => {
    areaRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const els = dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), select, textarea, input, a[href]');
        if (!els.length) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const copy = async () => {
    setCopied((await copyText(fullText)) ? 'ok' : 'fail');
    window.setTimeout(() => setCopied('idle'), 2200);
  };

  // Titles show a bare handle as "@handle"; the draft text keeps plain names.
  const title = kind === 'intro_request' && via ? `Ask ${shownFirst(via.name)} for an intro to ${shownFirst(target.name)}` : kind === 'reconnect' ? `Reconnect with ${shownFirst(target.name)}` : `Message ${shownFirst(target.name)}`;
  const originLabel = loading ? 'Drafting…' : res.origin === 'ai' ? 'Written by AI' : res.origin === 'template' ? 'Template' : 'Offline template';
  const originHint = loading
    ? 'Asking the server for a draft. You can already edit the text below.'
    : res.kept
      ? 'A new draft arrived, but your edits were kept.'
      : res.origin === 'ai'
        ? 'Drafted by AI from the path between you. It never invents facts beyond it.'
        : res.origin === 'template'
          ? 'A template built from the path between you. No AI was used.'
          : 'The draft service did not answer, so this is the built-in template.';

  return (
    <div className="wx-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} className="wx-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header>
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="wx-icon-btn" onClick={onClose} aria-label="Close">
            <IconClose />
          </button>
        </header>
        <div className="wx-seg wx-seg-kind" role="radiogroup" aria-label="Kind of message">
          {kinds.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              data-active={kind === k || undefined}
              onClick={() => {
                if (k === kind) return;
                setKind(k);
                restart(k, candidates.find((c) => c.id === viaId) ?? candidates[0] ?? null);
              }}
            >
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>
        {kind === 'intro_request' && candidates.length > 1 && (
          <label className="wx-field">
            <span className="wx-label">Send to</span>
            <select
              value={via?.id ?? ''}
              onChange={(e) => {
                const next = candidates.find((c) => c.id === e.target.value) ?? null;
                setViaId(next?.id ?? null);
                restart(kind, next);
              }}
            >
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {displayName(c.name)}
                  {c.reason ? ` (${c.reason})` : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="wx-field">
          <span className="wx-label">What you are hoping for · optional</span>
          <input type="text" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. advice on moving into product design" maxLength={160} />
        </label>
        <div className="wx-field">
          <div className="wx-label-row">
            <label className="wx-label" htmlFor={`${titleId}-msg`}>Message · edit freely</label>
            <span className="wx-badge" data-tone={loading ? 'busy' : res.origin === 'ai' ? 'ai' : res.origin === 'local' ? 'basic' : undefined} title={originHint}>
              {originLabel}
            </span>
          </div>
          <textarea
            id={`${titleId}-msg`}
            ref={areaRef}
            value={text}
            aria-busy={loading}
            onChange={(e) => {
              dirty.current = true;
              setText(e.target.value);
            }}
            rows={10}
            spellCheck
          />
        </div>
        {inviteLine && (
          <label className="wx-invite-ps">
            <input type="checkbox" checked={withInvite} onChange={(e) => setWithInvite(e.target.checked)} />
            <span>
              <b>Mention Stan Campaigns invites</b>
              <span className="wx-note" data-off={!withInvite || undefined}>{inviteLine}</span>
            </span>
          </label>
        )}
        <footer>
          <p className="wx-note" role="status">
            {copied === 'ok' ? 'Copied. Paste it wherever you two already talk.' : copied === 'fail' ? 'Could not copy. Select the text and copy it by hand.' : `${originHint} Nothing is sent from here.`}
          </p>
          <div className="wx-modal-actions">
            <button
              type="button"
              className="wx-btn"
              disabled={loading}
              onClick={() => {
                dirty.current = false;
                setAttempt((n) => n + 1);
              }}
              title={aiEnabled ? 'Write a fresh version with AI, using your goal if you gave one' : 'Build the draft again, using your goal if you gave one'}
            >
              {aiEnabled ? <IconSpark /> : <IconRetry />} {aiEnabled ? 'Rewrite with AI' : 'Regenerate'}
            </button>
            <button type="button" className="wx-btn wx-btn-primary" onClick={copy}>
              {copied === 'ok' ? <IconCheck /> : <IconCopy />} {copied === 'ok' ? 'Copied' : 'Copy'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
