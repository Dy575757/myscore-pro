import { BRAND } from "@/lib/brand";
import { THEMES } from "@/lib/themes";
import { getProviders } from "@/server/providers/registry";
import { ScoreGauge, demoConsumer } from "./score-gauge";

const ROLES = [
  ["Super admin", "MRR/ARR, tenants, AI protocol versions, kill switch"],
  ["Service bureau", "Invitations, pooled capacity, aggregate analytics only"],
  ["Company owner", "Clients, agents, wallet, compensation, branding"],
  ["Credit agent", "Five-stage case workflow with human approvals"],
  ["Consumer", "Enrollment, consent, scores, progress, mail tracking"],
] as const;

export default async function Home() {
  const { monitoring } = getProviders();
  const report = await monitoring.importReport({ consumerRef: "demo", consentEvidenceHash: "demo" });
  return (
    <main className="mx-auto max-w-6xl px-6 py-12 space-y-12">
      <header className="space-y-2">
        <p className="text-gold text-sm tracking-[0.2em] uppercase">{BRAND.poweredBy}</p>
        <h1 className="text-4xl sm:text-5xl font-bold">{BRAND.product}</h1>
        <p className="text-lg text-[var(--muted)]">{BRAND.tagline}</p>
        <a href="/login" className="inline-block mt-4 rounded-lg bg-gold text-evergreen-deep px-4 py-2 text-sm font-semibold">Sign in to the workspace</a>
      </header>

      <section aria-labelledby="scores" className="space-y-4">
        <h2 id="scores" className="text-xl font-semibold">Three-bureau snapshot · {demoConsumer.name} · SSN {demoConsumer.ssn}</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {report.scores.map((s) => <ScoreGauge key={s.bureau} {...s} />)}
        </div>
      </section>

      <section aria-labelledby="roles" className="space-y-4">
        <h2 id="roles" className="text-xl font-semibold">Workspaces (scaffold)</h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ROLES.map(([name, desc]) => (
            <li key={name} className="glass p-5">
              <div className="font-semibold text-gold">{name}</div>
              <p className="text-sm text-[var(--muted)] mt-1">{desc}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="themes" className="space-y-4">
        <h2 id="themes" className="text-xl font-semibold">White-label presets</h2>
        <ul className="grid gap-3 grid-cols-2 sm:grid-cols-4 lg:grid-cols-6">
          {THEMES.map((t) => (
            <li key={t.id} className="rounded-xl p-3 text-xs border border-white/10" style={{ background: t.bg, color: t.text }}>
              <span className="block h-2 rounded mb-2" style={{ background: t.accent }} />
              {t.name}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
