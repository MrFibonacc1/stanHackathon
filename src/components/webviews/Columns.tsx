'use client';

import { Fragment, useMemo, useState } from 'react';
import type { PersonDetail } from '@/lib/api-client';
import type { GraphData, GraphNode, PathResult, PathStep, PersonId } from '@/lib/types';
import type { ExplorerSource } from '@/components/explorer/dev-fixture';
import { avatarStyle, initials, ordinal, plural } from '@/components/explorer/meta';
import { useLoad } from '@/components/explorer/useLoad';
import { GroupCards, ViewHint } from './GroupCards';
import { buildModel, lite, type Group, type Lite, type WebModel } from './model';
import './webviews.css';

export interface ColumnsProps {
  graph: GraphData;
  source: ExplorerSource;
  viewerId: PersonId;
  viewerName: string;
  selectedId: string | null;
  /** Details of the selected person (path, introducers); null while loading. */
  detail: PersonDetail | null;
  detailError: string | null;
  /** The route the person panel shows (warmest or shortest). */
  path: PathResult | null;
  onPick: (id: PersonId, name?: string) => void;
  onDraft: (person: Lite, via?: Lite) => void;
  onClear: () => void;
  /** Whether the person panel is showing next to the routes, and how to open it. */
  detailsOpen: boolean;
  onDetails: () => void;
}

type P = PathResult['people'][number];
interface Route { key: string; people: P[]; steps: PathStep[]; score: number; best: boolean; caption: string }

const pct = (s: number) => `${Math.round(s * 100)}%`;
const subOf = (p: { position?: string; company?: string }) => [p.position, p.company].filter(Boolean).join(' · ');

function Node({ p, hop, active, onPick, extra }: { p: Lite; hop?: number | null; active?: boolean; onPick: (id: PersonId, name?: string) => void; extra?: string }) {
  const sub = extra ?? subOf(p);
  return (
    <button type="button" className="wv-node" data-active={active || undefined} onClick={() => onPick(p.id, p.name)} title={[p.name, subOf(p)].filter(Boolean).join('\n')}>
      <span className="wx-avatar" style={avatarStyle(hop ?? 2)} aria-hidden>{initials(p.name)}</span>
      <span className="wv-node-text">
        <span>{p.name}</span>
        {sub && <span>{sub}</span>}
      </span>
    </button>
  );
}

function Conn({ label, rail, first, last, none, style }: { label?: string; rail?: 'left' | 'right'; first?: boolean; last?: boolean; none?: boolean; style?: React.CSSProperties }) {
  return (
    <div className="wv-conn" style={style} data-rail={rail} data-first={first || undefined} data-last={last || undefined} data-none={none || undefined}>
      {label && <span className="wv-conn-label" title={label}>{label}</span>}
    </div>
  );
}

/** A route map: You → your friends → who they know → the person you want to reach. */
export function Columns(props: ColumnsProps) {
  const { graph, selectedId } = props;
  const model = useMemo(() => buildModel(graph), [graph]);
  const target = selectedId && !selectedId.startsWith('hub:') && selectedId !== graph.viewerId ? selectedId : null;
  return (
    <div className="wv">
      {target ? <Routes {...props} model={model} target={target} /> : <Overview {...props} model={model} />}
    </div>
  );
}

// ---------------------------------------------------------------- with a target: up to four routes
function Routes({ model, target, detail, detailError, path, viewerName, onPick, onDraft, onClear, detailsOpen, onDetails }: ColumnsProps & { model: WebModel; target: PersonId }) {
  const fresh = detail && detail.person.id === target ? detail : null;
  const routes = useMemo<Route[]>(() => {
    if (!fresh) return [];
    const out: Route[] = [];
    const seen = new Set<string>();
    const add = (r: PathResult, caption: string, best: boolean) => {
      if (!r.found || r.people.length < 2) return;
      const sig = r.people.map((p) => p.id).join('>');
      if (seen.has(sig)) return;
      seen.add(sig);
      out.push({ key: sig, people: r.people, steps: r.steps, score: r.score, best, caption });
    };
    const main = path && path.found ? path : fresh.path;
    add(main, `Best route · ${plural(main.hops, 'step')} · ${pct(main.score)} warm`, true);
    for (const intro of fresh.introducers) {
      if (out.length >= 4) break;
      add(intro.path, `Via ${intro.introducer.name.split(' ')[0]} · ${plural(intro.path.hops, 'step')}`, false);
    }
    return out;
  }, [fresh, path]);

  const targetNode = model.byId.get(target);
  const person: Lite | null = fresh ? { id: fresh.person.id, name: fresh.person.name, company: fresh.person.company, position: fresh.person.position, isUploader: fresh.person.isUploader } : targetNode ? lite(targetNode) : null;
  const name = person?.name ?? 'them';

  return (
    <div className="wv-cols">
      <div className="wv-cols-top">
        <p className="wv-cols-title">
          Routes to {name} {routes.length > 0 && <span>· {plural(routes.length, 'way')} in</span>}
        </p>
        <span className="wv-cols-actions">
          {!detailsOpen && <button type="button" className="wv-mini" onClick={onDetails}>Details</button>}
          <button type="button" className="wv-mini" onClick={onClear}>All suggestions</button>
        </span>
      </div>
      <div className="wv-cols-scroll">
        {detailError && !fresh ? (
          <div className="wv-empty" role="alert">
            <h2>Could not load routes</h2>
            <p>{detailError}</p>
          </div>
        ) : fresh && routes.length === 0 ? (
          <div className="wv-empty">
            <h2>No route to {name} in this web</h2>
            <p>Try another web type, like All, or ask a friend who knows them to join Stan Campaigns.</p>
          </div>
        ) : (
          <div className="wv-grid" role="list" aria-label={`Routes from you to ${name}`}>
            <span className="wv-colhead"><b>You</b></span>
            <span />
            <span className="wv-colhead"><b>Your friends</b></span>
            <span />
            <span className="wv-colhead"><b>Who they know</b></span>
            <span />
            <span className="wv-colhead"><b>Target</b></span>
            {!fresh ? (
              [0, 1, 2].map((i) => (
                <div key={i} className="wv-row">
                  <span className="wv-cell"><span className="wv-skel" /></span>
                  <Conn />
                  <span className="wv-cell"><span className="wv-skel" /></span>
                  <Conn />
                  <span className="wv-cell"><span className="wv-skel" /></span>
                  <Conn />
                  <span className="wv-cell"><span className="wv-skel" /></span>
                </div>
              ))
            ) : (
              <>
                <div className="wv-span" data-side="you" style={{ gridColumn: 1, gridRow: `2 / span ${routes.length}` }}>
                  <button type="button" className="wv-node" data-you onClick={() => model.viewer && onPick(model.viewer.id, model.viewer.label)}>
                    <span className="wx-avatar" aria-hidden>{initials(viewerName)}</span>
                    <span className="wv-node-text"><span>You</span></span>
                  </button>
                </div>
                <div className="wv-span" data-side="target" style={{ gridColumn: 7, gridRow: `2 / span ${routes.length}` }}>
                  {person && <Node p={person} hop={targetNode?.hop ?? fresh.path.hops} active onPick={onDetails} />}
                </div>
                {routes.map((r, i) => (
                  <RouteRow key={r.key} r={r} row={i + 2} first={i === 0} last={i === routes.length - 1} model={model} target={person!} onPick={onPick} onDraft={onDraft} />
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function RouteRow({ r, row, first, last, model, target, onPick, onDraft }: { r: Route; row: number; first: boolean; last: boolean; model: WebModel; target: Lite; onPick: ColumnsProps['onPick']; onDraft: ColumnsProps['onDraft'] }) {
  const hops = r.people.length - 1;
  const friend = hops >= 2 ? r.people[1] : null;
  const middle = hops >= 3 ? r.people.slice(2, -1) : [];
  const s = r.steps;
  const at = (col: number) => ({ gridColumn: col, gridRow: row });
  return (
    <div className="wv-row" role="listitem" data-best={r.best || undefined} aria-label={`${r.caption}: ${r.people.map((p, i) => (i === 0 ? 'You' : p.name)).join(', then ')}`}>
      <div style={at(2)} className="wv-conn" data-rail="left" data-first={first || undefined} data-last={last || undefined}>
        {s[0] && <span className="wv-conn-label" title={s[0].label}>{s[0].label}</span>}
      </div>
      <div style={at(3)} className="wv-cell">
        <span className="wv-caption" title={r.caption}>{r.caption}</span>
        {friend ? (
          <>
            <Node p={friend} hop={model.byId.get(friend.id)?.hop ?? 1} onPick={onPick} />
            <button type="button" className="wv-mini" onClick={() => onDraft(target, friend)}>
              Draft intro
            </button>
          </>
        ) : (
          <div className="wv-pass">
            <span className="wv-direct" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }}>Direct</span>
          </div>
        )}
        {!friend && (
          <button type="button" className="wv-mini" onClick={() => onDraft(target)}>Draft message</button>
        )}
      </div>
      <div style={at(4)} className="wv-conn">
        {hops >= 3 && s[1] && <span className="wv-conn-label" title={s[1].label}>{s[1].label}</span>}
      </div>
      <div style={at(5)} className="wv-cell">
        {middle.length ? (
          <div className="wv-stack">
            {middle.map((p, i) => (
              <Fragment key={p.id}>
                {i > 0 && s[i + 1] && <span className="wv-step">{s[i + 1].label}</span>}
                <Node p={p} hop={model.byId.get(p.id)?.hop ?? 2} onPick={onPick} />
              </Fragment>
            ))}
          </div>
        ) : (
          <div className="wv-pass" />
        )}
      </div>
      <div style={at(6)} className="wv-conn" data-rail="right" data-first={first || undefined} data-last={last || undefined}>
        {hops >= 2 && s[hops - 1] && <span className="wv-conn-label" title={s[hops - 1].label}>{s[hops - 1].label}</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- no target: an overview to pick one
interface Suggestion { p: Lite; hop: number; note?: string }
interface OverviewRow { key: string; friend: GraphNode | Lite | null; reach: GraphNode[]; targets: Suggestion[] }

function Overview({ graph, model, source, viewerId, viewerName, selectedId, onPick, onDraft }: ColumnsProps & { model: WebModel }) {
  const lensOn = !!graph.lens;
  const outreach = useLoad(lensOn ? '' : `wv-outreach|${viewerId}`, () => source.outreach(viewerId, 16));
  const [open, setOpen] = useState<{ key: string; group: Group; subtitle: string } | null>(null);

  const rows = useMemo<OverviewRow[]>(() => {
    // who each friend opens
    const opens = new Map<string, GraphNode[]>();
    for (const n of model.rings.get(2) ?? []) {
      const v = model.via.get(n.id);
      if (!v) continue;
      if (!opens.has(v.id)) opens.set(v.id, []);
      opens.get(v.id)!.push(n);
    }
    // suggestions: the lens ranking, else the outreach queue
    const sugg: { s: Suggestion; via: Lite | null }[] = [];
    if (graph.lens) {
      for (const r of graph.lens.ranked.slice(0, 12)) {
        const n = model.byId.get(r.id);
        if (!n || n.hop === 0) continue;
        const v = model.via.get(n.id);
        sugg.push({ s: { p: lite(n), hop: n.hop ?? 2, note: r.valueLabel }, via: n.hop && n.hop >= 2 && v ? lite(v) : null });
      }
    } else {
      for (const t of outreach.data ?? []) sugg.push({ s: { p: t.person, hop: t.hop, note: t.hop >= 2 && t.via ? undefined : t.reasons[0] }, via: t.hop >= 2 && t.via ? t.via : null });
    }
    const rowsBy = new Map<string, OverviewRow>();
    const order: OverviewRow[] = [];
    const rowFor = (friend: GraphNode | Lite | null, key: string) => {
      let r = rowsBy.get(key);
      if (!r) {
        r = { key, friend, reach: friend ? opens.get(friend.id) ?? [] : [], targets: [] };
        rowsBy.set(key, r);
        order.push(r);
      }
      return r;
    };
    let directRow: OverviewRow | null = null;
    for (const { s, via } of sugg) {
      if (via) {
        const r = rowFor(model.byId.get(via.id) ?? via, via.id);
        if (r.targets.length < 2) r.targets.push(s);
      } else {
        // Everyone you can reach yourself shares one "Direct" row.
        if (!directRow) directRow = rowFor(null, 'direct');
        if (directRow.targets.length < 6) directRow.targets.push(s);
      }
      if (order.length >= 8) break;
    }
    // fill with the friends who open the most people
    const friends = [...(model.rings.get(1) ?? [])].sort((a, b) => (model.reach.get(b.id) ?? 0) - (model.reach.get(a.id) ?? 0));
    for (const f of friends) {
      if (order.length >= 8) break;
      if ((model.reach.get(f.id) ?? 0) === 0) break;
      rowFor(f, f.id);
    }
    return order;
  }, [graph, model, outreach.data]);

  const loading = !lensOn && outreach.loading;
  const toggle = (key: string, group: Group, subtitle: string) => setOpen((o) => (o?.key === key ? null : { key, group, subtitle }));

  return (
    <>
      <div className="wv-cols">
        <div className="wv-cols-top">
          <p className="wv-cols-title">
            {lensOn ? graph.lens!.label : 'Who to reach next'} <span>· pick anyone on the right to see the route</span>
          </p>
        </div>
        <ViewHint view="columns" />
        <div className="wv-cols-scroll">
          <div className="wv-grid" role="list" aria-label="Your friends, who they know, and people to reach">
            <span className="wv-colhead"><b>You</b></span>
            <span />
            <span className="wv-colhead"><b>Your friends</b></span>
            <span />
            <span className="wv-colhead"><b>Who they know</b></span>
            <span />
            <span className="wv-colhead"><b>{lensOn ? 'Top picks' : 'Suggested targets'}</b></span>
            {rows.length > 0 && (
              <div className="wv-span" data-side="you" data-top style={{ gridColumn: 1, gridRow: `2 / span ${rows.length}` }}>
                <button type="button" className="wv-node" data-you onClick={() => model.viewer && onPick(model.viewer.id, model.viewer.label)}>
                  <span className="wx-avatar" aria-hidden>{initials(viewerName)}</span>
                  <span className="wv-node-text"><span>You</span></span>
                </button>
              </div>
            )}
            {rows.map((r, i) => {
              const row = i + 2;
              const at = (col: number) => ({ gridColumn: col, gridRow: row });
              const f = r.friend;
              const fNode = f && 'kind' in f ? f : null;
              const buckets = bucketsOf(r.reach, model);
              const shown = buckets.slice(0, 3);
              const rest = r.reach.length - shown.reduce((s, b) => s + b.people.length, 0);
              const fname = f ? ('label' in f ? f.label : f.name) : '';
              return (
                <div key={r.key} className="wv-row" role="listitem">
                  <Conn style={at(2)} rail="left" last={i === rows.length - 1} />
                  <div style={at(3)} className="wv-cell">
                    {f ? (
                      <Node
                        p={fNode ? lite(fNode) : (f as Lite)}
                        hop={1}
                        active={f.id === selectedId}
                        onPick={onPick}
                        extra={r.reach.length ? `opens ${r.reach.length.toLocaleString()}` : undefined}
                      />
                    ) : (
                      <div className="wv-pass"><span className="wv-direct" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }}>Direct</span></div>
                    )}
                  </div>
                  <Conn style={at(4)} none={!r.reach.length && !r.targets.length} />
                  <div style={at(5)} className="wv-cell">
                    {r.reach.length > 0 ? (
                      <div className="wv-chips">
                        {shown.map((b) => {
                          const key = `${r.key}|${b.key}`;
                          if (b.people.length === 1) {
                            const p = b.people[0];
                            return (
                              <button key={key} type="button" className="wv-chip" onClick={() => onPick(p.id, p.label)} title={subOf(p) || p.label}>
                                <span>{p.label}</span>
                              </button>
                            );
                          }
                          return (
                            <button key={key} type="button" className="wv-chip" aria-expanded={open?.key === key} onClick={() => toggle(key, b, `Through ${fname}`)}>
                              <span>{b.label}</span> <span className="wx-mono">{b.people.length}</span>
                            </button>
                          );
                        })}
                        {rest > 0 && (
                          <button
                            type="button"
                            className="wv-chip"
                            data-more
                            aria-expanded={open?.key === `${r.key}|all`}
                            onClick={() => toggle(`${r.key}|all`, { key: 'all', label: `Everyone ${fname.split(' ')[0]} knows`, kind: 'other', hop: 2, people: r.reach, hidden: 0 }, `Through ${fname}`)}
                          >
                            +{rest.toLocaleString()}
                          </button>
                        )}
                      </div>
                    ) : f && !r.targets.length ? null : (
                      <div className="wv-pass" />
                    )}
                  </div>
                  <Conn style={at(6)} none={!r.targets.length} />
                  <div style={at(7)} className="wv-cell">
                    {r.targets.map((t) => (
                      <Node key={t.p.id} p={t.p} hop={t.hop} active={t.p.id === selectedId} onPick={onPick} extra={t.note ?? (subOf(t.p) || ordinal(t.hop))} />
                    ))}
                    {r.targets.length === 0 && f && r.reach.length > 0 && (
                      <button type="button" className="wv-mini" onClick={() => onDraft(fNode ? lite(fNode) : (f as Lite))}>
                        Catch up with {fname.split(' ')[0]}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {rows.length === 0 && (
            <div className="wv-empty">
              <h2>{loading ? 'Finding people to reach…' : 'Nothing to suggest yet'}</h2>
              {!loading && <p>Search for anyone in the left panel to see the routes to them.</p>}
            </div>
          )}
        </div>
      </div>
      {open && (
        <GroupCards key={open.key} group={open.group} model={model} selectedId={selectedId} subtitle={open.subtitle} onClose={() => setOpen(null)} onPick={onPick} onDraft={onDraft} />
      )}
    </>
  );
}

function bucketsOf(people: GraphNode[], model: WebModel): Group[] {
  const m = new Map<string, Group>();
  for (const n of people) {
    const g = model.groupOf.get(n.id)!;
    let b = m.get(g.key);
    if (!b) m.set(g.key, (b = { key: g.key, label: g.label, kind: g.kind, hop: 2, people: [], hidden: 0 }));
    b.people.push(n);
  }
  return [...m.values()].filter((b) => b.kind !== 'other').sort((a, b) => b.people.length - a.people.length || a.label.localeCompare(b.label));
}

export default Columns;
