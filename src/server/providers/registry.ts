import { type AppEnv, type ProviderName, liveDecision, readEnv } from "@/lib/env";
import { createMockMail, mockMonitoring, mockPayments } from "./mock";
import { mockDisputeAi } from "./mock-dispute-ai";
import type { AiProvider, MailProvider, MonitoringProvider, PaymentsProvider } from "./types";

/**
 * Single place that chooses real vs mock adapters. No live adapters exist yet: each one is added
 * only after the owner approves the provider's commercial terms (blueprint §04) and supplies
 * credentials. Until then, asking for a live adapter is an error, never a silent fallback.
 */
export type Providers = { mail: MailProvider; monitoring: MonitoringProvider; ai: AiProvider; payments: PaymentsProvider };

const LIVE_ADAPTERS: Partial<Record<ProviderName, () => unknown>> = {};

function pick<T>(name: ProviderName, mock: T, env: AppEnv): T {
  if (!liveDecision(name, env).live) return mock;
  const factory = LIVE_ADAPTERS[name];
  if (!factory) throw new Error(`Provider "${name}" is approved for live use but no live adapter is implemented yet.`);
  return factory() as T;
}

export function getProviders(env: AppEnv = readEnv()): Providers {
  return {
    mail: pick("mail", createMockMail(), env),
    monitoring: pick("monitoring", mockMonitoring, env),
    ai: pick("anthropic", mockDisputeAi, env),
    payments: pick("stripe", mockPayments, env),
  };
}
