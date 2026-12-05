'use client';

// Small shared pieces for the closeness signals: confidence dot, role and tie chips, copy button.
import { useEffect, useRef, useState } from 'react';
import type { Confidence, NetworkRole, TieCategory } from '@/lib/types';
import { ROLE_COLORS } from '@/components/web3d/palette';
import { IconCheck, IconCopy, IconRetry } from './icons';
import { CONFIDENCE_HINTS, CONFIDENCE_LABELS, ROLE_HINTS, ROLE_LABELS, TIE_LABELS } from './meta';

/** Brightness, not hue: solid = high, grey = medium, hollow = low. */
export function ConfDot({ level }: { level?: Confidence }) {
  if (!level) return null;
  const label = `${CONFIDENCE_LABELS[level]} confidence: ${CONFIDENCE_HINTS[level]}`;
  return <i className="wx-conf" data-level={level} role="img" aria-label={label} title={label} />;
}

export function RoleChip({ role }: { role?: NetworkRole }) {
  if (!role) return null;
  return (
    <span className="wx-tag" title={ROLE_HINTS[role]}>
      <i className="wx-dot" style={{ background: ROLE_COLORS[role] }} />
      {ROLE_LABELS[role]}
    </span>
  );
}

export function TieChip({ tie }: { tie?: TieCategory }) {
  if (!tie) return null;
  return <span className="wx-tag" data-tie={tie}>{TIE_LABELS[tie]}</span>;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function CopyButton({ text, label = 'Copy', className = 'wx-mini' }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        setState((await copyText(text)) ? 'ok' : 'fail');
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setState('idle'), 2000);
      }}
    >
      {state === 'ok' ? <IconCheck /> : <IconCopy />}
      <span aria-live="polite">{state === 'ok' ? 'Copied' : state === 'fail' ? 'Copy failed' : label}</span>
    </button>
  );
}

/** Loading, error and empty states shared by the side-panel views. */
export function PanelState({ loading, error, empty, onRetry, rows = 4 }: { loading: boolean; error: string | null; empty?: string | false | null; onRetry?: () => void; rows?: number }) {
  if (loading) {
    return (
      <div className="wx-skel-list" role="status" aria-label="Loading">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="wx-skel" style={{ height: 68 }} />
        ))}
      </div>
    );
  }
  if (error) {
    return (
      <div className="wx-panel-error" role="alert">
        <p>This view is not available right now.</p>
        <p className="wx-note">{error}</p>
        {onRetry && (
          <button type="button" className="wx-mini" onClick={onRetry}>
            <IconRetry /> Try again
          </button>
        )}
      </div>
    );
  }
  if (empty) return <p className="wx-note wx-panel-empty">{empty}</p>;
  return null;
}
