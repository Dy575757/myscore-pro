"use client";
import { useState } from "react";

/**
 * Single-series charts in the brand's neon emerald. Hairline recessive grid, 2px line, ~10-20% area wash,
 * crosshair + tooltip on hover, and a table view for every chart (screen readers and exact values).
 */
const GREEN = "#3DDC97";

export function AreaChart({ points, label }: { points: { day: string; n: number }[]; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 330, P = { l: 32, r: 12, t: 12, b: 26 };
  const max = Math.max(1, ...points.map((p) => p.n));
  const yMax = max <= 4 ? 4 : Math.ceil(max / 5) * 5;
  const x = (i: number) => P.l + (i * (W - P.l - P.r)) / Math.max(1, points.length - 1);
  const y = (v: number) => H - P.b - (v / yMax) * (H - P.t - P.b);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.n)}`).join("");
  const area = `${line}L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const ticks = [0, yMax / 2, yMax];
  const h = hover == null ? null : points[hover];
  return (
    <figure className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={label}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          const i = Math.round(((px - P.l) / (W - P.l - P.r)) * (points.length - 1));
          setHover(Math.min(points.length - 1, Math.max(0, i)));
        }}>
        <defs>
          <linearGradient id="area-wash" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={GREEN} stopOpacity="0.35" /><stop offset="100%" stopColor={GREEN} stopOpacity="0.02" />
          </linearGradient>
          <filter id="glow"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
            <text x={P.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#B9C4BE">{t}</text>
          </g>
        ))}
        {[0, Math.floor((points.length - 1) / 2), points.length - 1].map((i) => (
          <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} fontSize="10" fill="#B9C4BE">{points[i]?.day.slice(5)}</text>
        ))}
        <path d={area} fill="url(#area-wash)" />
        <path d={line} fill="none" stroke={GREEN} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" filter="url(#glow)" />
        {h && hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={y(0)} stroke="rgba(255,255,255,0.25)" strokeWidth="1" />
            <circle cx={x(hover)} cy={y(h.n)} r="5" fill={GREEN} stroke="#0B2A22" strokeWidth="2" />
          </g>
        )}
      </svg>
      {h && hover != null && (
        <div className="pointer-events-none absolute top-0 rounded-md border border-emerald-glow/40 bg-black/70 px-2 py-1 text-xs"
          style={{ left: `calc(${(x(hover) / W) * 100}% - 40px)` }}>
          <div className="text-[var(--muted)]">{h.day}</div><div className="font-semibold">{h.n} sent</div>
        </div>
      )}
      <details className="mt-1 text-xs text-[var(--muted)]"><summary className="cursor-pointer">Table view</summary>
        <table className="mt-1"><tbody>{points.filter((p) => p.n).map((p) => <tr key={p.day}><td className="pr-4">{p.day}</td><td>{p.n}</td></tr>)}</tbody></table>
        {points.every((p) => !p.n) && <p>No items sent in this period.</p>}
      </details>
    </figure>
  );
}

export function BarList({ rows, unit }: { rows: { label: string; n: number }[]; unit: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="space-y-2.5" role="list">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[130px_1fr_32px] items-center gap-3 text-sm"
          onMouseEnter={() => setHover(r.label)} onMouseLeave={() => setHover(null)} title={`${r.label}: ${r.n} ${unit}`}>
          <span className="text-[var(--muted)] truncate">{r.label}</span>
          <span className="h-3 rounded-r-[4px] bg-white/[0.04]">
            <span className="block h-full rounded-r-[4px] transition-all"
              style={{ width: `${(r.n / max) * 100}%`, background: GREEN, opacity: hover && hover !== r.label ? 0.45 : 1,
                       boxShadow: r.n ? "0 0 12px rgba(61,220,151,0.55)" : undefined }} />
          </span>
          <span className="text-right tabular-nums">{r.n}</span>
        </li>
      ))}
    </ul>
  );
}

export function ScoreRing({ score, label, sub }: { score: number; label: string; sub: string }) {
  const pct = (score - 300) / 550;
  const R = 42, C = 2 * Math.PI * R;
  return (
    <div className="flex items-center gap-4" title={`${label}: ${score} (${sub})`}>
      <svg viewBox="0 0 100 100" className="h-24 w-24 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="7" />
        <circle cx="50" cy="50" r={R} fill="none" stroke={GREEN} strokeWidth="7" strokeLinecap="round"
          strokeDasharray={`${C * pct} ${C}`} style={{ filter: "drop-shadow(0 0 6px rgba(61,220,151,0.7))" }} />
      </svg>
      <div><div className="text-sm text-[var(--muted)]">{label}</div><div className="text-3xl font-bold neon">{score}</div><div className="text-xs text-[var(--muted)]">{sub}</div></div>
    </div>
  );
}
