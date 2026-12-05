"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ForceGraph3D, { type ForceGraphMethods } from "react-force-graph-3d";
import { Group, Mesh, MeshBasicMaterial, SphereGeometry, TorusGeometry, Vector2 } from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {
  ACCENT_HEX,
  BG_HEX,
  HOP_HEX,
  LAYER_HEX,
  buildAmbientGraph,
  pathTo,
  towardBg,
  type AmbientLayer,
} from "./ambient-data";

type GNode = { id: number; hop: number; x: number; y: number; z: number; fx: number; fy: number; fz: number };
type GLink = { source: number | GNode; target: number | GNode; layer: AmbientLayer; key: string };

const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

export interface AmbientWebCanvasProps {
  /** Stop rendering entirely (hero off-screen or tab hidden). */
  paused: boolean;
  nodeCount?: number;
  bloom?: boolean;
  /** Recolour every thread in one layer colour (hover on the layer chips). */
  highlight?: AmbientLayer | null;
  onReady?: () => void;
}

export default function AmbientWebCanvas({ paused, nodeCount = 150, bloom = true, highlight = null, onReady }: AmbientWebCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<ForceGraphMethods<GNode, GLink> | undefined>(undefined);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [targetId, setTargetId] = useState<number | null>(null);

  const source = useMemo(() => buildAmbientGraph(nodeCount, 7), [nodeCount]);
  // Stable object: a new graphData reference would rebuild the scene.
  const data = useMemo(
    () => ({
      nodes: source.nodes.map<GNode>((n) => ({ id: n.id, hop: n.hop, x: n.x, y: n.y, z: n.z, fx: n.x, fy: n.y, fz: n.z })),
      links: source.links.map<GLink>((l) => ({
        // Tree links run parent -> child, so path particles travel outward from You.
        source: l.source,
        target: l.target,
        layer: l.layer,
        key: pairKey(l.source, l.target),
      })),
    }),
    [source],
  );

  const pathKeys = useMemo(() => {
    const keys = new Set<string>();
    if (targetId === null) return keys;
    const ids = pathTo(source, targetId);
    for (let i = 1; i < ids.length; i++) keys.add(pairKey(ids[i - 1], ids[i]));
    return keys;
  }, [source, targetId]);
  const pathNodes = useMemo(() => new Set(targetId === null ? [] : pathTo(source, targetId)), [source, targetId]);

  // Measure the container: the library defaults to window size otherwise.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setSize({ w: Math.round(width), h: Math.round(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Renderer setup + bloom, once per graph instance (strict mode safe via cleanup).
  const ready = size !== null;
  useEffect(() => {
    if (!ready) return;
    const fg = fgRef.current;
    if (!fg) return;
    fg.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    fg.cameraPosition({ x: 0, y: 70, z: 470 });
    let pass: UnrealBloomPass | null = null;
    if (bloom) {
      try {
        pass = new UnrealBloomPass(new Vector2(window.innerWidth, window.innerHeight), 0.55, 0.4, 0.55);
        fg.postProcessingComposer().addPass(pass);
      } catch {
        pass = null;
      }
    }
    onReady?.();
    return () => {
      if (pass) {
        try {
          fg.postProcessingComposer().removePass(pass);
          pass.dispose();
        } catch {
          /* renderer already gone */
        }
      }
    };
    // onReady is intentionally not a dependency: it must not re-run renderer setup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, bloom]);

  // Slow orbit + pause/resume of the whole render loop.
  useEffect(() => {
    if (!ready) return;
    const fg = fgRef.current;
    if (!fg) return;
    if (paused) {
      fg.pauseAnimation();
      return;
    }
    fg.resumeAnimation();
    let raf = 0;
    let last = performance.now();
    const cam = fg.camera().position;
    let angle = Math.atan2(cam.x, cam.z);
    const dist = 470;
    const step = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      angle += dt * 0.00007; // one turn in about 90 seconds
      fg.cameraPosition({ x: Math.sin(angle) * dist, y: 70, z: Math.cos(angle) * dist });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [ready, paused]);

  // The lime path re-rolls to a new person every 5 seconds.
  useEffect(() => {
    if (paused) return;
    const outer = source.nodes.filter((n) => n.hop >= 2);
    let i = 0;
    const roll = () => {
      i = (i * 7 + 13) % outer.length;
      setTargetId(outer[i].id);
    };
    const first = window.setTimeout(roll, 600);
    const iv = window.setInterval(roll, 5000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(iv);
    };
  }, [source, paused]);

  const youObject = useMemo(() => {
    const g = new Group();
    g.add(new Mesh(new SphereGeometry(5, 20, 20), new MeshBasicMaterial({ color: 0xffffff })));
    const ring = new Mesh(new TorusGeometry(10, 0.5, 8, 64), new MeshBasicMaterial({ color: ACCENT_HEX }));
    ring.rotation.x = Math.PI / 2.4;
    g.add(ring);
    return g;
  }, []);

  const nodeThreeObject = useCallback((n: GNode) => (n.hop === 0 ? youObject : (false as unknown as Group)), [youObject]);
  const nodeColor = useCallback(
    (n: GNode) => (pathNodes.has(n.id) ? "#FFFFFF" : HOP_HEX[Math.min(n.hop, 3)]),
    [pathNodes],
  );
  const nodeVal = useCallback((n: GNode) => (n.hop === 1 ? 4 : n.hop === 2 ? 2 : 1), []);
  const isPath = useCallback((l: GLink) => pathKeys.has(l.key), [pathKeys]);
  const linkColor = useCallback(
    (l: GLink) => (pathKeys.has(l.key) ? ACCENT_HEX : towardBg(LAYER_HEX[highlight ?? l.layer], highlight ? 0.35 : 0.5)),
    [pathKeys, highlight],
  );
  const linkWidth = useCallback((l: GLink) => (isPath(l) ? 1.3 : 0), [isPath]);
  const linkParticles = useCallback((l: GLink) => (isPath(l) ? 3 : 0), [isPath]);

  return (
    <div ref={wrapRef} className="absolute inset-0" role="img" aria-label="An animated web of about 150 people, with one path lit from you to someone three steps away">
      {size && (
        <ForceGraph3D<GNode, GLink>
          ref={fgRef}
          width={size.w}
          height={size.h}
          graphData={data}
          backgroundColor={BG_HEX}
          showNavInfo={false}
          enablePointerInteraction={false}
          enableNavigationControls={false}
          enableNodeDrag={false}
          warmupTicks={0}
          cooldownTicks={1}
          nodeRelSize={2.4}
          nodeVal={nodeVal}
          nodeColor={nodeColor}
          nodeOpacity={0.95}
          nodeResolution={10}
          nodeThreeObject={nodeThreeObject}
          linkColor={linkColor}
          linkOpacity={0.55}
          linkWidth={linkWidth}
          linkDirectionalParticles={linkParticles}
          linkDirectionalParticleWidth={2.4}
          linkDirectionalParticleSpeed={0.012}
          linkDirectionalParticleColor={() => ACCENT_HEX}
        />
      )}
    </div>
  );
}
