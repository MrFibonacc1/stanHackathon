// Generated demo web for the landing hero. Deterministic (fixed-seed PRNG) so the
// server-rendered SVG fallback and the client canvas agree, and positions are
// precomputed in hop shells so no force simulation has to run.

export const LAYER_HEX = {
  linkedin: "#5AA9FF",
  igFollowers: "#FF6FA3",
  igFollowing: "#FF9A4D",
  school: "#2DD4BF",
  company: "#A78BFA",
  field: "#EBCB6B",
} as const;
export type AmbientLayer = keyof typeof LAYER_HEX;

export const HOP_HEX = ["#FFFFFF", "#F2F2F2", "#A9A9A9", "#6A6A6A"] as const;
export const ACCENT_HEX = "#3BB4F6";
export const BG_HEX = "#1E1E1E";

/** CSS variables behind each layer, so SVG and canvas follow the theme. */
export const LAYER_VAR: Record<AmbientLayer, string> = {
  linkedin: "--l-linkedin",
  igFollowers: "--l-ig-followers",
  igFollowing: "--l-ig-following",
  school: "--l-school",
  company: "--l-company",
  field: "--l-field",
};
/** You, 1st, 2nd, 3rd degree. */
export const HOP_VAR = ["--accent", "--hop-1", "--hop-2", "--hop-3"] as const;

export interface AmbientPalette {
  dark: boolean;
  bg: string;
  accent: string;
  you: string;
  hop: string[];
  layer: Record<AmbientLayer, string>;
}

/** Reads the live theme colours from CSS variables (call again after the theme changes). */
export function readPalette(bgVar = "--panel"): AmbientPalette {
  const cs = getComputedStyle(document.documentElement);
  // Values may arrive minified (#fff) or with alpha (#0a84ff14); normalise to #rrggbb.
  const v = (name: string, fallback: string) => {
    const raw = cs.getPropertyValue(name).trim();
    if (/^#[0-9a-f]{6}/i.test(raw)) return raw.slice(0, 7);
    if (/^#[0-9a-f]{3,4}$/i.test(raw)) return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
    return fallback;
  };
  const dark = document.documentElement.getAttribute("data-theme") === "dark";
  const layer = {} as Record<AmbientLayer, string>;
  for (const k of Object.keys(LAYER_VAR) as AmbientLayer[]) layer[k] = v(LAYER_VAR[k], LAYER_HEX[k]);
  const accent = v("--accent", ACCENT_HEX);
  return {
    dark,
    bg: v(bgVar, BG_HEX),
    accent,
    you: dark ? "#FFFFFF" : accent,
    hop: [accent, v("--hop-1", HOP_HEX[1]), v("--hop-2", HOP_HEX[2]), v("--hop-3", HOP_HEX[3])],
    layer,
  };
}

export interface AmbientNode {
  id: number;
  hop: number;
  parent: number | null;
  x: number;
  y: number;
  z: number;
}
export interface AmbientLink {
  source: number;
  target: number;
  layer: AmbientLayer;
  /** true for the parent -> child links that form the hop tree */
  tree: boolean;
}
export interface AmbientGraph {
  nodes: AmbientNode[];
  links: AmbientLink[];
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHELL = 62;
const LAYERS = Object.keys(LAYER_HEX) as AmbientLayer[];

export function buildAmbientGraph(total = 150, seed = 7): AmbientGraph {
  const rnd = mulberry32(seed);
  const nodes: AmbientNode[] = [{ id: 0, hop: 0, parent: null, x: 0, y: 0, z: 0 }];
  const links: AmbientLink[] = [];
  const branchLayer = new Map<number, AmbientLayer>();

  const n1 = Math.max(8, Math.round(total * 0.1));
  const n2 = Math.round(total * 0.34);
  const n3 = Math.max(0, total - 1 - n1 - n2);

  // 1st degree: spread evenly over a sphere (Fibonacci lattice) with a little jitter.
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n1; i++) {
    const y = 1 - ((i + 0.5) / n1) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = i * golden;
    const rad = SHELL * (0.85 + rnd() * 0.3);
    const id = nodes.length;
    nodes.push({ id, hop: 1, parent: 0, x: Math.cos(th) * r * rad, y: y * rad, z: Math.sin(th) * r * rad });
    const layer = LAYERS[i % LAYERS.length];
    branchLayer.set(id, layer);
    links.push({ source: 0, target: id, layer, tree: true });
  }

  // 2nd and 3rd degree: each sits one shell out from a parent, fanned around the parent's direction.
  const addShell = (count: number, hop: number, spread: number) => {
    const parents = nodes.filter((n) => n.hop === hop - 1);
    for (let i = 0; i < count; i++) {
      // Skewed pick so a few parents become visible connectors.
      const p = parents[Math.floor(Math.pow(rnd(), 1.6) * parents.length)];
      const len = Math.hypot(p.x, p.y, p.z) || 1;
      const dir = { x: p.x / len, y: p.y / len, z: p.z / len };
      const jx = (rnd() - 0.5) * spread;
      const jy = (rnd() - 0.5) * spread;
      const jz = (rnd() - 0.5) * spread;
      let vx = dir.x + jx;
      let vy = dir.y + jy;
      let vz = dir.z + jz;
      const vl = Math.hypot(vx, vy, vz) || 1;
      vx /= vl;
      vy /= vl;
      vz /= vl;
      const rad = SHELL * hop * (0.88 + rnd() * 0.24);
      const id = nodes.length;
      nodes.push({ id, hop, parent: p.id, x: vx * rad, y: vy * rad, z: vz * rad });
      const layer = rnd() < 0.75 ? (branchLayer.get(p.id) ?? "linkedin") : LAYERS[Math.floor(rnd() * LAYERS.length)];
      branchLayer.set(id, layer);
      links.push({ source: p.id, target: id, layer, tree: true });
    }
  };
  addShell(n2, 2, 1.1);
  addShell(n3, 3, 0.8);

  // Cross links between nearby people so it reads as a web, not a tree.
  const want = Math.round(total * 1.0);
  const seen = new Set<string>();
  let guard = 0;
  while (links.length < total - 1 + want && guard++ < want * 40) {
    const a = nodes[1 + Math.floor(rnd() * (nodes.length - 1))];
    let best: AmbientNode | null = null;
    let bestD = Infinity;
    for (let k = 0; k < 10; k++) {
      const b = nodes[1 + Math.floor(rnd() * (nodes.length - 1))];
      if (b.id === a.id || Math.abs(b.hop - a.hop) > 1) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    if (!best || bestD > SHELL * 1.5) continue;
    const key = a.id < best.id ? `${a.id}-${best.id}` : `${best.id}-${a.id}`;
    if (seen.has(key) || best.parent === a.id || a.parent === best.id) continue;
    seen.add(key);
    links.push({ source: a.id, target: best.id, layer: branchLayer.get(a.id) ?? "linkedin", tree: false });
  }
  return { nodes, links };
}

/** Ids from You out to the target, following parents. */
export function pathTo(graph: AmbientGraph, targetId: number): number[] {
  const out: number[] = [];
  let cur: AmbientNode | undefined = graph.nodes[targetId];
  while (cur) {
    out.unshift(cur.id);
    cur = cur.parent === null ? undefined : graph.nodes[cur.parent];
  }
  return out;
}

/** Mix a hex colour toward the background. t = 0 keeps the colour, 1 gives the background. */
export function towardBg(hex: string, t: number, bg: string = BG_HEX): string {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const c = [0, 1, 2].map((i) => Math.round(p(hex, i) * (1 - t) + p(bg, i) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
