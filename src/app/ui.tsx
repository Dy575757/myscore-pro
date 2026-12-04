import type { ReactNode } from "react";

/** Small shared UI pieces in the V2.3 evergreen/gold palette. */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`glass p-5 ${className}`}>{children}</section>;
}

export function Badge({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "gold" | "ok" | "warn" | "bad" }) {
  const tones = {
    muted: "border-white/20 text-[var(--muted)]",
    gold: "border-gold/60 text-gold",
    ok: "border-emerald-glow/60 text-emerald-glow",
    warn: "border-amber-300/60 text-amber-200",
    bad: "border-red-300/60 text-red-200",
  } as const;
  return <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function Button({ children, variant = "primary", ...rest }:
  { children: ReactNode; variant?: "primary" | "ghost" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const cls = variant === "primary"
    ? "bg-gold text-evergreen-deep hover:brightness-110"
    : "border border-gold/50 text-gold hover:bg-gold/10";
  return <button {...rest} className={`rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50 ${cls} ${rest.className ?? ""}`}>{children}</button>;
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "error" | "ok" }) {
  const t = { info: "border-gold/40", error: "border-red-300/60 text-red-100", ok: "border-emerald-glow/50" }[tone];
  return <div role={tone === "error" ? "alert" : "status"} className={`rounded-lg border ${t} bg-black/10 px-4 py-3 text-sm`}>{children}</div>;
}

export const usd = (cents: number | null | undefined) =>
  cents == null ? "—" : (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
