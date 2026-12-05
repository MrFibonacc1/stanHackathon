import { HOP_VAR, LAYER_VAR, buildAmbientGraph, pathTo } from "./ambient-data";

// Pre-rendered constellation: shown while the canvas loads, and instead of it when
// WebGL is unavailable or reduced motion is preferred. Colours come from CSS variables,
// so it follows the theme with no JavaScript.
const graph = buildAmbientGraph(150, 7);
const ANGLE = 0.6;
const TILT = 0.28;
const CAM = 520;

function project(x: number, y: number, z: number) {
  const x1 = x * Math.cos(ANGLE) + z * Math.sin(ANGLE);
  const z1 = -x * Math.sin(ANGLE) + z * Math.cos(ANGLE);
  const y1 = y * Math.cos(TILT) - z1 * Math.sin(TILT);
  const z2 = y * Math.sin(TILT) + z1 * Math.cos(TILT);
  const s = CAM / (CAM - z2);
  return { x: Math.round(x1 * s * 10) / 10, y: Math.round(-y1 * s * 10) / 10, s };
}

const pts = graph.nodes.map((n) => project(n.x, n.y, n.z));
const target = graph.nodes.filter((n) => n.hop === 3)[11]?.id ?? graph.nodes.length - 1;
const path = pathTo(graph, target);

export function StaticWeb({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="-260 -230 520 460"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
      focusable="false"
    >
      <g strokeWidth="0.5" strokeOpacity="0.38" fill="none">
        {graph.links.map((l, i) => (
          <line
            key={i}
            x1={pts[l.source].x}
            y1={pts[l.source].y}
            x2={pts[l.target].x}
            y2={pts[l.target].y}
            style={{ stroke: `var(${LAYER_VAR[l.layer]})` }}
          />
        ))}
      </g>
      <polyline
        points={path.map((id) => `${pts[id].x},${pts[id].y}`).join(" ")}
        fill="none"
        style={{ stroke: "var(--accent)" }}
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g>
        {graph.nodes.map((n, i) =>
          n.hop === 0 ? null : (
            <circle
              key={i}
              cx={pts[i].x}
              cy={pts[i].y}
              r={Math.round((n.hop === 1 ? 2.6 : n.hop === 2 ? 1.9 : 1.4) * pts[i].s * 10) / 10}
              style={{ fill: `var(${HOP_VAR[n.hop]})` }}
            />
          ),
        )}
      </g>
      <circle cx={pts[0].x} cy={pts[0].y} r="9" fill="none" style={{ stroke: "var(--accent)" }} strokeWidth="1" />
      <circle cx={pts[0].x} cy={pts[0].y} r="4.5" style={{ fill: "var(--accent)" }} />
    </svg>
  );
}
