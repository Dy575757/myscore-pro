import type { ReactNode } from "react";
import { BRAND } from "@/lib/brand";
import { isOwner, requireStaff } from "@/server/auth/session";
import { signOut } from "../login/actions";
import { SideNav } from "./nav";

export const dynamic = "force-dynamic";

export default async function AgentLayout({ children }: { children: ReactNode }) {
  const u = await requireStaff();
  const initials = u.displayName.split(" ").slice(0, 2).map((w) => w[0]).join("");
  return (
    <div className="mx-auto max-w-[1440px] p-4 lg:p-6 grid gap-5 lg:grid-cols-[230px_1fr]">
      <aside className="sidebar rounded-2xl p-4 flex flex-col gap-6 lg:sticky lg:top-4 lg:h-[calc(100dvh-5rem)]">
        <div className="flex items-center gap-2 px-1">
          <span className="grid h-9 w-9 place-items-center rounded-full border border-emerald-glow/60 neon font-bold">M</span>
          <div className="leading-tight">
            <div className="font-bold">{BRAND.product}</div>
            <div className="text-[10px] uppercase tracking-[0.12em] whitespace-nowrap text-gold">{BRAND.poweredBy}</div>
          </div>
        </div>
        <SideNav owner={isOwner(u)} />
        <div className="mt-auto space-y-3 border-t border-white/10 pt-4">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-glow/15 text-xs neon">{initials}</span>
            <div className="text-xs leading-tight"><div data-testid="signed-in-as">{u.displayName}</div><div className="text-emerald-glow/80">● two-step verified</div></div>
          </div>
          <form action={signOut}><button className="nav-item w-full">Sign out</button></form>
        </div>
      </aside>
      <div className="min-w-0 space-y-5">{children}</div>
    </div>
  );
}
