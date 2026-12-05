'use client';

// Safe-to-import entry point for the 3D web. The canvas itself touches `window` at import time, so
// it is loaded with next/dynamic and ssr: false and never renders on the server.
import dynamic from 'next/dynamic';
import type { Web3DProps } from './Web3DCanvas';

export type { Web3DProps } from './Web3DCanvas';

const Canvas = dynamic(() => import('./Web3DCanvas'), {
  ssr: false,
  loading: () => <div style={{ width: '100%', height: '100%', background: 'var(--panel, var(--bg))' }} />,
});

export function Web3D(props: Web3DProps) {
  return <Canvas {...props} />;
}

export default Web3D;
