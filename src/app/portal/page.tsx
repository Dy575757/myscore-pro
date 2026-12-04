import { BRAND } from "@/lib/brand";
import { requireConsumer } from "@/server/auth/session";
import { loadPortal } from "@/server/workflow/view";
import { Badge, Card } from "../ui";
import { signOut } from "../login/actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = {
  prepared: "Being prepared", pending_client_review: "Waiting for your review", ready: "Ready to send", submitted: "Sent",
  investigation_pending: "Bureau investigating", deleted: "Deleted", corrected: "Corrected", verified_unresolved: "Verified, still disputed",
  partially_resolved: "Partly resolved", no_response: "No response by deadline", reinserted: "Reinserted", escalated: "Escalated", resolved: "Resolved",
};

export default async function Portal() {
  const u = await requireConsumer();
  const p = await loadPortal(u);
  return (
    <main className="mx-auto max-w-4xl px-6 py-8 space-y-6">
      <nav className="flex items-center gap-4 border-b border-white/10 pb-4">
        <span className="font-bold text-gold">{BRAND.product}</span>
        <span className="ml-auto text-sm text-[var(--muted)]">{u.displayName}</span>
        <form action={signOut}><button className="text-sm underline">Sign out</button></form>
      </nav>
      <h1 className="text-2xl font-bold">Your dispute progress</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        {p.scores.map((s) => (
          <Card key={s.bureau}>
            <div className="text-sm text-[var(--muted)] capitalize">{s.bureau === "transunion" ? "TransUnion" : s.bureau}</div>
            <div className="text-3xl font-bold">{s.score}</div>
            <div className="text-xs text-[var(--muted)]">{s.score_model} · {s.source} · as of {s.as_of}</div>
          </Card>
        ))}
      </div>
      <Card>
        <h2 className="font-semibold mb-3">Disputed items</h2>
        {p.items.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Your agent is reviewing your report. Items appear here once letters are prepared.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-[var(--muted)]"><tr><th className="py-2">Bureau</th><th>Account</th><th>Status</th><th>Sent</th><th>Received</th></tr></thead>
            <tbody>
              {p.items.map((i) => (
                <tr key={i.id} className="border-t border-white/10">
                  <td className="py-2">{i.recipient}</td>
                  <td>{i.creditor} {i.item_type === "inquiry" ? "(inquiry)" : i.account_ref_masked}</td>
                  <td><Badge tone={["deleted", "corrected", "resolved"].includes(i.status) ? "ok" : "gold"}>{STATUS[i.status] ?? i.status}</Badge></td>
                  <td>{i.actual_sent_at ?? "—"}</td>
                  <td>{i.actual_received_at ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="text-xs text-[var(--muted)]">Results depend on the bureaus&apos; investigations. No outcome is guaranteed.</p>
    </main>
  );
}
