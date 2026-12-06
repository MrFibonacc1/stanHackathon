'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { NicheCloseness, PeopleResult } from '@/lib/api-client';
import type { FieldId, GraphData, PersonId } from '@/lib/types';
import type { ExplorerSource } from './dev-fixture';
import { IconChevron, IconClose, IconSearch } from './icons';
import { FIELD_IDS, FIELD_LABELS, PANEL_MODES, hopBadgeStyle, ordinal, roleLine, webOption, type PanelMode } from './meta';

type Hit = PeopleResult['people'][number];

interface Props {
  source: ExplorerSource;
  viewerId: PersonId | null;
  graph: GraphData | null;
  loading: boolean;
  maxHops: 1 | 2 | 3;
  onMaxHops: (h: 1 | 2 | 3) => void;
  fields: FieldId[];
  onFields: (f: FieldId[]) => void;
  niches: NicheCloseness[] | null;
  onPick: (id: PersonId, name?: string) => void;
  onClear: () => void;
  mode: PanelMode;
  onMode: (m: PanelMode) => void;
  colorBy: 'hop' | 'role';
  onColorBy: (c: 'hop' | 'role') => void;
  /** The other modes' views (kept mounted by the parent, hidden when inactive). */
  children?: ReactNode;
  /** On small screens, the sheet folds away whenever this changes to a new non-empty value (a pick). */
  collapseKey?: string | null;
  /** The active lens's ranked list; replaces the reach summary while a lens is on. */
  lensSlot?: ReactNode;
}

export function LeftPanel({ source, viewerId, graph, loading, maxHops, onMaxHops, fields, onFields, niches, onPick, onClear, mode, onMode, colorBy, onColorBy, children, collapseKey, lensSlot }: Props) {
  const [open, setOpen] = useState(false); // bottom-sheet state on small screens
  const asideRef = useRef<HTMLElement>(null);
  // Wide screens: the panel can be minimized to a small pill; remembered in this browser.
  const [mini, setMini] = useState(false);
  useEffect(() => {
    let min = false;
    try { min = localStorage.getItem('weft.web.panel') === 'min'; } catch { /* blocked */ }
    if (min) void Promise.resolve().then(() => setMini(true));
  }, []);
  useEffect(() => {
    // Give the web the panel's space while it is minimized (centred views and the legend read this).
    const root = asideRef.current?.closest<HTMLElement>('.wx');
    if (!root) return;
    if (mini) root.style.setProperty('--x-left-w', '96px'); else root.style.removeProperty('--x-left-w');
  }, [mini]);
  const setMinimized = (v: boolean) => {
    setMini(v);
    try { localStorage.setItem('weft.web.panel', v ? 'min' : 'open'); } catch { /* blocked */ }
  };
  // A pick on a phone shows the person sheet: fold this one away so it does not cover it.
  const [lastKey, setLastKey] = useState(collapseKey);
  if (collapseKey !== lastKey) {
    setLastKey(collapseKey);
    if (collapseKey) setOpen(false);
  }
  useEffect(() => {
    const el = asideRef.current;
    if (!collapseKey || !el || !window.matchMedia('(max-width: 900px)').matches) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && el.contains(active)) active.blur(); // :focus-within also holds it open
  }, [collapseKey]);
  const reach = graph?.stats.reachable;
  const within = reach ? reach[1] + (maxHops >= 2 ? reach[2] : 0) + (maxHops >= 3 ? reach[3] : 0) : 0;
  const shown = graph ? graph.nodes.filter((n) => n.kind === 'person' && n.hop !== 0).length : 0;

  const toggleField = (f: FieldId) => onFields(fields.includes(f) ? fields.filter((x) => x !== f) : [...fields, f]);

  return (
    <aside ref={asideRef} className="wx-left wx-glass" data-open={open || undefined} data-mode={mode} data-mini={mini || undefined} aria-label="Web controls and views">
      {mini ? (
        <button type="button" className="wx-left-show" onClick={() => setMinimized(false)} aria-label="Show the panel" title="Show the panel">
          <IconChevron style={{ transform: 'rotate(-90deg)' }} /> Panel
        </button>
      ) : (<>
      <button type="button" className="wx-left-min" onClick={() => setMinimized(true)} aria-label="Minimize the panel" title="Minimize">
        <IconChevron style={{ transform: 'rotate(90deg)' }} />
      </button>
      <button type="button" className="wx-sheet-handle" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Collapse panel' : 'Expand panel'}>
        <IconChevron style={{ transform: open ? 'none' : 'rotate(180deg)' }} />
      </button>
      <nav className="wx-modes" role="tablist" aria-label="View">
        {PANEL_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            data-active={mode === m.id || undefined}
            title={m.hint}
            onClick={() => {
              onMode(m.id);
              setOpen(true);
            }}
          >
            {m.label}
          </button>
        ))}
      </nav>
      <div className="wx-mode" hidden={mode !== 'web'}>
      <SearchBox source={source} viewerId={viewerId} onPick={onPick} onClear={onClear} webLabel={graph ? webOption(graph.web).label : 'this'} />

      {lensSlot}
      <section className="wx-section" hidden={!!lensSlot}>
        {graph ? (
          <>
            <div className="wx-stat">
              <span className="wx-stat-num">{within.toLocaleString()}</span>
              <span className="wx-stat-label">
                {within === 1 ? 'person' : 'people'} within {maxHops} {maxHops === 1 ? 'step' : 'steps'}
              </span>
            </div>
            <div className="wx-reach" aria-label="People by distance">
              {([1, 2, 3] as const).map((h) => (
                <div key={h} data-off={h > maxHops || undefined}>
                  <span className="wx-mono">{(reach?.[h] ?? 0).toLocaleString()}</span>
                  <span>{ordinal(h)}</span>
                </div>
              ))}
            </div>
            {(graph.stats.truncated || fields.length > 0) && shown < within && (
              <p className="wx-note">
                Showing {shown.toLocaleString()} of them{fields.length ? ' in the chosen fields' : ''}. Search finds anyone.
              </p>
            )}
          </>
        ) : (
          <div className="wx-skel" style={{ height: 76 }} />
        )}
      </section>

      <section className="wx-section">
        <h2 className="wx-label">Depth</h2>
        <div className="wx-seg" role="radiogroup" aria-label="Hop depth">
          {([1, 2, 3] as const).map((h) => (
            <button key={h} type="button" role="radio" aria-checked={maxHops === h} data-active={maxHops === h || undefined} onClick={() => onMaxHops(h)}>
              <span className="wx-mono">{h}</span>
              <span>{ordinal(h)}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="wx-section">
        <h2 className="wx-label">Colour people by</h2>
        <div className="wx-seg" role="radiogroup" aria-label="Colour people by">
          <button type="button" role="radio" aria-checked={colorBy === 'hop'} data-active={colorBy === 'hop' || undefined} onClick={() => onColorBy('hop')} title="Brighter means closer to you">
            Distance
          </button>
          <button type="button" role="radio" aria-checked={colorBy === 'role'} data-active={colorBy === 'role' || undefined} onClick={() => onColorBy('role')} title="Bridge, anchor, explorer or dormant, for your direct contacts">
            Role
          </button>
        </div>
      </section>

      <section className="wx-section">
        <div className="wx-label-row">
          <h2 className="wx-label">Fields</h2>
          {fields.length > 0 && (
            <button type="button" className="wx-link" onClick={() => onFields([])}>
              Clear
            </button>
          )}
        </div>
        <div className="wx-chips">
          {FIELD_IDS.map((f) => (
            <button key={f} type="button" className="wx-chip" aria-pressed={fields.includes(f)} onClick={() => toggleField(f)}>
              {FIELD_LABELS[f]}
            </button>
          ))}
        </div>
      </section>

      <section className="wx-section">
        <h2 className="wx-label">Closest niches</h2>
        {niches === null ? (
          <div className="wx-skel" style={{ height: 120 }} />
        ) : niches.length === 0 ? (
          <p className="wx-note">No fields detected yet.</p>
        ) : (
          <ul className="wx-niches">
            {niches.slice(0, 6).map((n) => (
              <li key={n.field}>
                <button type="button" className="wx-niche-head" aria-pressed={fields.includes(n.field)} onClick={() => toggleField(n.field)} title="Filter the web to this field">
                  <span>{n.label}</span>
                  <span className="wx-mono wx-niche-counts" title="1st / 2nd / 3rd degree">
                    {n.counts[1]} · {n.counts[2]} · {n.counts[3]}
                  </span>
                </button>
                <div className="wx-bar" aria-hidden>
                  <span style={{ width: `${Math.round(Math.max(0.04, Math.min(1, n.closeness)) * 100)}%` }} />
                </div>
                {n.doorOpeners.length > 0 && (
                  <p className="wx-openers">
                    via{' '}
                    {n.doorOpeners.slice(0, 2).map((d, i) => (
                      <span key={d.id}>
                        {i > 0 && ', '}
                        <button type="button" className="wx-link" onClick={() => onPick(d.id, d.name)} title={`Opens ${d.opens} people in ${n.label}`}>
                          {d.name}
                        </button>
                        <span className="wx-mono"> {d.opens}</span>
                      </span>
                    ))}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
      {children}
      {loading && <span className="wx-sr" role="status">Loading the web</span>}
      </>)}
    </aside>
  );
}

function SearchBox({ source, viewerId, onPick, onClear, webLabel }: Pick<Props, 'source' | 'viewerId' | 'onPick' | 'onClear'> & { webLabel: string }) {
  const [q, setQ] = useState('');
  const [result, setResult] = useState<{ q: string; hits: Hit[] } | null>(null);
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const query = q.trim();

  useEffect(() => {
    if (!viewerId || query.length < 2) return;
    let off = false;
    const t = window.setTimeout(() => {
      source
        .people(viewerId, { search: query, limit: 8 })
        .then((r) => {
          if (!off) {
            setResult({ q: query, hits: r.people });
            setActive(0);
          }
        })
        .catch(() => {
          if (!off) setResult({ q: query, hits: [] });
        });
    }, 160);
    return () => {
      off = true;
      window.clearTimeout(t);
    };
  }, [source, viewerId, query]);

  // "/" focuses search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const hits = query.length >= 2 && result ? result.hits : [];
  const settled = query.length >= 2 && result?.q === query;
  const showList = focused && query.length >= 2 && (hits.length > 0 || settled);

  const choose = (h: Hit) => {
    onPick(h.id, h.name);
    setQ(h.name);
    setFocused(false);
    inputRef.current?.blur();
  };

  return (
    <div className="wx-search" role="search">
      <IconSearch className="wx-search-icon" />
      <input
        ref={inputRef}
        type="text"
        value={q}
        placeholder="Find a person"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && hits[active] ? `${listId}-${active}` : undefined}
        aria-label="Find a person"
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          setQ(e.target.value);
          setFocused(true);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(hits.length - 1, a + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === 'Enter') {
            if (hits[active]) choose(hits[active]);
          } else if (e.key === 'Escape') {
            if (q) setQ('');
            else inputRef.current?.blur();
            onClear();
          }
        }}
      />
      {q ? (
        <button type="button" className="wx-search-clear" aria-label="Clear search" onMouseDown={(e) => e.preventDefault()} onClick={() => { setQ(''); inputRef.current?.focus(); }}>
          <IconClose />
        </button>
      ) : (
        <kbd className="wx-kbd" aria-hidden>/</kbd>
      )}
      {showList && (
        <ul id={listId} role="listbox" className="wx-results">
          {hits.length === 0 ? (
            <li className="wx-results-empty">No one called “{query}” in {webLabel === 'All' ? 'your webs' : `the ${webLabel} web`}.</li>
          ) : (
            hits.map((h, i) => (
              <li
                key={h.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                data-active={i === active || undefined}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(h);
                }}
              >
                <span className="wx-hop" style={hopBadgeStyle(h.hop)}>{h.hop ?? '–'}</span>
                <span className="wx-result-text">
                  <span>{h.name}</span>
                  <span>{roleLine(h) || (h.hop ? `${ordinal(h.hop)} degree` : 'outside 3 steps')}</span>
                </span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
