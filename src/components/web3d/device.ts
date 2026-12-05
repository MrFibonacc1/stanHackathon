// Environment checks shared by the renderers and the explorer's 2D / 3D choice. Browser only.

let webgl: boolean | null = null;
export function detectWebGL(): boolean {
  if (webgl !== null) return webgl;
  try {
    const c = document.createElement('canvas');
    webgl = !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    webgl = false;
  }
  return webgl;
}

/** Why this device should start in 2D, or null when 3D is fine. */
export function weakDeviceReason(): string | null {
  if (typeof window === 'undefined') return null;
  if (!detectWebGL()) return 'no-webgl';
  const phone = window.matchMedia('(pointer: coarse)').matches && window.matchMedia('(max-width: 900px)').matches;
  if (phone) return 'phone';
  const cores = navigator.hardwareConcurrency;
  if (cores && cores <= 4) return 'cores';
  return null;
}

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
export function subscribeReduced(cb: () => void): () => void {
  const mq = window.matchMedia(REDUCED_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
export const getReduced = () => window.matchMedia(REDUCED_QUERY).matches;
export const getReducedServer = () => false;
