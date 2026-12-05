'use client';

import type { GapAnalysis } from '@/lib/api-client';
import type { NetworkRole, PersonId } from '@/lib/types';
import { ROLE_CSS } from '@/components/web3d/palette';
import type { ExplorerSource } from './dev-fixture';
import { PanelState } from './bits';
import { ROLE_HINTS, plural } from './meta';
import { useLoad } from './useLoad';

interface Props {
  source: ExplorerSource;
  viewerId: PersonId | null;
  reloadKey: number;
  colorBy: 'hop' | 'role';
  onColorBy: (c: 'hop' | 'role') => void;
  highlightKey: string | null;
  onHighlight: (h: { key: string; label: string; ids: PersonId[] } | null) => void;
  /** Light everyone in the loaded web with this role (null clears). */
  onRole?: (role: NetworkRole | null) => void;
}

const ROLE_ROWS: { role: NetworkRole; key: keyof GapAnalysis['totals']; label: string }[] = [
  { role: 'bridge', key: 'bridges', label: 'Bridges' },
  { role: 'anchor', key: 'anchors', label: 'Anchors' },
  { role: 'explorer', key: 'explorers', label: 'Explorers' },
  { role: 'dormant', key: 'dormant', label: 'Dormant' },
];
const KIND_LABEL = { strength: 'Strength', gap: 'Gap', action: 'Next step' } as const;
const clamp = (n: unknown) => Math.max(0, Math.min(100, typeof n === 'number' && isFinite(n) ? Math.round(n) : 0));

/** Bridging vs bonding, role mix, how solid the data is, per-field coverage and what to do about it. */
export function GapsPanel({ source, viewerId, reloadKey, colorBy, onColorBy, highlightKey, onHighlight, onRole }: Props) {
  const { data, error, loading, retry } = useLoad(viewerId ? `${viewerId}|${reloadKey}` : '', () => source.gaps(viewerId!));

  if (!data) {
    return (
      <div className="wx-mode">
        <header className="wx-mode-head"><h2>Gaps in your web</h2></header>
        <PanelState loading={loading || !viewerId} error={error} onRetry={retry} />
      </div>
    );
  }

  const totals = data.totals ?? { direct: 0, bridges: 0, anchors: 0, explorers: 0, dormant: 0 };
  const conf = data.confidence ?? { high: 0, medium: 0, low: 0 };
  const confTotal = conf.high + conf.medium + conf.low;
  const fields = data.fields ?? [];
  const insights = data.insights ?? [];
  const maxShare = Math.max(0.01, ...fields.map((f) => f.share ?? 0));

  return (
    <div className="wx-mode">
      <header className="wx-mode-head">
        <h2>Gaps in your web</h2>
        <p className="wx-note">
          Where your network is thin: fields where you barely know anyone, and the people who could bridge you there.
          Based on {plural(totals.direct ?? 0, 'direct contact')}.
        </p>
      </header>

      <section className="wx-meters">
        <Meter label="Bridging" value={clamp(data.bridgingScore)} hint="How much of your reach crosses into groups outside your own." />
        <Meter label="Bonding" value={clamp(data.bondingScore)} hint="How tightly your close contacts know each other." />
      </section>

      <section className="wx-section">
        <div className="wx-label-row">
          <h3 className="wx-label">Roles</h3>
          <button type="button" className="wx-switch" role="switch" aria-checked={colorBy === 'role'} onClick={() => onColorBy(colorBy === 'role' ? 'hop' : 'role')}>
            <i aria-hidden /> Colour web by role
          </button>
        </div>
        <ul className="wx-roles">
          {ROLE_ROWS.map((r) => (
            <li key={r.role}>
              <button
                type="button"
                title={`${ROLE_HINTS[r.role]} Click to light them up in the web.`}
                aria-pressed={highlightKey === `role-${r.role}`}
                disabled={!onRole || !(totals[r.key] ?? 0)}
                onClick={() => onRole?.(highlightKey === `role-${r.role}` ? null : r.role)}
              >
                <span className="wx-mono">{(totals[r.key] ?? 0).toLocaleString()}</span>
                <span><i className="wx-dot" style={{ background: ROLE_CSS[r.role] }} /> {r.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="wx-section">
        <h3 className="wx-label">How solid the data is</h3>
        {confTotal === 0 ? (
          <p className="wx-note">No closeness signals yet. Add your messages export to measure real interaction.</p>
        ) : (
          <>
            <div className="wx-stack" role="img" aria-label={`Confidence: ${conf.high} high, ${conf.medium} medium, ${conf.low} low`}>
              {(['high', 'medium', 'low'] as const).map((k) => conf[k] > 0 && <span key={k} data-level={k} style={{ flexGrow: conf[k] }} />)}
            </div>
            <ul className="wx-stack-key">
              {(['high', 'medium', 'low'] as const).map((k) => (
                <li key={k}>
                  <i className="wx-conf" data-level={k} /> <span className="wx-mono">{conf[k]}</span> {k}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {fields.length > 0 && (
        <section className="wx-section">
          <div className="wx-label-row">
            <h3 className="wx-label">Field coverage</h3>
            <span className="wx-note">1st · 2nd</span>
          </div>
          <ul className="wx-coverage">
            {fields.map((f) => (
              <li key={f.field} data-status={f.status}>
                <span className="wx-cov-name">{f.label}</span>
                <span className="wx-status" data-status={f.status}>{f.status}</span>
                <span className="wx-mono wx-niche-counts">{f.direct ?? 0} · {f.secondDegree ?? 0}</span>
                <span className="wx-bar" aria-hidden>
                  <span style={{ width: `${f.direct ? Math.max(3, Math.round(((f.share ?? 0) / maxShare) * 100)) : 0}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {insights.length > 0 && (
        <section className="wx-section">
          <h3 className="wx-label">What this means</h3>
          <ul className="wx-insights">
            {insights.map((ins, i) => {
              const ids = ins.personIds ?? [];
              const key = `insight-${i}`;
              const on = highlightKey === key;
              return (
                <li key={key} className="wx-insight" data-kind={ins.kind} data-active={on || undefined}>
                  <span className="wx-insight-kind">{KIND_LABEL[ins.kind] ?? 'Note'}</span>
                  <h4>{ins.title}</h4>
                  <p>{ins.body}</p>
                  {ids.length > 0 && (
                    <button type="button" className="wx-mini" aria-pressed={on} onClick={() => onHighlight(on ? null : { key, label: ins.title, ids })}>
                      {on ? 'Clear highlight' : `Show ${plural(ids.length, 'person', 'people')} in the web`}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function Meter({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="wx-meter" title={hint}>
      <div className="wx-meter-top">
        <span className="wx-label">{label}</span>
        <span className="wx-mono wx-meter-num">{value}<small>/100</small></span>
      </div>
      <div className="wx-meter-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
        <span style={{ width: `${value}%` }} />
      </div>
      <p className="wx-note">{hint}</p>
    </div>
  );
}
