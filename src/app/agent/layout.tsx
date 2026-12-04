import Link from "next/link";
import type { ReactNode } from "react";
import { BRAND } from "@/lib/brand";
import { isOwner, requireStaff } from "@/server/auth/session";
import { signOut } from "../login/actions";

export const dynamic = "force-dynamic";

export default async function AgentLayout({ children }: { children: ReactNode }) {
  const u = await requireStaff();
  return (
    <div className="mx-auto max-w-6xl px-6 py-6 space-y-6">
      <nav className="flex flex-wrap items-center gap-4 border-b border-white/10 pb-4">
        <Link href="/agent" className="font-bold text-gold">{BRAND.product}</Link>
        <Link href="/agent" className="text-sm hover:text-gold">Cases</Link>
        {isOwner(u) && <Link href="/agent/audit-log" className="text-sm hover:text-gold">Audit log</Link>}
        <span className="ml-auto text-sm text-[var(--muted)]" data-testid="signed-in-as">{u.displayName} · two-step verified</span>
        <form action={signOut}><button className="text-sm underline hover:text-gold">Sign out</button></form>
      </nav>
      {children}
    </div>
  );
}
