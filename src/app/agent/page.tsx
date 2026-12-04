import Link from "next/link";
import { requireStaff } from "@/server/auth/session";
import { listCases, loadDashboard } from "@/server/workflow/view";
import { Badge } from "../ui";
import { AreaChart, BarList, ScoreRing } from "./charts";

const STAGES = [["intake", "Audit & intake"], ["strategy", "Strategy"], ["letters", "Letters"], ["tracker", "Tracker"], ["closed", "Closed"]] as const;
const STATUSES = [["prepared", "Prepared"], ["ready", "Ready to send"], ["submitted", "Sent"], ["investigation_pending", "Investigating"],
  ["deleted", "Deleted"], ["corrected", "Corrected"], ["verified_unresolved", "Verified"]] as const;
const BUREAU: Record<string, string> = { equifax: "Equifax", experian: "Experian", transunion: "TransUnion" };

export default async function Dashboard() {
  const u = await requireStaff();
  const [d, cases] = await Promise.all([loadDashboard(u), listCases(u)]);
  const sum = (m: Map<string, number>, keys: string[]) => keys.reduce((a, k) => a + (m.get(k) ?? 0), 0);
  const active = cases.filter((c) => c.stage !== "closed").length;
  const inDispute = sum(d.items, ["submitted", "investigation_pending"]);
  const awaiting = sum(d.letters, ["qc_passed", "draft", "qc_failed"]);
  const resolved = sum(d.items, ["deleted", "corrected"]);
  const sent30 = d.sent.reduce((a, p) => a + p.n, 0);
  const kpis = [
    ["Active cases", active, "assigned to you or your company"],
    ["Items in dispute", inDispute, "sent and awaiting results"],
    ["Letters awaiting approval", awaiting, "need your review"],
    ["Deleted or corrected", resolved, "from bureau responses"],
  ] as const;

  return (
    <main className="space-y-5">
      <header className="topbar flex flex-wrap items-center gap-3 px-5 py-3">
        <span className="grid h-9 w-9 place-items-center rounded-full border border-emerald-glow/60 neon">◎</span>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <Badge tone="warn">Demo data · mock AI</Badge>
        <Link href="/agent/cases" className="ml-auto text-sm text-gold underline">All cases →</Link>
      </header>

      <section aria-label="Key figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(([label, n, sub], i) => (
          <div key={label} className={`${i === 0 ? "glass-hero" : "glass"} p-5`}>
            <div className="text-xs uppercase tracking-[0.15em] text-[var(--muted)]">{label}</div>
            <div className="mt-1 text-4xl font-bold tabular-nums neon">{n}</div>
            <div className="text-xs text-[var(--muted)]">{sub}</div>
          </div>
        ))}
      </section>

      <section className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <div className="glass-hero p-5">
          <div className="flex items-baseline gap-3">
            <h2 className="font-semibold">Dispute items sent per day</h2>
            <span className="text-xs text-[var(--muted)]">last 30 days · actual sent dates confirmed by agents</span>
            <span className="ml-auto text-2xl font-bold neon tabular-nums">{sent30}</span>
          </div>
          <AreaChart points={d.sent} label="Dispute items sent per day, last 30 days" />
        </div>
        <div className="glass p-5 space-y-4">
          <h2 className="font-semibold">Average score by bureau</h2>
          {d.scores.length === 0 ? <p className="text-sm text-[var(--muted)]">No scores on file.</p> : d.scores.map((s) => (
            <ScoreRing key={s.bureau} score={s.avg} label={BUREAU[s.bureau] ?? s.bureau} sub={`${s.n} client${s.n === 1 ? "" : "s"} · as of ${s.latest}`} />
          ))}
          <p className="text-[11px] text-[var(--muted)]">Synthetic scores (MOCK-MODEL). Real scores show their model, source and date.</p>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="glass p-5 space-y-4">
          <h2 className="font-semibold">Dispute items by status</h2>
          <BarList unit="items" rows={STATUSES.map(([k, label]) => ({ label, n: d.items.get(k) ?? 0 }))} />
        </div>
        <div className="glass p-5 space-y-4">
          <h2 className="font-semibold">Case pipeline</h2>
          <BarList unit="cases" rows={STAGES.map(([k, label]) => ({ label, n: d.cases.get(k) ?? 0 }))} />
          <ul className="divide-y divide-white/10 text-sm">
            {cases.slice(0, 5).map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2">
                <Link href={`/agent/cases/${c.id}`} className="text-gold underline">{c.consumer_name}</Link>
                <Badge tone="gold">{c.stage}</Badge>
                <span className="ml-auto text-xs text-[var(--muted)]">{c.agent ?? "Unassigned"}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
