import type { NetworkRole, WebId } from '@/lib/types';
import { HOP_CSS, ROLE_CSS } from '@/components/web3d/palette';
import { ALL_LAYERS, ROLE_HINTS, ROLE_IDS, ROLE_LABELS, webOption } from './meta';

interface Props {
  web: WebId;
  hasPath: boolean;
  hint: boolean;
  colorBy?: 'hop' | 'role';
  /** The role currently lit in the web, if any. */
  activeRole?: NetworkRole | null;
  /** Light everyone with this role (null clears). Only offered while colouring by role. */
  onRole?: (role: NetworkRole | null) => void;
  /** The flat (2D) view: drag pans instead of rotating. */
  flat?: boolean;
}

export function Legend({ web, hasPath, hint, colorBy = 'hop', activeRole = null, onRole, flat = false }: Props) {
  const layers = web === 'all' ? ALL_LAYERS : [webOption(web)];
  return (
    <div className="wx-legend wx-glass" aria-label="Legend">
      {colorBy === 'role' ? (
        <ul>
          {ROLE_IDS.map((role) => (
            <li key={role}>
              <button type="button" className="wx-legend-role" aria-pressed={activeRole === role} onClick={() => onRole?.(activeRole === role ? null : role)} title={`${ROLE_HINTS[role]} Click to light them up.`}>
                <i className="wx-legend-dot" style={{ background: ROLE_CSS[role] }} />
                {ROLE_LABELS[role]}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ul>
          {['You', '1st', '2nd', '3rd'].map((label, i) => (
            <li key={label}>
              <i className="wx-legend-dot" data-you={i === 0 || undefined} style={{ background: HOP_CSS[i] }} />
              {label}
            </li>
          ))}
        </ul>
      )}
      <span className="wx-legend-div" aria-hidden />
      <ul data-many={layers.length > 2 || undefined}>
        {layers.map((w) => (
          <li key={w.id}>
            <i className="wx-legend-line" style={{ background: `var(${w.cssVar}, ${w.hex})` }} />
            <span>{w.label}</span>
          </li>
        ))}
        {hasPath && (
          <li>
            <i className="wx-legend-line wx-legend-path" />
            Path
          </li>
        )}
      </ul>
      {hint && <span className="wx-legend-hint">{flat ? 'drag to pan' : 'drag to rotate'} · scroll to zoom · click a person</span>}
    </div>
  );
}
