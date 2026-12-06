'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { api, type PersonMatch, type WebSearchResult } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { memberToken } from '@/components/campaigns/teamUtil';
import { IconSearch, IconSpark } from './icons';

const EXAMPLES = [
  'Designers at Shopify',
  'People who went to Waterloo and work in AI',
  'Food creators in Toronto',
  'Founders I can reach through one friend',
];

/**
 * "Ask your web": describe who you are looking for in plain words; we find people on and off Stan Campaigns
 * and draw them as a web. Before a search, it lists your closest matches on the platform.
 */
export function AskPanel({ viewerId, onResult, onPick }: {
  viewerId: PersonId | null;
  /** The search's web (or null to go back to the full web). */
  onResult: (r: WebSearchResult | null) => void;
  onPick: (id: PersonId, name?: string) => void;
}) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<WebSearchResult | null>(null);
  const [closest, setClosest] = useState<PersonMatch[] | null>(null);

  useEffect(() => {
    if (!viewerId) return;
    let alive = true;
    api.closestMatches(viewerId, 8).then((m) => { if (alive) setClosest(m); }, () => { if (alive) setClosest([]); });
    return () => { alive = false; };
  }, [viewerId]);

  const run = async (text: string) => {
    const t = text.trim();
    if (!viewerId || t.length < 3) return;
    setQ(t);
    setBusy(true);
    setErr(null);
    try {
      const r = await api.webSearch(viewerId, { q: t, token: memberToken(viewerId) });
      setResult(r);
      onResult(r);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The search did not work.');
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void run(q); };
  const clear = () => { setResult(null); onResult(null); setQ(''); };

  const tags = result ? [...result.parsed.roles, ...result.parsed.companies, ...result.parsed.schools, ...result.parsed.places, ...result.parsed.niches] : [];

  return (
    <div className="wx-section" style={{ gap: 14 }}>
      <form onSubmit={submit} className="wx-search">
        <IconSearch className="wx-search-icon" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Who are you looking for?" aria-label="Ask your web" maxLength={200} />
      </form>
      {!result && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {EXAMPLES.map((x) => (
            <button key={x} type="button" className="wx-chip wx-ask-example" onClick={() => void run(x)} disabled={busy}>{x}</button>
          ))}
        </div>
      )}
      {busy && <p className="wx-note">Searching your web…</p>}
      {err && <p className="wx-note" role="alert" style={{ color: 'var(--danger, #e5484d)' }}>{err}</p>}

      {result && !busy && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <p className="wx-label" style={{ margin: 0 }}>
              {result.people.length} {result.people.length === 1 ? 'person' : 'people'}{result.partial ? ' (close matches)' : ''}
            </p>
            <button type="button" className="wx-link" onClick={clear}>Show my whole web</button>
          </div>
          {tags.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {tags.map((t) => <span key={t} className="wx-chip" data-static>{t}</span>)}
              {result.source === 'ai' && <span className="wx-note" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><IconSpark /> read by AI</span>}
            </div>
          )}
          <ul className="wx-ask-list">
            {result.people.map((p) => (
              <li key={p.person.id}>
                <button type="button" onClick={() => onPick(p.person.id, p.person.name)} className="wx-ask-row">
                  <span className="wx-ask-name">
                    {p.person.name}
                    {p.onPlatform && <span className="wx-ask-badge">On Stan</span>}
                  </span>
                  <span className="wx-ask-why">{p.why}</span>
                  <span className="wx-ask-meta">{p.hop === null ? 'No route yet' : p.hop <= 1 ? 'You know them' : p.via ? `Through ${p.via.name}` : `${p.hop} steps away`}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {!result && closest && closest.length > 0 && (
        <>
          <p className="wx-label" style={{ margin: '6px 0 0' }}>Your closest matches on Stan</p>
          <ul className="wx-ask-list">
            {closest.map((m) => (
              <li key={m.person.id}>
                <button type="button" onClick={() => onPick(m.person.id, m.person.name)} className="wx-ask-row">
                  <span className="wx-ask-name">{m.person.name}<span className="wx-ask-score">{Math.round(m.score * 100)}</span></span>
                  <span className="wx-ask-why">{m.reason}</span>
                  {m.prefHits && m.prefHits.length > 0 && <span className="wx-ask-meta">{m.prefHits.join(' · ')}</span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
