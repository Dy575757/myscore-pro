import { z } from "zod";

export const PROVIDERS = ["anthropic", "stripe", "mail", "monitoring"] as const;
export type ProviderName = (typeof PROVIDERS)[number];

const schema = z.object({
  APP_MODE: z.enum(["demo", "development", "staging", "production"]).default("demo"),
  LIVE_PROVIDERS_APPROVED: z.string().default(""),
  ANTHROPIC_API_KEY: z.string().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  MAIL_PROVIDER_API_KEY: z.string().optional(),
  MONITORING_PROVIDER_API_KEY: z.string().optional(),
});

export type AppEnv = z.infer<typeof schema>;

export function readEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  return schema.parse(source);
}

const credentialKey: Record<ProviderName, keyof AppEnv> = {
  anthropic: "ANTHROPIC_API_KEY",
  stripe: "STRIPE_SECRET_KEY",
  mail: "MAIL_PROVIDER_API_KEY",
  monitoring: "MONITORING_PROVIDER_API_KEY",
};

export class LiveCallForbidden extends Error {
  constructor(provider: ProviderName, reason: string) {
    super(`Live call to ${provider} refused: ${reason}`);
    this.name = "LiveCallForbidden";
  }
}

/**
 * Decides whether a provider may be called for real. Live use requires ALL of:
 * not demo mode, owner approval listed in LIVE_PROVIDERS_APPROVED, and a credential.
 * Acceptance IC-6: demo mode can never reach a live endpoint, whatever else is set.
 */
export function liveDecision(provider: ProviderName, env: AppEnv = readEnv()):
  { live: true } | { live: false; reason: string } {
  if (env.APP_MODE === "demo") return { live: false, reason: "demo mode uses synthetic data only" };
  const approved = env.LIVE_PROVIDERS_APPROVED.split(",").map((s) => s.trim()).filter(Boolean);
  if (!approved.includes(provider)) return { live: false, reason: "provider not approved by owner" };
  if (!env[credentialKey[provider]]) return { live: false, reason: "missing credential" };
  return { live: true };
}

/** Call immediately before any outbound request in a live adapter. */
export function assertLiveAllowed(provider: ProviderName, env: AppEnv = readEnv()): void {
  const d = liveDecision(provider, env);
  if (!d.live) throw new LiveCallForbidden(provider, d.reason);
}
