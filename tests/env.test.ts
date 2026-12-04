import { describe, expect, it } from "vitest";
import { assertLiveAllowed, liveDecision, readEnv, LiveCallForbidden } from "@/lib/env";
import { getProviders } from "@/server/providers/registry";

const allKeys = {
  LIVE_PROVIDERS_APPROVED: "anthropic,stripe,mail,monitoring",
  ANTHROPIC_API_KEY: "x", STRIPE_SECRET_KEY: "x", MAIL_PROVIDER_API_KEY: "x", MONITORING_PROVIDER_API_KEY: "x",
};

describe("IC-6: demo cannot call live endpoints", () => {
  it("refuses every provider in demo mode even when approved and keyed", () => {
    const env = readEnv({ APP_MODE: "demo", ...allKeys });
    for (const p of ["anthropic", "stripe", "mail", "monitoring"] as const) {
      expect(liveDecision(p, env)).toEqual({ live: false, reason: "demo mode uses synthetic data only" });
      expect(() => assertLiveAllowed(p, env)).toThrow(LiveCallForbidden);
    }
  });

  it("defaults to demo when APP_MODE is unset", () => {
    expect(readEnv({}).APP_MODE).toBe("demo");
  });

  it("registry returns mocks in demo mode", () => {
    const p = getProviders(readEnv({ APP_MODE: "demo", ...allKeys }));
    expect([p.mail.id, p.monitoring.id, p.ai.id, p.payments.id]).toEqual(["mock-mail", "mock-monitoring", "mock-ai", "mock-payments"]);
  });

  it("needs owner approval and a credential outside demo", () => {
    expect(liveDecision("mail", readEnv({ APP_MODE: "staging", MAIL_PROVIDER_API_KEY: "x" })))
      .toEqual({ live: false, reason: "provider not approved by owner" });
    expect(liveDecision("mail", readEnv({ APP_MODE: "staging", LIVE_PROVIDERS_APPROVED: "mail" })))
      .toEqual({ live: false, reason: "missing credential" });
    expect(liveDecision("mail", readEnv({ APP_MODE: "staging", LIVE_PROVIDERS_APPROVED: "mail", MAIL_PROVIDER_API_KEY: "x" })))
      .toEqual({ live: true });
  });

  it("errors loudly instead of silently mocking when a live adapter is approved but not built", () => {
    expect(() => getProviders(readEnv({ APP_MODE: "staging", LIVE_PROVIDERS_APPROVED: "mail", MAIL_PROVIDER_API_KEY: "x" })))
      .toThrow(/no live adapter/);
  });
});
