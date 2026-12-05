'use client';

import { useEffect, useState } from 'react';
import type { CompanyReach, CompanySummary } from '@/lib/api-client';
import type { HubId, PersonId } from '@/lib/types';
import type { ExplorerSource } from './dev-fixture';
import { ConfDot, PanelState, TieChip } from './bits';
import { IconChevron, IconClose, IconSearch, IconSend } from './icons';
import { hopBadgeStyle, plural } from './meta';
import { ViaTag } from './OutreachPanel';
import { useLoad } from './useLoad';

type ReachPerson = CompanyReach['people'][number];

interface Props {
  source: ExplorerSource;
  viewerId: PersonId | null;
  reloadKey: number;
  active: boolean;
  selectedId: string | null;
  onPick: (id: PersonId, name?: string) => void;
  onDraft: (p: ReachPerson) => void;
  /** Light these people in the web (null clears) and select the company hub when the web has it. */
  onCompany: (c: { hubId: HubId; label: string; personIds: PersonId[] } | null) => void;
}

/** Company search: who do I know at X, and who can get me in. */
export function CompaniesPanel({ source, viewerId, reloadKey, active, selectedId, onPick, onDraft, onCompany }: Props) {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<{ viewer: PersonId; c: CompanySummary } | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(q.trim()), 180);
    return () => window.clearTimeout(t);
  }, [q]);

  const picked = chosen && chosen.viewer === viewerId ? chosen.c : null;
  const list = useLoad(viewerId ? `${viewerId}|${query}|${reloadKey}` : '', () => source.companies(viewerId!, query || undefined, 12));
  const reach = useLoad(viewerId && picked ? `${viewerId}|${picked.hubId}|${reloadKey}` : '', () => source.company(viewerId!, picked!.hubId));

  // Drive the web from the loaded company.
  const reachData = reach.data;
  useEffect(() => {
    if (!active) return;
    if (picked && reachData) onCompany({ hubId: picked.hubId, label: reachData.company?.label ?? picked.label, personIds: (reachData.people ?? []).map((p) => p.person.id) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once per loaded company
  }, [active, picked, reachData]);

  const back = () => {
    setChosen(null);
    onCompany(null);
  };

  if (picked) {
    const people = reachData?.people ?? [];
    const know = people.filter((p) => p.hop <= 1);
    const intro = people.filter((p) => p.hop > 1);
    const summary = reachData?.company ?? picked;
    return (
      <div className="wx-mode">
        <header className="wx-mode-head wx-mode-head-row">
          <button type="button" className="wx-icon-btn" onClick={back} aria-label="Back to all companies" title="Back to all companies">
            <IconChevron style={{ transform: 'rotate(90deg)' }} />
          </button>
          <div>
            <h2>{summary.label}</h2>
            <p className="wx-note">
              {reachData ? `${plural(know.length, 'person', 'people')} you know · ${intro.length} one intro away` : 'Finding your way in…'}
            </p>
          </div>
        </header>
        <PanelState loading={reach.loading} error={reach.error} onRetry={reach.retry} empty={reachData && people.length === 0 && 'No one within two steps works here yet.'} rows={3} />
        {know.length > 0 && <ReachGroup title="You know" people={know} selectedId={selectedId} onPick={onPick} onDraft={onDraft} />}
        {intro.length > 0 && <ReachGroup title="One intro away" people={intro} selectedId={selectedId} onPick={onPick} onDraft={onDraft} />}
      </div>
    );
  }

  const companies = list.data ?? [];
  const max = Math.max(1, ...companies.map((c) => (c.direct ?? 0) + (c.reachable ?? 0)));
  return (
    <div className="wx-mode">
      <header className="wx-mode-head">
        <h2>Who can get you in</h2>
      </header>
      <div className="wx-search" role="search">
        <IconSearch className="wx-search-icon" />
        <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a company" aria-label="Search a company" autoComplete="off" spellCheck={false} />
        {q && (
          <button type="button" className="wx-search-clear" aria-label="Clear search" onClick={() => setQ('')}>
            <IconClose />
          </button>
        )}
      </div>
      <div className="wx-label-row">
        <h3 className="wx-label">{query ? 'Matches' : 'Most reachable'}</h3>
        <span className="wx-note">know · one intro away</span>
      </div>
      <PanelState loading={list.loading || !viewerId} error={list.error} onRetry={list.retry} rows={5}
        empty={list.data && companies.length === 0 && (query ? `No company matching “${query}” within two steps.` : 'No companies found in your web yet.')} />
      {companies.length > 0 && (
        <ul className="wx-companies">
          {companies.map((c) => (
            <li key={c.hubId}>
              <button type="button" onClick={() => viewerId && setChosen({ viewer: viewerId, c })}>
                <span className="wx-co-name">{c.label}</span>
                <span className="wx-mono wx-co-nums" title={`${c.direct} you know directly, ${c.reachable} more one intro away`}>
                  <b>{c.direct}</b> · {c.reachable}
                </span>
                <span className="wx-bar" aria-hidden>
                  <span style={{ width: `${Math.max(4, Math.round((((c.direct ?? 0) + (c.reachable ?? 0)) / max) * 100))}%` }} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReachGroup({ title, people, selectedId, onPick, onDraft }: { title: string; people: ReachPerson[] } & Pick<Props, 'selectedId' | 'onPick' | 'onDraft'>) {
  return (
    <section className="wx-section">
      <h3 className="wx-label">{title} · {people.length}</h3>
      <ul className="wx-cards">
        {people.map((p) => (
          <li key={p.person.id} className="wx-ocard" data-active={selectedId === p.person.id || undefined}>
            <div className="wx-ocard-row">
              <button type="button" className="wx-ocard-main" onClick={() => onPick(p.person.id, p.person.name)} title="Show in the web and light the path">
                <span className="wx-hop" style={hopBadgeStyle(p.hop)}>{p.hop}</span>
                <span className="wx-step-text">
                  <span>{p.person.name}</span>
                  {p.person.position && <span>{p.person.position}</span>}
                </span>
                <ConfDot level={p.confidence} />
              </button>
              <button type="button" className="wx-icon-btn" onClick={() => onDraft(p)} aria-label={`Draft a message about ${p.person.name}`} title={p.via && p.hop > 1 ? `Draft an intro request to ${p.via.name}` : 'Draft a message'}>
                <IconSend />
              </button>
            </div>
            {((p.hop > 1 && p.via) || p.tie) && (
              <div className="wx-tags">
                {p.hop > 1 && p.via && <ViaTag via={p.via} onPick={onPick} />}
                <TieChip tie={p.tie} />
              </div>
            )}
            {p.pathLabel && <p className="wx-ocard-reason">{p.pathLabel}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
