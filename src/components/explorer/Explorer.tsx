'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { api, readIdentity, type DraftKind, type NicheCloseness, type PersonDetail, type PersonLite, type UploaderSummary, type WebSearchResult } from '@/lib/api-client';
import type { FieldId, GraphData, GraphLink, GraphNode, LensId, NetworkRole, PathResult, PersonId, WebId } from '@/lib/types';
import { AgentChatPanel } from '@/components/agent';
import { Web2D } from '@/components/web3d/Web2D';
import { Web3D } from '@/components/web3d/Web3D';
import { LARGE_WEB } from '@/components/web3d/shared';
import { fixtureSource, type ExplorerSource } from './dev-fixture';
import { CompaniesPanel } from './CompaniesPanel';
import { GapsPanel } from './GapsPanel';
import { NicheSummary } from '@/components/niche/NicheSummary';
import { IconClose, IconRetry, IconSpark, IconUpload } from './icons';
import { IntroModal, type DraftCandidate, type DraftSpec } from './IntroModal';
import { LeftPanel } from './LeftPanel';
import { LensBar } from './LensBar';
import { LensList } from './LensList';
import { Legend } from './Legend';
import { ListView } from './ListView';
import { OutreachPanel } from './OutreachPanel';
import { HubPanel, PersonPanel, type PathMode } from './PersonPanel';
import { InviteDialog } from '@/components/invites/InviteDialog';
import { AskPanel } from './AskPanel';
import { sharedUploaders } from '@/components/shell/uploaders';
import { AskIntroDialog } from '@/components/intros/AskIntroDialog';
import { termsLine, termsOf, useRewardTerms } from '@/components/invites/shared';
import { TopBar, type CanvasView, type ExplorerView } from './TopBar';
import { Columns } from '@/components/webviews/Columns';
import { Rings } from '@/components/webviews/Rings';
import { DEFAULT_LENS_LIMIT, ROLE_LABELS, errText, parseLens, parseLensLimit, parseUrlMode, parseWeb, plural, webOption, type LensLimit, type PanelMode } from './meta';
import { useLoad } from './useLoad';
import './explorer.css';

type Boot =
  | { status: 'loading' }
  | { status: 'ready'; uploaders: UploaderSummary[]; myName?: string }
  | { status: 'empty' }
  | { status: 'error'; message: string };

const SHEET_QUERY = '(max-width: 900px)';
const subscribeSheet = (cb: () => void) => {
  const mq = window.matchMedia(SHEET_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const getSheet = () => window.matchMedia(SHEET_QUERY).matches;
const getSheetServer = () => false;

interface Highlight { key: string; label: string; ids: string[] }

// v2: Columns became the default, so older saved picks are ignored once.
const VIEW_KEY = 'weft.view.v2';
/** Nodes asked of the server per view: 3D gets fewer, the flat view can carry many more. */
const BUDGET: Record<CanvasView, number> = { '3d': 1500, '2d': 4000, rings: 4000, columns: 4000 };
const parseView = (v: string | null): CanvasView | null => (v === '2d' || v === '3d' || v === 'rings' || v === 'columns' ? v : null);
function readStoredView(): CanvasView | null {
  try {
    return parseView(localStorage.getItem(VIEW_KEY));
  } catch {
    return null;
  }
}
function storeView(v: CanvasView) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    /* private mode: the URL still carries it */
  }
}
const AUTO_HINTS: Record<string, string> = {
  large: 'Large web, showing 2D for speed',
  phone: 'Showing 2D for speed on this device',
  cores: 'Showing 2D for speed on this device',
  'no-webgl': '3D is not available here, showing 2D',
};
const NO_IDS: string[] = [];
const linkKey = (l: GraphLink) => (l.source < l.target ? `${l.source}|${l.target}|${l.layer}` : `${l.target}|${l.source}|${l.layer}`);

/** Add an expansion page to the current web without replacing anything already on screen. */
function mergeExpansion(graph: GraphData, cluster: GraphNode, res: GraphData): { graph: GraphData; added: number } {
  const have = new Set(graph.nodes.map((n) => n.id));
  const fresh = res.nodes.filter((n) => !have.has(n.id) && n.kind !== 'cluster');
  const added = fresh.filter((n) => n.kind === 'person').length;
  const replacement = res.nodes.find((n) => n.id === cluster.id);
  const remaining = replacement?.hiddenCount ?? (cluster.hiddenCount ?? 0) - added;
  const keepCluster = added > 0 && remaining > 0;
  let nodes = graph.nodes
    .filter((n) => n.id !== cluster.id || keepCluster)
    .map((n) => (n.id === cluster.id ? { ...n, ...replacement, hiddenCount: remaining } : n));
  nodes = nodes.concat(fresh);
  const ids = new Set(nodes.map((n) => n.id));
  const seen = new Set<string>();
  const links: GraphLink[] = [];
  for (const l of graph.links.concat(res.links)) {
    if (!ids.has(l.source) || !ids.has(l.target)) continue;
    const k = linkKey(l);
    if (seen.has(k)) continue;
    seen.add(k);
    links.push(l);
  }
  return { graph: { ...graph, nodes, links }, added };
}

export function Explorer() {
  const sp = useSearchParams();
  const [init] = useState(() => ({
    fixture: sp.get('fixture') === '1',
    demo: sp.get('demo') === '1',
    viewer: sp.get('viewer'),
    focus: sp.get('focus'),
    web: parseWeb(sp.get('web')),
    mode: parseUrlMode(sp.get('mode')),
    view: parseView(sp.get('view')),
    lens: parseLens(sp.get('lens')),
    lensLimit: parseLensLimit(sp.get('lensLimit')),
  }));
  const source: ExplorerSource = init.fixture ? fixtureSource : api;

  // ---- who is looking
  const [boot, setBoot] = useState<Boot>({ status: 'loading' });
  const [bootKey, setBootKey] = useState(0);
  const [viewerId, setViewerId] = useState<PersonId | null>(init.viewer);
  useEffect(() => {
    let off = false;
    (init.fixture ? source.uploaders() : sharedUploaders())
      .then((ups) => {
        if (off) return;
        const me = init.demo ? null : readIdentity();
        const mine = me && ups.some((u) => u.id === me.uploaderId) ? me.uploaderId : null;
        const chosen = init.viewer ?? mine ?? ups[0]?.id ?? null;
        if (!chosen) {
          setBoot({ status: 'empty' });
          return;
        }
        setViewerId((cur) => cur ?? chosen);
        setBoot({ status: 'ready', uploaders: ups, myName: me?.name });
      })
      .catch((e) => {
        if (!off) setBoot({ status: 'error', message: errText(e) });
      });
    return () => {
      off = true;
    };
  }, [source, init, bootKey]);
  const uploaders = boot.status === 'ready' ? boot.uploaders : [];
  // A viewer named in the link can load the web straight away, without waiting for the people list.
  const canLoad = boot.status === 'ready' || (boot.status === 'loading' && !!init.viewer);

  // ---- View: the URL wins, then the saved choice, then Columns (the default).
  const [canvasView, setCanvasView] = useState<CanvasView | null>(init.view ?? 'columns');
  const [viewExplicit, setViewExplicit] = useState(init.view !== null);
  const [autoHint, setAutoHint] = useState<string | null>(null);
  const [showList, setShowList] = useState(false);
  const viewPending = useRef(false);
  // Browser-only inputs (saved choice, device) are read after mount so the server render matches.
  useEffect(() => {
    if (init.view) return;
    const stored = readStoredView();
    if (!stored) return;
    /* eslint-disable react-hooks/set-state-in-effect -- one-off sync from localStorage after hydration */
    setCanvasView(stored);
    setViewExplicit(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [init]);
  const budget = BUDGET[canvasView ?? '2d'];

  // ---- filters
  const [web, setWeb] = useState<WebId>(init.web);
  const [maxHops, setMaxHops] = useState<1 | 2 | 3>(2);
  const [fields, setFields] = useState<FieldId[]>([]);
  const [focusQuery, setFocusQuery] = useState<PersonId | undefined>(init.focus ?? undefined);
  const [selectedId, setSelectedId] = useState<string | null>(init.focus);
  const [selectedName, setSelectedName] = useState('');
  const [mode, setMode] = useState<PathMode>('warmest');
  const [reloadKey, setReloadKey] = useState(0);
  const [lens, setLens] = useState<LensId | null>(init.lens);
  const [lensLimit, setLensLimit] = useState<LensLimit>(init.lensLimit);

  // ---- lenses on offer for this viewer (counts and notes). A missing route means "coming soon".
  const lensesLoad = useLoad(canLoad && viewerId ? `lenses|${viewerId}|${reloadKey}` : '', () => source.lenses(viewerId!));
  const lensesErr = lensesLoad.error;
  const lensesUnavailable = lensesErr ? (lensesLoad.errorStatus === 404 ? 'Lenses are coming soon' : `Lenses are not available: ${lensesErr}`) : null;
  const lensInfos = lensesLoad.data;
  // Only ask the server for a lens it offers; until the list arrives, trust the URL.
  const lensOn = lens && !lensesUnavailable && (!lensInfos || lensInfos.some((l) => l.id === lens)) ? lens : null;

  // ---- the web itself
  const graphKey = canLoad && viewerId ? [viewerId, web, maxHops, fields.join(','), focusQuery ?? '', budget, lensOn ?? '', lensOn ? lensLimit : '', reloadKey].join('|') : '';
  const [g, setG] = useState<{ key: string; data: GraphData | null; error: string | null }>({ key: '', data: null, error: null });
  useEffect(() => {
    if (!graphKey || !viewerId) return;
    let off = false;
    source
      .graph(viewerId, { web, maxHops, fields: fields.length ? fields : undefined, focusId: focusQuery, nodeBudget: budget, lens: lensOn ?? undefined, lensLimit: lensOn ? lensLimit : undefined })
      .then((data) => {
        if (off) return;
        if (viewPending.current) {
          // First web in: large ones open flat, small ones in 3D.
          viewPending.current = false;
          const big = data.nodes.length > LARGE_WEB;
          setCanvasView(big ? '2d' : '3d');
          if (big) setAutoHint(AUTO_HINTS.large);
        }
        setG({ key: graphKey, data, error: null });
      })
      .catch((e) => {
        if (!off) setG((prev) => ({ key: graphKey, data: prev.data, error: errText(e) }));
      });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- graphKey covers every input
  }, [source, graphKey]);
  // "Ask your web": a search shows its own web (those people and the friends on the way) until cleared.
  const [search, setSearch] = useState<WebSearchResult | null>(null);
  const graph = search?.graph ?? g.data;
  const graphLoading = graphKey !== '' && g.key !== graphKey;
  const graphError = g.key === graphKey ? g.error : null;

  const nodeById = useMemo(() => {
    const m = new Map<string, GraphNode>();
    for (const n of graph?.nodes ?? []) m.set(n.id, n);
    return m;
  }, [graph]);
  const selectedNode = selectedId ? nodeById.get(selectedId) : undefined;
  const selectedIsHub = selectedNode?.kind === 'hub' || (!!selectedId && selectedId.startsWith('hub:'));
  const selectedPersonId = selectedId && !selectedIsHub ? selectedId : null;

  // ---- details for the selected person
  const detailKey = viewerId && selectedPersonId && boot.status === 'ready' ? [viewerId, selectedPersonId, web, reloadKey].join('|') : '';
  const [d, setD] = useState<{ key: string; id: string; data: PersonDetail | null; error: string | null }>({ key: '', id: '', data: null, error: null });
  useEffect(() => {
    if (!detailKey || !viewerId || !selectedPersonId) return;
    let off = false;
    source
      .person(viewerId, selectedPersonId, web)
      .then((data) => {
        if (!off) setD({ key: detailKey, id: selectedPersonId, data, error: null });
      })
      .catch((e) => {
        if (!off) setD({ key: detailKey, id: selectedPersonId, data: null, error: errText(e) });
      });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- detailKey covers every input
  }, [source, detailKey]);
  const detailFresh = d.key === detailKey && detailKey !== '' ? d.data : null;
  const detailShown = d.id === selectedPersonId ? d.data : null; // may be one web behind while loading
  const detailError = d.key === detailKey && detailKey !== '' ? d.error : null;

  const pickPath = (det: PersonDetail | null): PathResult | null => (det ? (mode === 'shortest' && det.shortest ? det.shortest : det.path) : null);
  const path = pickPath(detailFresh);
  const shownPath = pickPath(detailShown);

  const pathIds = useMemo(() => {
    if (!path?.found || path.people.length < 2) return [];
    const ids: string[] = [path.people[0].id];
    path.people.slice(1).forEach((p, i) => {
      const hub = path.steps[i]?.hub;
      if (hub && nodeById.has(hub.id)) ids.push(hub.id);
      ids.push(p.id);
    });
    // The canvas draws from its own viewer node; make sure the chain starts there.
    if (graph && ids[0] !== graph.viewerId && nodeById.has(graph.viewerId) && !nodeById.has(ids[0])) ids[0] = graph.viewerId;
    return ids;
  }, [path, nodeById, graph]);

  // ---- niches
  const [nicheState, setNicheState] = useState<{ viewer: string; data: NicheCloseness[] }>({ viewer: '', data: [] });
  useEffect(() => {
    if (!viewerId || boot.status !== 'ready') return;
    let off = false;
    source
      .niches(viewerId)
      .then((data) => !off && setNicheState({ viewer: viewerId, data }))
      .catch(() => !off && setNicheState({ viewer: viewerId, data: [] }));
    return () => {
      off = true;
    };
  }, [source, viewerId, boot.status, reloadKey]);
  const niches = nicheState.viewer === viewerId ? nicheState.data : null;

  // ---- Instagram: Followers / Following only make sense once this person has added their Instagram data.
  const [igState, setIgState] = useState<{ viewer: string; has: boolean } | null>(null);
  useEffect(() => {
    if (!viewerId || !canLoad) return;
    let off = false;
    const has = (g: GraphData) => g.links.some((l) => l.layer === 'ig') || g.stats.reachable[1] > 0;
    Promise.all((['followers', 'following'] as WebId[]).map((w) => source.graph(viewerId, { web: w, maxHops: 1, nodeBudget: 5 }).then(has, () => true)))
      .then((r) => !off && setIgState({ viewer: viewerId, has: r.some(Boolean) }));
    return () => { off = true; };
  }, [source, viewerId, canLoad]);
  const noIg = igState?.viewer === viewerId && !igState.has;
  // Hide them, and leave them if the link opened on one.
  const [igLeft, setIgLeft] = useState<string | null>(null);
  if (noIg && viewerId && igLeft !== viewerId && (web === 'followers' || web === 'following')) { setIgLeft(viewerId); setWeb('all'); }

  // ---- view state
  const view: ExplorerView | null = showList ? 'list' : canvasView;
  const [canUse3d, setCanUse3d] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [recenterKey, setRecenterKey] = useState(0);
  const [listHover, setListHover] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftSpec | null>(null);
  const [panelMode, setPanelMode] = useState<PanelMode>(init.mode === 'coach' ? 'web' : init.mode);
  const [visited, setVisited] = useState<PanelMode[]>([init.mode === 'coach' ? 'web' : init.mode]);
  // "Ask Stan" (the agent chat) sits in the right panel slot; ?mode=coach opens it.
  const [coachOpen, setCoachOpen] = useState(init.mode === 'coach');
  const [colorBy, setColorBy] = useState<'hop' | 'role'>('hop');
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const ai = useLoad(boot.status === 'ready' ? 'ai' : '', () => source.aiStatus());
  const aiEnabled = ai.data ? !!ai.data.enabled : null;
  const [expanding, setExpanding] = useState(false);
  const sheet = useSyncExternalStore(subscribeSheet, getSheet, getSheetServer);

  // ---- keep web, viewer and focus in the URL
  useEffect(() => {
    if (!viewerId) return;
    const q = new URLSearchParams();
    if (init.fixture) q.set('fixture', '1');
    if (init.demo) q.set('demo', '1');
    q.set('viewer', viewerId);
    if (web !== 'all') q.set('web', web);
    if (selectedPersonId) q.set('focus', selectedPersonId);
    if (lens) q.set('lens', lens);
    if (lens && lensLimit !== DEFAULT_LENS_LIMIT) q.set('lensLimit', String(lensLimit));
    if (viewExplicit && canvasView) q.set('view', canvasView);
    if (panelMode !== 'web') q.set('mode', panelMode);
    else if (coachOpen) q.set('mode', 'coach');
    const fixtureAi = init.fixture && new URLSearchParams(window.location.search).get('ai');
    if (fixtureAi) q.set('ai', fixtureAi);
    const next = `${window.location.pathname}?${q.toString()}`;
    if (next !== window.location.pathname + window.location.search) window.history.replaceState(null, '', next);
    // sp: a sidebar link can replace the query (e.g. /explore?mode=gaps); put the rest back.
  }, [init, viewerId, web, selectedPersonId, panelMode, coachOpen, viewExplicit, canvasView, lens, lensLimit, sp]);

  // ---- actions
  const clearSelection = useCallback(() => {
    setSelectedId(null);
    setDraft(null);
  }, []);
  const pickPerson = useCallback(
    (id: PersonId, name?: string) => {
      setSelectedId(id);
      setSelectedName(name ?? nodeById.get(id)?.label ?? '');
      setMode('warmest');
      if (!nodeById.has(id)) setFocusQuery(id); // trimmed from the render: ask the server to include them
    },
    [nodeById],
  );
  const keepFocus = () => {
    if (selectedPersonId) setFocusQuery(selectedPersonId);
  };
  const changeWeb = (w: WebId) => {
    keepFocus();
    setWeb(w);
  };
  const changeLens = (l: LensId | null) => {
    if (l === lens) return;
    setLens(l);
    setFocusQuery(undefined); // the lens decides who is on screen
    setHighlight(null);
    if (l && panelMode !== 'web') changeMode('web'); // the ranked list lives in the Web tab
  };
  const changeViewer = (id: PersonId) => {
    setViewerId(id);
    setSelectedId(null);
    setFocusQuery(undefined);
    setFields([]);
    setHighlight(null);
    setDraft(null);
  };
  const changeMode = (m: PanelMode) => {
    if (m === panelMode) return;
    setPanelMode(m);
    setVisited((v) => (v.includes(m) ? v : [...v, m]));
    setHighlight(null);
  };
  // The sidebar's "Views" links change ?mode= while the explorer stays mounted.
  const urlMode = parseUrlMode(sp.get('mode'));
  const [seenUrlMode, setSeenUrlMode] = useState(urlMode);
  if (urlMode !== seenUrlMode) {
    setSeenUrlMode(urlMode);
    if (urlMode === 'coach') setCoachOpen(true);
    else if (urlMode !== panelMode) {
      setPanelMode(urlMode);
      setVisited((v) => (v.includes(urlMode) ? v : [...v, urlMode]));
      setHighlight(null);
    }
  }

  const changeColorBy = (c: 'hop' | 'role') => {
    setColorBy(c);
    if (c === 'hop' && highlight?.key.startsWith('role-')) setHighlight(null);
  };
  const highlightRole = (role: NetworkRole | null) => {
    if (!role || !graph) return setHighlight(null);
    const ids = graph.nodes.filter((n) => n.kind === 'person' && (n.role === role || (role === 'dormant' && n.tie === 'dormant'))).map((n) => n.id);
    setSelectedId(null);
    setHighlight({ key: `role-${role}`, label: `${ROLE_LABELS[role]} contacts`, ids });
  };
  const showCompany = (c: { hubId: string; label: string; personIds: PersonId[] } | null) => {
    if (!c) {
      setHighlight(null);
      if (selectedId?.startsWith('hub:')) setSelectedId(null);
      return;
    }
    setHighlight({ key: `co-${c.hubId}`, label: `People at ${c.label}`, ids: c.personIds });
    if (nodeById.has(c.hubId)) {
      setSelectedId(c.hubId);
      setSelectedName(c.label);
    } else setSelectedId(null);
  };
  /** Open the message modal for someone from a list (outreach queue, company reach). */
  const draftFor = (t: { person: DraftSpec['target']; hop: number; via?: { id: PersonId; name: string }; tie?: string; role?: string; reason?: string }) => {
    const candidates: DraftCandidate[] = t.hop >= 2 && t.via ? [{ id: t.via.id, name: t.via.name, reason: t.reason }] : [];
    const kind: DraftKind = candidates.length ? 'intro_request' : t.tie === 'dormant' || t.role === 'dormant' ? 'reconnect' : 'direct';
    setDraft({ target: t.person, candidates, kind });
  };
  /** Open it for the person in the right panel, offering every introducer we know of. */
  const [inviteFor, setInviteFor] = useState<{ id: PersonId; name: string } | null>(null);
  const [inviteVersion, setInviteVersion] = useState(0);
  const rewardTerms = useRewardTerms();
  const draftForSelected = () => {
    if (!detailFresh || !path?.found) return;
    const person = detailFresh.person;
    const candidates: DraftCandidate[] = [];
    for (const r of detailFresh.introducers) {
      if (r.introducer.id !== person.id && !candidates.some((c) => c.id === r.introducer.id)) {
        // The last step only says how the introducer knows the target when they are linked directly;
        // otherwise (introducer -> someone -> target) use the reason that names the target.
        const ps = r.path.people;
        const linked = ps.length >= 2 && ps[ps.length - 2]?.id === r.introducer.id;
        const reason = linked ? r.path.steps[r.path.steps.length - 1]?.label : r.reasons[r.reasons.length - 1];
        candidates.push({ id: r.introducer.id, name: r.introducer.name, reason: reason ?? r.reasons[0] });
      }
    }
    // The person just before the target on the shown path can always make the intro.
    if (path.hops >= 2) {
      const p = path.people[path.people.length - 2];
      if (p && !candidates.some((c) => c.id === p.id)) candidates.push({ id: p.id, name: p.name, reason: path.steps[path.steps.length - 1]?.label });
    }
    const dormant = selectedNode?.tie === 'dormant' || selectedNode?.role === 'dormant' || (path.hops === 1 && path.steps[0]?.tie === 'dormant');
    setDraft({ target: person, candidates, kind: path.hops >= 2 && candidates.length ? 'intro_request' : dormant ? 'reconnect' : 'direct' });
  };

  // "Ask for an intro" (a real request): through the best mutual who is a member, else the best one (the dialog offers an invite).
  const [askFor, setAskFor] = useState<{ target: PersonLite; via: PersonLite | null } | null>(null);
  const askVia: PersonLite | null = (() => {
    if (!detailFresh || !path?.found || path.hops < 2) return null;
    const ranked = detailFresh.introducers.map((r) => r.introducer).filter((p) => p.id !== detailFresh.person.id);
    return ranked.find((p) => p.isUploader) ?? ranked[0] ?? path.people[path.people.length - 2] ?? null;
  })();

  const offsets = useRef(new Map<string, number>());
  const expandCluster = useCallback(
    async (cluster: GraphNode) => {
      if (!viewerId || expanding) return;
      setExpanding(true);
      const key = g.key;
      try {
        const offset = offsets.current.get(`${key}/${cluster.id}`) ?? 0;
        let res = await source.expand(viewerId, cluster.id, web, offset);
        if (res.nodes.length === 0 && cluster.ownerId) res = await source.expand(viewerId, cluster.ownerId, web, offset);
        offsets.current.set(`${key}/${cluster.id}`, offset + res.nodes.filter((n) => n.kind === 'person').length);
        let added = 0;
        setG((prev) => {
          if (prev.key !== key || !prev.data) return prev;
          const merged = mergeExpansion(prev.data, cluster, res);
          added = merged.added;
          return { ...prev, data: merged.graph };
        });
        setNotice(res.nodes.length ? null : 'Nothing more to load there.');
        void added;
      } catch (e) {
        setNotice(`Could not load more: ${errText(e)}`);
      } finally {
        setExpanding(false);
      }
    },
    [viewerId, expanding, g.key, source, web],
  );

  const handleSelect = useCallback(
    (node: GraphNode) => {
      if (node.kind === 'cluster') void expandCluster(node);
      else if (node.kind === 'hub') {
        setSelectedId(node.id);
        setSelectedName(node.label);
      } else pickPerson(node.id, node.label);
    },
    [expandCluster, pickPerson],
  );
  const handleUnavailable = useCallback((reason: string) => {
    setCanUse3d(false);
    viewPending.current = false;
    setCanvasView('2d');
    setAutoHint(null);
    setNotice(`${reason} Showing the flat web instead.`);
  }, []);
  const chooseView = (v: ExplorerView) => {
    if (v === 'list') {
      setShowList(true);
      return;
    }
    setShowList(false);
    viewPending.current = false;
    setCanvasView(v);
    setViewExplicit(true);
    setAutoHint(null);
    storeView(v);
  };

  // ---- Ask Stan hooks: "Show in web" selects the person (loading them if trimmed), "Draft" opens the intro modal.
  const showFromAgent = useCallback(
    (id: PersonId) => {
      setShowList(false);
      setHighlight(null);
      pickPerson(id);
      // Narrow screens cannot fit the chat and the person side by side: step aside (the chat stays mounted).
      if (window.matchMedia('(max-width: 1360px)').matches) setCoachOpen(false);
    },
    [pickPerson],
  );
  const draftFromAgent = useCallback(
    (person: DraftSpec['target'], via?: { id: PersonId; name: string }) => {
      const candidates: DraftCandidate[] = via && via.id !== person.id ? [{ id: via.id, name: via.name }] : [];
      setDraft({ target: person, candidates, kind: candidates.length ? 'intro_request' : 'direct' });
    },
    [],
  );

  // The shell's "view as" switcher announces a new viewer.
  const changeViewerRef = useRef(changeViewer);
  useEffect(() => {
    changeViewerRef.current = changeViewer;
  });
  useEffect(() => {
    const on = (e: Event) => {
      const id = (e as CustomEvent<{ id?: string }>).detail?.id;
      if (id) changeViewerRef.current(id);
    };
    window.addEventListener('weft:viewer', on);
    return () => window.removeEventListener('weft:viewer', on);
  }, []);

  // Esc clears the selection (the intro modal handles its own Esc first).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) clearSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clearSelection]);

  // ---- derived
  const viewerName =
    uploaders.find((u) => u.id === viewerId)?.name ?? (boot.status === 'ready' ? boot.myName : undefined) ?? (graph ? nodeById.get(graph.viewerId)?.label : undefined) ?? 'Me';
  const peopleCount = graph ? graph.nodes.filter((n) => n.kind === 'person').length : 0;
  const hubMembers = useMemo(() => {
    if (!graph || !selectedIsHub || !selectedId) return [];
    const out: GraphNode[] = [];
    for (const l of graph.links) {
      const other = l.source === selectedId ? l.target : l.target === selectedId ? l.source : null;
      const n = other ? nodeById.get(other) : undefined;
      if (n && n.kind === 'person') out.push(n);
    }
    return out.sort((a, b) => (a.hop ?? 9) - (b.hop ?? 9) || a.label.localeCompare(b.label));
  }, [graph, selectedIsHub, selectedId, nodeById]);

  const announce = useMemo(() => {
    if (selectedIsHub && selectedNode) return `${selectedNode.label}, ${selectedNode.hubKind === 'follows' ? 'an account you both follow' : `shared ${selectedNode.hubKind ?? 'group'}`}, ${plural(hubMembers.length, 'person', 'people')} in your web.`;
    if (!detailFresh || !path) return '';
    if (!path.found) return `${detailFresh.person.name}: not linked in this web.`;
    return `${detailFresh.person.name}, ${plural(path.hops, 'step')} away: ${path.people.map((p, i) => (i === 0 ? 'You' : p.name)).join(', ')}.`;
  }, [selectedIsHub, selectedNode, hubMembers.length, detailFresh, path]);

  const highlightIds = highlight?.ids ?? NO_IDS;
  const highlightShown = useMemo(() => highlightIds.filter((id) => nodeById.has(id)).length, [highlightIds, nodeById]);
  const activeRole = highlight?.key.startsWith('role-') ? (highlight.key.slice(5) as NetworkRole) : null;
  const wo = webOption(web);
  const emptyWeb = !!graph && !graphLoading && peopleCount <= 1;
  // Columns shows the routes itself; the person panel opens there only on request ("Details").
  const [colsDetails, setColsDetails] = useState<string | null>(null);
  const panelHidden = view === 'columns' && !!selectedPersonId && colsDetails !== selectedPersonId;
  const panelOpen = !!selectedId && !panelHidden;
  const [vh, setVh] = useState(800);
  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const askOpen = coachOpen;
  const [askMounted, setAskMounted] = useState(askOpen);
  if (askOpen && !askMounted) setAskMounted(true);
  const inset = useMemo(
    () =>
      sheet
        ? { top: 60, bottom: panelOpen ? Math.round(vh * 0.55) + 60 : 68 }
        : { top: 64, bottom: 56, left: 328, right: (panelOpen ? 360 : 0) + (askOpen ? 404 : 0) },
    [sheet, panelOpen, askOpen, vh],
  );

  // ---- full-screen states
  if (boot.status === 'error' || (graphError && !graph)) {
    const message = boot.status === 'error' ? boot.message : graphError;
    return (
      <div className="wx">
        <div className="wx-center">
          <div className="wx-card" role="alert">
            <p className="wx-wordmark">Stan Campaigns</p>
            <h1>The web did not load</h1>
            <p>{message}</p>
            <div className="wx-card-actions">
              <button type="button" className="wx-btn wx-btn-primary" onClick={() => (boot.status === 'error' ? setBootKey((k) => k + 1) : setReloadKey((k) => k + 1))}>
                <IconRetry /> Try again
              </button>
              <Link href="/" className="wx-btn">Back home</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (boot.status === 'empty') {
    return (
      <div className="wx">
        <div className="wx-center">
          <div className="wx-card">
            <p className="wx-wordmark">Stan Campaigns</p>
            <h1>No webs here yet</h1>
            <p>Bring your LinkedIn or Instagram export and your people appear here as a 3D web.</p>
            <div className="wx-card-actions">
              <Link href="/upload" className="wx-btn wx-btn-primary"><IconUpload /> Upload your exports</Link>
              <Link href="/explore?demo=1" className="wx-btn" prefetch={false}>Try the demo web</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="wx" data-panel={panelOpen || undefined} data-ask={askOpen || undefined} data-view={view ?? undefined} data-sheet={sheet || undefined}>
      <div className="wx-canvas">
        {graph && view === '2d' && (
          <Web2D
            data={graph}
            selectedId={selectedId}
            pathIds={pathIds}
            hoveredId={listHover}
            highlightIds={highlightIds}
            colorBy={colorBy}
            onSelect={handleSelect}
            onBackgroundClick={clearSelection}
            recenterKey={recenterKey}
            inset={inset}
            ariaLabel={`Flat web of ${plural(peopleCount, 'person', 'people')} around ${viewerName}, ${wo.long}, depth ${maxHops}`}
          />
        )}
        {graph && view === '3d' && (
          <Web3D
            data={graph}
            selectedId={selectedId}
            pathIds={pathIds}
            hoveredId={listHover}
            highlightIds={highlightIds}
            colorBy={colorBy}
            onSelect={handleSelect}
            onBackgroundClick={clearSelection}
            recenterKey={recenterKey}
            inset={inset}
            onUnavailable={handleUnavailable}
            ariaLabel={`Web of ${plural(peopleCount, 'person', 'people')} around ${viewerName}, ${wo.long}, depth ${maxHops}`}
          />
        )}
        {(!graph || !view) && <ExplorerSkeleton />}
      </div>

      {graph && view === 'rings' && (
        <Rings
          graph={graph}
          selectedId={selectedId}
          path={shownPath}
          highlightIds={highlightIds}
          hoveredId={listHover}
          viewerName={viewerName}
          maxHops={maxHops}
          onPick={pickPerson}
          onDraft={draftFromAgent}
          onClear={clearSelection}
          onDeeper={() => { keepFocus(); setMaxHops(3); }}
        />
      )}
      {graph && view === 'columns' && viewerId && (
        <Columns
          graph={graph}
          source={source}
          viewerId={viewerId}
          viewerName={viewerName}
          selectedId={selectedId}
          detail={detailShown}
          detailError={detailError}
          path={shownPath}
          onPick={pickPerson}
          onDraft={draftFromAgent}
          onClear={clearSelection}
          detailsOpen={!panelHidden}
          onDetails={() => setColsDetails(selectedPersonId)}
        />
      )}
      {graph && view === 'list' && <ListView graph={graph} selectedId={selectedId} notice={notice} onPick={pickPerson} onHover={setListHover} />}

      {emptyWeb && lensOn && (
        <div className="wx-center wx-center-pass">
          <div className="wx-card">
            <h1>No one fits this lens yet</h1>
            <p>{lensInfos?.find((l) => l.id === lensOn)?.note ?? 'Try another lens, another web type, or clear the fields.'}</p>
            <div className="wx-card-actions">
              <button type="button" className="wx-btn wx-btn-primary" onClick={() => changeLens(null)}>
                Show everyone
              </button>
            </div>
          </div>
        </div>
      )}
      {emptyWeb && !lensOn && (
        <div className="wx-center wx-center-pass">
          <div className="wx-card">
            <h1>{web === 'all' && fields.length === 0 ? 'No one in this web yet' : (web === 'followers' || web === 'following') && fields.length === 0 ? `No Instagram ${web} yet` : `No one in the ${fields.length ? 'chosen fields' : `${wo.label} web`} yet`}</h1>
            <p>{web === 'all' && fields.length === 0
              ? 'Upload an export to add your people, or look around the demo web.'
              : (web === 'followers' || web === 'following') && fields.length === 0
                ? `${wo.label} come from your Instagram export, and your web was built from LinkedIn. Add Instagram to see them, or show everyone you are connected to (LinkedIn, school, company and more).`
                : 'Try another web type, a wider depth, or clear the filters.'}</p>
            <div className="wx-card-actions">
              {(web !== 'all' || fields.length > 0) && (
                <button type="button" className="wx-btn wx-btn-primary" onClick={() => { setFields([]); setWeb('all'); }}>
                  Show everyone
                </button>
              )}
              <Link href="/upload" className="wx-btn"><IconUpload /> {web === 'followers' || web === 'following' ? 'Add Instagram' : 'Upload'}</Link>
              {web === 'all' && fields.length === 0 && <Link href="/explore?demo=1" className="wx-btn" prefetch={false}>Demo web</Link>}
            </div>
          </div>
        </div>
      )}

      {search && (
        <div className="wx-search-banner wx-glass" role="status">
          <span>Showing {search.people.length} {search.people.length === 1 ? 'person' : 'people'} for “{search.query}”</span>
          <button type="button" className="wx-btn" onClick={() => setSearch(null)}>Show my whole web</button>
        </div>
      )}
      <TopBar
        web={web}
        onWeb={changeWeb}
        hidden={noIg ? ['followers', 'following'] : undefined}
        view={view ?? '3d'}
        canvasView={canvasView ?? '3d'}
        onView={chooseView}
        canUse3d={canUse3d}
        onRecenter={() => setRecenterKey((k) => k + 1)}
        busy={graphLoading || expanding}
        lens={
          <LensBar
            lenses={lensInfos}
            unavailable={lensesUnavailable}
            lens={lensOn}
            onLens={changeLens}
            limit={lensLimit}
            onLimit={setLensLimit}
          />
        }
      />

      <LeftPanel
        source={source}
        viewerId={viewerId}
        graph={graph}
        loading={graphLoading}
        maxHops={maxHops}
        onMaxHops={(h) => { keepFocus(); setMaxHops(h); }}
        fields={fields}
        onFields={(f) => { keepFocus(); setFields(f); }}
        niches={niches}
        onPick={pickPerson}
        onClear={clearSelection}
        mode={panelMode}
        onMode={changeMode}
        colorBy={colorBy}
        onColorBy={changeColorBy}
        collapseKey={selectedId}
        lensSlot={
          lensOn ? (
            <LensList
              lens={lensOn}
              info={lensInfos?.find((l) => l.id === lensOn)}
              graph={graph}
              loading={graphLoading}
              limit={lensLimit}
              selectedId={selectedId}
              onPick={pickPerson}
              onHover={setListHover}
              onClear={() => changeLens(null)}
            />
          ) : undefined
        }
      >
        {visited.includes('ask') && (
          <div hidden={panelMode !== 'ask'}>
            <AskPanel viewerId={viewerId} onResult={setSearch} onPick={pickPerson} />
          </div>
        )}
        {visited.includes('outreach') && (
          <div hidden={panelMode !== 'outreach'}>
            <OutreachPanel
              source={source}
              viewerId={viewerId}
              reloadKey={reloadKey}
              selectedId={selectedId}
              onPick={pickPerson}
              onDraft={(t) => draftFor({ ...t, reason: t.reasons?.[0] })}
            />
          </div>
        )}
        {visited.includes('companies') && (
          <div hidden={panelMode !== 'companies'}>
            <CompaniesPanel
              source={source}
              viewerId={viewerId}
              reloadKey={reloadKey}
              active={panelMode === 'companies'}
              selectedId={selectedId}
              onPick={pickPerson}
              onDraft={(p) => draftFor({ ...p, reason: p.pathLabel })}
              onCompany={showCompany}
            />
          </div>
        )}
        {visited.includes('gaps') && (
          <div hidden={panelMode !== 'gaps'}>
            <GapsPanel
              source={source}
              viewerId={viewerId}
              reloadKey={reloadKey}
              colorBy={colorBy}
              onColorBy={changeColorBy}
              highlightKey={highlight?.key ?? null}
              onHighlight={(h) => {
                if (h) setSelectedId(null);
                setHighlight(h);
              }}
              onRole={(r) => {
                if (r && colorBy !== 'role') setColorBy('role');
                highlightRole(r);
              }}
            />
          </div>
        )}
        {visited.includes('niche') && (
          <div className="wx-mode" hidden={panelMode !== 'niche'}>
            <header className="wx-mode-head">
              <h2>Your niche</h2>
              <p className="wx-note">What your content is about, read from your posts.</p>
            </header>
            <NicheSummary viewerId={viewerId} />
          </div>
        )}
      </LeftPanel>

      {panelHidden ? null : selectedIsHub && selectedNode ? (
        <HubPanel hub={selectedNode} members={hubMembers} onPick={pickPerson} onClose={clearSelection} />
      ) : selectedPersonId ? (
        <PersonPanel
          key={selectedPersonId}
          detail={detailShown}
          fallbackName={selectedName || selectedNode?.label || 'Loading'}
          error={detailError}
          onRetry={() => setReloadKey((k) => k + 1)}
          web={web}
          onWeb={changeWeb}
          mode={mode}
          onMode={setMode}
          path={shownPath}
          onPick={pickPerson}
          onClose={clearSelection}
          onDraft={draftForSelected}
          planHref={viewerId ? `/roadmap?target=${encodeURIComponent(selectedPersonId)}&viewer=${encodeURIComponent(viewerId)}` : undefined}
          signals={selectedNode?.kind === 'person' && selectedNode.hop === 1 ? selectedNode : undefined}
          onInvite={detailShown?.person ? () => setInviteFor({ id: detailShown.person.id, name: detailShown.person.name }) : undefined}
          viewerIsSeed={uploaders.find((u) => u.id === viewerId)?.isSeed}
          inviteVersion={inviteVersion}
          rewardLine={rewardTerms.status === 'off' ? undefined : termsLine(termsOf(rewardTerms), { you: true })}
          viewerId={viewerId}
          askVia={askVia?.name}
          onAskIntro={detailFresh && viewerId ? () => setAskFor({ target: detailFresh.person, via: askVia }) : undefined}
        />
      ) : null}

      {(view === '2d' || view === '3d') && (
        <Legend web={web} hasPath={pathIds.length > 1} hint={!panelOpen && !highlight && !askOpen} colorBy={colorBy} activeRole={activeRole} onRole={highlightRole} flat={view === '2d'} />
      )}

      {autoHint && view === '2d' && !selectedId && (
        <div className="wx-hint wx-glass" role="status">
          <span>{autoHint}</span>
          {canUse3d && (
            <button type="button" className="wx-link" onClick={() => chooseView('3d')}>
              Try 3D
            </button>
          )}
          <button type="button" className="wx-icon-btn" onClick={() => setAutoHint(null)} aria-label="Dismiss" title="Dismiss">
            <IconClose />
          </button>
        </div>
      )}

      {highlight && view && view !== 'list' && view !== 'columns' && (
        <div className="wx-highlight wx-glass" role="status">
          <i className="wx-highlight-dot" aria-hidden />
          <span className="wx-highlight-label">{highlight.label}</span>
          <span className="wx-mono">
            {highlightShown === highlight.ids.length ? highlightShown : `${highlightShown} of ${highlight.ids.length}`} lit
          </span>
          <button type="button" className="wx-icon-btn" onClick={() => setHighlight(null)} aria-label="Clear highlight" title="Clear highlight">
            <IconClose />
          </button>
        </div>
      )}

      {!askOpen && (
        <button type="button" className="wx-coach-fab" onClick={() => setCoachOpen(true)} title="Ask Stan who to meet and how to reach them">
          <IconSpark /> <span>Ask Stan</span>
        </button>
      )}
      {/* Mounted once opened, then only hidden, so the conversation survives closing the panel. */}
      {(askOpen || askMounted) && (
        <section
          className="wx-ask wx-glass"
          aria-label="Ask Stan"
          hidden={!askOpen}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault(); // keep the current selection in the web
              e.stopPropagation();
              setCoachOpen(false);
            }
          }}
        >
          <header>
            <IconSpark />
            <h2>Ask Stan</h2>
            <button type="button" className="wx-icon-btn" onClick={() => setCoachOpen(false)} aria-label="Close Ask Stan" title="Close (Esc)">
              <IconClose />
            </button>
          </header>
          <p className="wx-note px-4 pb-2">Ask who to meet, how to reach them, or about your gaps and niche.</p>
          <div className="wx-ask-body">
            <AgentChatPanel viewerId={viewerId} onShowInWeb={showFromAgent} onDraft={draftFromAgent} />
          </div>
        </section>
      )}

      {(graphError || (notice && view !== 'list')) && (
        <div className="wx-toast" role="status">
          <span>{graphError ? `Could not refresh: ${graphError}` : notice}</span>
          {graphError ? (
            <button type="button" className="wx-link" onClick={() => setReloadKey((k) => k + 1)}>Retry</button>
          ) : (
            <button type="button" className="wx-link" onClick={() => setNotice(null)}>Dismiss</button>
          )}
        </div>
      )}

      {draft && viewerId && (
        <IntroModal key={`${draft.target.id}|${draft.kind}`} source={source} viewerId={viewerId} viewerName={viewerName} spec={draft} aiEnabled={aiEnabled} onClose={() => setDraft(null)} />
      )}

      {askFor && viewerId && (
        <AskIntroDialog key={`ask|${askFor.target.id}`} viewerId={viewerId} viewerName={viewerName} target={askFor.target} via={askFor.via} onClose={() => setAskFor(null)} />
      )}

      {inviteFor && (
        <InviteDialog key={`invite|${inviteFor.id}`} target={inviteFor} viewerId={viewerId} viewerName={viewerName} viewerIsSeed={uploaders.find((u) => u.id === viewerId)?.isSeed} onSent={() => setInviteVersion((n) => n + 1)} onClose={() => { setInviteFor(null); setInviteVersion((n) => n + 1); }} />
      )}

      <p className="wx-sr" aria-live="polite">{announce}</p>
    </div>
  );
}

export function ExplorerSkeleton() {
  return (
    <div className="wx-loading" role="status">
      <p className="wx-wordmark">Stan Campaigns</p>
      <p className="wx-mono">Laying out your web…</p>
      <span className="wx-loading-bar" aria-hidden><span /></span>
    </div>
  );
}

/** Static shell shown while the client reads the URL (Suspense fallback). */
export function ExplorerFallback() {
  return (
    <div className="wx">
      <div className="wx-canvas">
        <ExplorerSkeleton />
      </div>
    </div>
  );
}
