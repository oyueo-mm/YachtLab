import { useMemo } from "react";
import { ChartFrame } from "../ui/charts";
import { route } from "./behavior-labels";
import type { Cat } from "./behavior-model";

/**
 * 화면 이동 흐름: the busiest "from → to" moves as a two-column flow diagram (left = where people were, right = where they went).
 * Link thickness is the move count. The same numbers are in the chart's table view and CSV. Pure SVG, no data beyond the counters.
 */
const W = 640, ROW = 30, PAD = 8, NODE_W = 96;
export function FlowDiagram({ flows, limit = 12 }: { flows: Cat[]; limit?: number }) {
  const g = useMemo(() => {
    const links = flows.slice(0, limit).map((f) => { const [a = "", b = ""] = f.label.split(" → "); return { a, b, v: f.value }; });
    const side = (pick: (l: { a: string; b: string }) => string) => {
      const m = new Map<string, number>();
      for (const l of links) m.set(pick(l), (m.get(pick(l)) ?? 0) + l.v);
      return [...m].sort((x, y) => y[1] - x[1]).map(([k]) => k);
    };
    const left = side((l) => l.a), right = side((l) => l.b);
    const rows = Math.max(left.length, right.length, 1);
    const h = rows * ROW + PAD * 2;
    const max = Math.max(1, ...links.map((l) => l.v));
    const y = (list: string[], k: string) => PAD + list.indexOf(k) * ROW + ROW / 2;
    return { links, left, right, h, max, y };
  }, [flows, limit]);
  const items = flows.slice(0, limit);
  return (
    <ChartFrame title="화면 이동 흐름" subtitle="두껍게 이어질수록 자주 옮긴 길이에요" unit="회" state={items.length ? "ok" : "empty"} csvName="이용행동-이동흐름"
      table={{ cols: ["이동", "값"], rows: flows.map((x) => [x.label, x.value]) }}>
      <svg className="adm-flow" viewBox={`0 0 ${W} ${g.h}`} role="img" aria-label={`화면 이동 흐름, 상위 ${items.length}개`}>
        {g.links.map((l, i) => {
          const x1 = NODE_W + 4, x2 = W - NODE_W - 4, y1 = g.y(g.left, l.a), y2 = g.y(g.right, l.b), mx = (x1 + x2) / 2;
          return (
            <path key={i} className="adm-flow-link" d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} strokeWidth={Math.max(1.5, (l.v / g.max) * 14)}>
              <title>{`${route(l.a)} → ${route(l.b)} · ${l.v}회`}</title>
            </path>
          );
        })}
        {g.left.map((k) => <text key={`l${k}`} className="adm-flow-node" x={NODE_W} y={g.y(g.left, k)} textAnchor="end" dominantBaseline="middle">{route(k)}</text>)}
        {g.right.map((k) => <text key={`r${k}`} className="adm-flow-node" x={W - NODE_W} y={g.y(g.right, k)} textAnchor="start" dominantBaseline="middle">{route(k)}</text>)}
      </svg>
    </ChartFrame>
  );
}
