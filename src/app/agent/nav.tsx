"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ICONS: Record<string, string> = {
  dashboard: "M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z",
  cases: "M4 4h16v4H4zM4 10h16v10H4z",
  audit: "M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z",
};

export function SideNav({ owner }: { owner: boolean }) {
  const path = usePathname();
  const items = [
    { href: "/agent", label: "Dashboard", icon: "dashboard", active: path === "/agent" },
    { href: "/agent/cases", label: "Cases", icon: "cases", active: path.startsWith("/agent/cases") },
    ...(owner ? [{ href: "/agent/audit-log", label: "Audit log", icon: "audit", active: path.startsWith("/agent/audit-log") }] : []),
  ];
  return (
    <nav aria-label="Workspace" className="space-y-1">
      {items.map((i) => (
        <Link key={i.href} href={i.href} className="nav-item" aria-current={i.active ? "page" : undefined}>
          <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4 fill-current"><path d={ICONS[i.icon]} /></svg>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
