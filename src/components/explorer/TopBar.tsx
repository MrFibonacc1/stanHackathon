'use client';

import Link from 'next/link';
import type { UploaderSummary } from '@/lib/api-client';
import type { PersonId, WebId } from '@/lib/types';
import { IconCube, IconFlag, IconList, IconSpark, IconTarget, IconUpload } from './icons';
import { WEB_OPTIONS, webColor } from './meta';

interface Props {
  web: WebId;
  onWeb: (web: WebId) => void;
  uploaders: UploaderSummary[];
  viewerId: PersonId | null;
  onViewer: (id: PersonId) => void;
  view: '3d' | 'list';
  onView: (v: '3d' | 'list') => void;
  canUse3d: boolean;
  glow: boolean;
  onGlow: (g: boolean) => void;
  onRecenter: () => void;
  busy: boolean;
}

export function TopBar({ web, onWeb, uploaders, viewerId, onViewer, view, onView, canUse3d, glow, onGlow, onRecenter, busy }: Props) {
  return (
    <header className="wx-top wx-glass">
      <Link href="/" className="wx-wordmark" aria-label="Weft home">
        Weft
      </Link>
      <div className="wx-webs" role="radiogroup" aria-label="Web type">
        {WEB_OPTIONS.map((w) => (
          <button
            key={w.id}
            type="button"
            role="radio"
            aria-checked={web === w.id}
            className="wx-web"
            data-active={web === w.id || undefined}
            style={{ '--wc': webColor(w.id) } as React.CSSProperties}
            onClick={() => onWeb(w.id)}
            title={`Show ${w.long}`}
          >
            <span className="wx-dot" />
            {w.label}
          </button>
        ))}
        <span className="wx-busy" data-on={busy || undefined} aria-hidden />
      </div>
      <div className="wx-top-right">
        {uploaders.length > 0 && (
          <label className="wx-viewas">
            <span>View as</span>
            <select value={viewerId ?? ''} onChange={(e) => onViewer(e.target.value)} aria-label="View the web as">
              {viewerId && !uploaders.some((u) => u.id === viewerId) && <option value={viewerId}>Me</option>}
              {uploaders.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="wx-icon-group">
          <button
            type="button"
            className="wx-icon-btn"
            aria-pressed={view === 'list'}
            onClick={() => onView(view === 'list' ? '3d' : 'list')}
            disabled={view === 'list' && !canUse3d}
            title={view === 'list' ? 'Back to the 3D web' : 'Show as a 2D list'}
            aria-label={view === 'list' ? 'Back to the 3D web' : 'Show as a 2D list'}
          >
            {view === 'list' ? <IconCube /> : <IconList />}
          </button>
          <button type="button" className="wx-icon-btn" onClick={onRecenter} disabled={view === 'list'} title="Recenter" aria-label="Recenter the web">
            <IconTarget />
          </button>
          <button type="button" className="wx-icon-btn wx-glow-btn" aria-pressed={glow} onClick={() => onGlow(!glow)} disabled={view === 'list'} title="Glow" aria-label="Toggle glow">
            <IconSpark />
          </button>
        </div>
        <Link href="/campaigns" className="wx-upload" title="Campaigns matched to your web" aria-label="Campaigns">
          <IconFlag />
          <span>Campaigns</span>
        </Link>
        <Link href="/upload" className="wx-upload" aria-label="Upload">
          <IconUpload />
          <span>Upload</span>
        </Link>
      </div>
    </header>
  );
}
