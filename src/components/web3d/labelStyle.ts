// HTML label styles for the web canvases. Labels are HTML, so they read the theme tokens directly.
import type { CSSProperties } from 'react';
import type { LabelSpec } from './shared';

const labelBase: CSSProperties = {
  position: 'absolute', left: 0, top: 0, opacity: 0, willChange: 'transform',
  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1,
  padding: '3px 8px', borderRadius: 8, whiteSpace: 'nowrap', maxWidth: 240,
  font: '500 12px/16px var(--font-geist-sans, ui-sans-serif, system-ui, sans-serif)',
  color: 'var(--text)', background: 'color-mix(in srgb, var(--surface) 88%, transparent)', border: '1px solid var(--border)',
  boxShadow: 'var(--shadow-sm, none)',
  transition: 'opacity 160ms cubic-bezier(.2,.8,.2,1)',
  pointerEvents: 'none',
};
export const labelSubStyle: CSSProperties = { fontWeight: 400, fontSize: 11, lineHeight: '14px', color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 220 };

export function labelStyle(tone: LabelSpec['tone']): CSSProperties {
  if (tone === 'you') {
    return {
      ...labelBase,
      font: '600 11px/14px var(--font-geist-mono, ui-monospace, monospace)',
      letterSpacing: '0.06em', textTransform: 'uppercase', color: '#FFFFFF',
      background: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: 999, zIndex: 2,
    };
  }
  if (tone === 'selected') {
    return { ...labelBase, zIndex: 3, fontWeight: 600, background: 'var(--primary, var(--text))', color: 'var(--primary-ink, var(--bg))', border: '1px solid var(--primary, var(--text))' };
  }
  if (tone === 'uploader') {
    return { ...labelBase, color: 'var(--muted)', background: 'color-mix(in srgb, var(--panel, var(--bg)) 70%, transparent)', border: '1px solid transparent', boxShadow: 'none', padding: '2px 6px' };
  }
  if (tone === 'path') return { ...labelBase, zIndex: 1, border: '1px solid color-mix(in srgb, var(--accent) 45%, var(--border))' };
  return { ...labelBase, zIndex: tone === 'hover' ? 4 : 1 };
}
