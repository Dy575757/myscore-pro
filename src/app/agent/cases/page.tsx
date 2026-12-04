import Link from "next/link";
import { requireStaff } from "@/server/auth/session";
import { listCases } from "@/server/workflow/view";
import { Badge, Card } from "../../ui";

const STAGE_LABEL: Record<string, string> = {
  activation: "Activation", intake: "Audit & intake", strategy: "Strategy", letters: "Letters", tracker: "Tracker", closed: "Closed",
};

export default async function CasesPage() {
  const u = await requireStaff();
  const cases = await listCases(u);
  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-bold">Cases</h1>
      <p className="text-sm text-[var(--muted)]">Agents see the cases assigned to them; owners and managers see every case in their company.</p>
      <Card className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-[var(--muted)]"><tr><th className="p-3">Client</th><th className="p-3">Stage</th><th className="p-3">Round</th><th className="p-3">Agent</th></tr></thead>
          <tbody>
            {cases.map((c) => (
              <tr key={c.id} className="border-t border-white/10">
                <td className="p-3"><Link className="text-gold underline" href={`/agent/cases/${c.id}`}>{c.consumer_name}</Link></td>
                <td className="p-3"><Badge tone="gold">{STAGE_LABEL[c.stage] ?? c.stage}</Badge></td>
                <td className="p-3">{c.round}</td>
                <td className="p-3">{c.agent ?? "Unassigned"}</td>
              </tr>
            ))}
            {cases.length === 0 && <tr><td className="p-3 text-[var(--muted)]" colSpan={4}>No cases assigned to you.</td></tr>}
          </tbody>
        </table>
      </Card>
    </main>
  );
}
