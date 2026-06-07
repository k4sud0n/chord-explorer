import { useEffect, useRef, useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { GraphData, GraphNode } from "../types";

const PALETTE = [
  "#3b82f6", "#8b5cf6", "#10b981", "#f59e0b",
  "#ef4444", "#06b6d4", "#ec4899", "#84cc16",
];

interface Props {
  data: GraphData;
  highlightId?: string;
}

export default function GraphView({ data, highlightId }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const navigate = useNavigate();
  const [tooltip, setTooltip] = useState<{ x: number; y: number; node: GraphNode } | null>(null);
  const nodesRef = useRef<(GraphNode & { vx: number; vy: number; px: number; py: number })[]>([]);
  const animRef = useRef<number>();
  const dragId = useRef<string | null>(null);
  const dragOff = useRef({ x: 0, y: 0 });
  const tickRef = useRef(0);
  const loopRef = useRef<(() => void) | null>(null);

  const radius = (n: GraphNode) => Math.max(4, Math.min(14, 4 + n.centrality * 100));
  const color = (n: GraphNode) => PALETTE[n.community % PALETTE.length] ?? "#888";

  useEffect(() => {
    if (!data?.nodes?.length || !canvasRef.current || !containerRef.current) return;
    const W = containerRef.current.clientWidth || 680;
    const H = Math.min(440, Math.round(W * 0.6));
    const canvas = canvasRef.current;
    canvas.width = W * window.devicePixelRatio;
    canvas.height = H * window.devicePixelRatio;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);

    nodesRef.current = data.nodes.map((n, i) => {
      const a = (i / data.nodes.length) * Math.PI * 2;
      const r = Math.min(W, H) * 0.3;
      return { ...n, px: W / 2 + r * Math.cos(a), py: H / 2 + r * Math.sin(a), vx: 0, vy: 0 };
    });
    tickRef.current = 0;

    // O(1) 노드 룩업 맵 — 시뮬레이션 내 findIndex() 제거
    const nodeIndex = new Map<string, number>(nodesRef.current.map((n, i) => [n.id, i]));

    const simulate = () => {
      const ns = nodesRef.current;
      for (let i = 0; i < ns.length; i++) {
        let fx = 0, fy = 0;
        for (let j = 0; j < ns.length; j++) {
          if (i === j) continue;
          const dx = ns[i].px - ns[j].px, dy = ns[i].py - ns[j].py;
          const d = Math.hypot(dx, dy) || 1;
          const f = 1000 / (d * d);
          fx += (dx / d) * f;
          fy += (dy / d) * f;
        }
        for (const e of data.edges) {
          let oi = -1;
          if (e.source === ns[i].id) oi = nodeIndex.get(e.target) ?? -1;
          else if (e.target === ns[i].id) oi = nodeIndex.get(e.source) ?? -1;
          if (oi < 0) continue;
          const dx = ns[oi].px - ns[i].px, dy = ns[oi].py - ns[i].py;
          const d = Math.hypot(dx, dy) || 1;
          const f = (d - 40) * e.weight * 0.04;
          fx += (dx / d) * f;
          fy += (dy / d) * f;
        }
        fx += (W / 2 - ns[i].px) * 0.004;
        fy += (H / 2 - ns[i].py) * 0.004;
        if (dragId.current !== ns[i].id) {
          ns[i].vx = (ns[i].vx + fx) * 0.75;
          ns[i].vy = (ns[i].vy + fy) * 0.75;
          ns[i].px = Math.max(18, Math.min(W - 18, ns[i].px + ns[i].vx * 0.12));
          ns[i].py = Math.max(18, Math.min(H - 18, ns[i].py + ns[i].vy * 0.12));
        }
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      // edges
      for (const e of data.edges) {
        const s = nodesRef.current.find(n => n.id === e.source);
        const t = nodesRef.current.find(n => n.id === e.target);
        if (!s || !t) continue;
        ctx.beginPath();
        ctx.moveTo(s.px, s.py);
        ctx.lineTo(t.px, t.py);
        ctx.strokeStyle = `rgba(0,0,0,${Math.min(0.1, e.weight * 0.3)})`;
        ctx.lineWidth = e.weight * 1.5;
        ctx.stroke();
      }
      // nodes
      for (const n of nodesRef.current) {
        const r = radius(n);
        const c = color(n);
        const hi = n.id === highlightId;
        // shadow ring
        if (hi) {
          ctx.beginPath();
          ctx.arc(n.px, n.py, r + 4, 0, Math.PI * 2);
          ctx.strokeStyle = c;
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.4;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        // fill
        ctx.beginPath();
        ctx.arc(n.px, n.py, r, 0, Math.PI * 2);
        ctx.fillStyle = hi ? c : c + "cc";
        ctx.fill();
        // white border
        ctx.beginPath();
        ctx.arc(n.px, n.py, r, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    };

    const loop = () => {
      const stabilized = tickRef.current >= 220 && !dragId.current;
      if (!stabilized) {
        simulate();
        tickRef.current++;
      }
      draw();
      if (!stabilized || dragId.current) {
        animRef.current = requestAnimationFrame(loop);
      } else {
        animRef.current = undefined;
      }
    };
    loopRef.current = loop;
    animRef.current = requestAnimationFrame(loop);
    return () => { if (animRef.current) cancelAnimationFrame(animRef.current); };
  }, [data, highlightId]);

  const nodeAt = useCallback((cx: number, cy: number) => {
    const c = canvasRef.current;
    if (!c) return null;
    const rect = c.getBoundingClientRect();
    const mx = cx - rect.left, my = cy - rect.top;
    for (const n of nodesRef.current) {
      const r = radius(n);
      if ((mx - n.px) ** 2 + (my - n.py) ** 2 <= (r + 5) ** 2) return n;
    }
    return null;
  }, []);

  return (
    <div ref={containerRef} className="relative graph-container w-full">
      <canvas
        ref={canvasRef}
        className="w-full rounded-2xl bg-white border border-line-light"
        style={{ height: "min(440px, 60vw)" }}
        onMouseMove={(e) => {
          if (dragId.current) {
            const rect = canvasRef.current!.getBoundingClientRect();
            const n = nodesRef.current.find(x => x.id === dragId.current);
            if (n) { n.px = e.clientX - rect.left - dragOff.current.x; n.py = e.clientY - rect.top - dragOff.current.y; }
            return;
          }
          const n = nodeAt(e.clientX, e.clientY);
          setTooltip(n ? { x: e.clientX, y: e.clientY, node: n } : null);
          if (canvasRef.current) canvasRef.current.style.cursor = n ? "pointer" : "default";
        }}
        onMouseDown={(e) => {
          if (!canvasRef.current) return;
          const n = nodeAt(e.clientX, e.clientY);
          if (n) {
            const rect = canvasRef.current.getBoundingClientRect();
            dragOff.current = { x: e.clientX - rect.left - n.px, y: e.clientY - rect.top - n.py };
            dragId.current = n.id;
          }
        }}
        onMouseUp={(e) => {
          if (dragId.current) {
            dragId.current = null;
            // 드래그 종료 후 루프 재시작 (안정화 후 멈춰있을 수 있음)
            if (!animRef.current && loopRef.current) {
              animRef.current = requestAnimationFrame(loopRef.current);
            }
            return;
          }
          const n = nodeAt(e.clientX, e.clientY);
          if (n) navigate(`/song/${n.id}`);
        }}
        onMouseLeave={() => { setTooltip(null); dragId.current = null; }}
      />
      {tooltip && (
        <div className="fixed z-50 pointer-events-none" style={{ left: tooltip.x + 14, top: tooltip.y - 8 }}>
          <div className="bg-white border border-line rounded-xl px-3 py-2 shadow-lg text-xs">
            <p className="font-semibold text-[#1d1d1f]">{tooltip.node.title}</p>
            <p className="text-muted">{tooltip.node.artist}</p>
            <p className="text-subtle mt-0.5 font-mono">
              centrality {(tooltip.node.centrality * 100).toFixed(1)}% · C{tooltip.node.community}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
