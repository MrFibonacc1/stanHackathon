'use client';

import { useState } from 'react';
import type { OutreachTarget, PersonLite } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import type { ExplorerSource } from './dev-fixture';
import { ConfDot, CopyButton, PanelState, RoleChip, TieChip } from './bits';
import { IconChevron, IconSend } from './icons';
import { hopBadgeStyle, roleLine } from './meta';
import { useLoad } from './useLoad';

interface Props {
  source: ExplorerSource;
  viewerId: PersonId | null;
  reloadKey: number;
  selectedId: string | null;
  onPick: (id: PersonId, name?: string) => void;
  onDraft: (t: OutreachTarget) => void;
}

/** Ranked queue: who to reach next, direct contacts and people one intro away. */
export function OutreachPanel({ source, viewerId, reloadKey, selectedId, onPick, onDraft }: Props) {
  const { data, error, loading, retry } = useLoad(viewerId ? `${viewerId}|${reloadKey}` : '', () => source.outreach(viewerId!, 12));
  const [openId, setOpenId] = useState<string | null>(null);
  const list = data ?? [];

  return (
    <div className="wx-mode">
      <header className="wx-mode-head">
        <h2>Who to reach next</h2>
        <p className="wx-note">Ranked by how warm the route is and how much each person opens up for you.</p>
      </header>
      <PanelState loading={loading || !viewerId} error={error} onRetry={retry} empty={data && list.length === 0 && 'No suggestions yet. Upload more of your export and they will appear here.'} />
      {list.length > 0 && (
        <ol className="wx-cards">
          {list.map((t, i) => {
            const open = openId === t.person.id;
            const via = t.hop >= 2 ? t.via : undefined;
            return (
              <li key={`${t.person.id}-${i}`} className="wx-ocard" data-active={selectedId === t.person.id || undefined}>
                <button type="button" className="wx-ocard-main" onClick={() => onPick(t.person.id, t.person.name)} title="Show in the web and light the path">
                  <span className="wx-mono wx-rank">{i + 1}</span>
                  <span className="wx-step-text">
                    <span>{t.person.name}</span>
                    {roleLine(t.person) && <span>{roleLine(t.person)}</span>}
                  </span>
                  <ConfDot level={t.confidence} />
                  <span className="wx-hop" style={hopBadgeStyle(t.hop)}>{t.hop}</span>
                </button>
                {(via || t.role || t.tie) && (
                  <div className="wx-tags">
                    {via && <ViaTag via={via} onPick={onPick} />}
                    <RoleChip role={t.role} />
                    <TieChip tie={t.tie} />
                  </div>
                )}
                {t.reasons?.[0] && <p className="wx-ocard-reason">{t.reasons[0]}</p>}
                {open && (
                  <div className="wx-opener">
                    {t.reasons && t.reasons.length > 1 && (
                      <ul className="wx-why">
                        {t.reasons.slice(1, 3).map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    )}
                    {t.opener && <p className="wx-quote">{t.opener}</p>}
                    {t.opener && <CopyButton text={t.opener} label="Copy opener" />}
                  </div>
                )}
                <div className="wx-ocard-actions">
                  <button type="button" className="wx-mini" aria-expanded={open} onClick={() => setOpenId(open ? null : t.person.id)}>
                    <IconChevron style={{ transform: open ? 'rotate(180deg)' : 'none' }} /> {open ? 'Hide opener' : 'Opener'}
                  </button>
                  <button type="button" className="wx-mini wx-mini-strong" onClick={() => onDraft(t)}>
                    <IconSend /> Draft
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export function ViaTag({ via, onPick }: { via: PersonLite; onPick: (id: PersonId, name?: string) => void }) {
  return (
    <button type="button" className="wx-tag wx-tag-via" onClick={() => onPick(via.id, via.name)} title={`Show ${via.name}, who can introduce you`}>
      via <b>{via.name}</b>
    </button>
  );
}
