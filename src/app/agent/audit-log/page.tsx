import { redirect } from "next/navigation";
import { isOwner, requireStaff } from "@/server/auth/session";
import { loadAuditLog } from "@/server/workflow/view";
import { Card } from "../../ui";

export default async function AuditLogPage() {
  const u = await requireStaff();
  if (!isOwner(u)) redirect("/agent");
  const rows = await loadAuditLog(u);
  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-bold">Audit log</h1>
      <p className="text-sm text-[var(--muted)]">Append-only. Each entry is written in the same transaction as the change it records; the actor comes from the signed-in session.</p>
      <Card className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-[var(--muted)]"><tr><th className="p-3">When (UTC)</th><th className="p-3">Who</th><th className="p-3">Action</th><th className="p-3">Subject</th><th className="p-3">Details</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-white/10 align-top">
                <td className="p-3 whitespace-nowrap">{r.at.slice(0, 19)}</td>
                <td className="p-3">{r.actor ?? "system"}</td>
                <td className="p-3 font-mono text-xs">{r.action}</td>
                <td className="p-3 font-mono text-xs">{r.subject ?? ""}</td>
                <td className="p-3 font-mono text-xs">{Object.keys(r.meta).length ? JSON.stringify(r.meta) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </main>
  );
}
