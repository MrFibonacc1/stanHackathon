'use client';

import { useState, useSyncExternalStore } from 'react';
import type { GraphNode, PersonId } from '@/lib/types';
import { IconClose } from '@/components/explorer/icons';
import { avatarStyle, hopBadgeStyle, initials, ordinal } from '@/components/explorer/meta';
import { groupCount, groupTitle, lite, RING_NAMES, type Group, type Lite, type WebModel } from './model';

const PAGE = 40;

export interface CardActions {
  onPick: (id: PersonId, name?: string) => void;
  onDraft: (person: Lite, via?: Lite) => void;
}

/** A person as a calm card: avatar, name, role at company, distance chip, "via" and two actions. */
export function PersonCard({ n, via, selected, onPick, onDraft }: { n: GraphNode; via?: GraphNode; selected?: boolean } & CardActions) {
  const sub = [n.position, n.company].filter(Boolean).join(' · ');
  return (
    <li className="wv-card" data-active={selected || undefined}>
      <button type="button" className="wv-card-main" onClick={() => onPick(n.id, n.label)} aria-label={`Select ${n.label}`}>
        <span className="wx-avatar wx-avatar-sm" style={avatarStyle(n.hop)} aria-hidden>{initials(n.label)}</span>
        <span className="wv-card-text">
          <span className="wv-card-name">{n.label}</span>
          {sub && <span className="wv-card-sub">{sub}</span>}
          {via && <span className="wv-card-via">via {via.label}</span>}
        </span>
        {n.hop != null && <span className="wx-hop" style={hopBadgeStyle(n.hop)}>{ordinal(n.hop)}</span>}
      </button>
      <button type="button" className="wv-mini" onClick={() => onDraft(lite(n), via && via.hop !== 0 ? lite(via) : undefined)}>
        {via && via.hop !== 0 ? 'Draft intro' : 'Draft message'}
      </button>
    </li>
  );
}

/** Everyone in one group bubble, as a scrolling list of cards. */
export function GroupCards({ group, model, selectedId, subtitle, onClose, onPick, onDraft, onDeeper }: { group: Group; model: WebModel; selectedId: string | null; subtitle?: string; onClose: () => void; onDeeper?: () => void } & CardActions) {
  const [shown, setShown] = useState(PAGE);
  const people = group.people;
  return (
    <aside className="wv-cards wx-glass" aria-label={groupTitle(group)}>
      <header>
        <div>
          <h2>{group.kind === 'more' ? `Everyone else · ${groupCount(group).toLocaleString()}` : group.label}</h2>
          <p>
            {subtitle ?? RING_NAMES[group.hop] ?? 'Further'}
            {group.kind !== 'more' && ` · ${people.length.toLocaleString()} ${people.length === 1 ? 'person' : 'people'}`}
          </p>
        </div>
        <button type="button" className="wx-icon-btn" onClick={onClose} aria-label="Close list" title="Close">
          <IconClose />
        </button>
      </header>
      <ul className="wv-card-list">
        {people.slice(0, shown).map((n) => (
          <PersonCard key={n.id} n={n} via={model.via.get(n.id)} selected={n.id === selectedId} onPick={onPick} onDraft={onDraft} />
        ))}
      </ul>
      {people.length > shown && (
        <button type="button" className="wx-btn wv-more" onClick={() => setShown((s) => s + PAGE * 2)}>
          Show {Math.min(PAGE * 2, people.length - shown)} more
        </button>
      )}
      {group.hidden > 0 && (
        <p className="wv-note">
          {group.hidden.toLocaleString()} more {group.hidden === 1 ? 'is' : 'are'} not loaded in this view. Search by name to find anyone.
          {onDeeper && people.length === 0 && (
            <>
              {' '}
              <button type="button" className="wx-link" onClick={onDeeper}>Load depth 3</button>
            </>
          )}
        </p>
      )}
    </aside>
  );
}

// ---- one-line hint, shown the first time each view opens
const listeners = new Set<() => void>();
const dismissed = new Set<string>();
const hintKey = (view: string) => `weft.hint.${view}`;
function readHint(view: string): boolean {
  if (dismissed.has(view)) return false;
  try {
    return localStorage.getItem(hintKey(view)) !== 'off';
  } catch {
    return true;
  }
}
export function ViewHint({ view }: { view: 'rings' | 'columns' }) {
  const show = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => readHint(view),
    () => false,
  );
  if (!show) return null;
  return (
    <div className="wv-hint" role="status">
      <span>Each circle shows your closest people first; the rest sit in groups. Click a group to see everyone in it, or switch to 2D to see your whole web.</span>
      <button
        type="button"
        className="wx-icon-btn"
        aria-label="Dismiss hint"
        title="Dismiss"
        onClick={() => {
          dismissed.add(view);
          try {
            localStorage.setItem(hintKey(view), 'off');
          } catch {
            /* private mode */
          }
          listeners.forEach((l) => l());
        }}
      >
        <IconClose />
      </button>
    </div>
  );
}
