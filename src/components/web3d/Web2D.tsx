'use client';

// Safe-to-import entry point for the flat (canvas) web; the canvas touches `window` at import time.
import dynamic from 'next/dynamic';
import type { Web2DProps } from './Web2DCanvas';

export type { Web2DProps } from './Web2DCanvas';

const Canvas = dynamic(() => import('./Web2DCanvas'), {
  ssr: false,
  loading: () => <div style={{ width: '100%', height: '100%', background: 'var(--panel, var(--bg))' }} />,
});

export function Web2D(props: Web2DProps) {
  return <Canvas {...props} />;
}

export default Web2D;
