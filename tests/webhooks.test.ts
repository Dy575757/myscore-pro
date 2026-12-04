import { describe, expect, it, vi } from "vitest";
import { handleWebhook, memoryWebhookStore, signWebhook, verifyWebhook } from "@/server/webhooks";

const secret = "whsec_test";
const now = 1_800_000_000;
const body = JSON.stringify({ id: "evt_1", type: "payment.succeeded", amount: 5000 });
const sig = signWebhook(secret, now, body);

describe("signed webhooks", () => {
  it("accepts a valid signature", () => {
    expect(verifyWebhook({ secret, rawBody: body, timestamp: now, signature: sig, nowSec: now })).toEqual({ ok: true });
  });
  it("rejects a tampered body", () => {
    expect(verifyWebhook({ secret, rawBody: body.replace("5000", "500000"), timestamp: now, signature: sig, nowSec: now }).ok).toBe(false);
  });
  it("rejects a stale timestamp (replay window)", () => {
    expect(verifyWebhook({ secret, rawBody: body, timestamp: now, signature: sig, nowSec: now + 301 })).toEqual({ ok: false, reason: "stale" });
  });
  it("rejects a wrong secret", () => {
    const bad = signWebhook("other", now, body);
    expect(verifyWebhook({ secret, rawBody: body, timestamp: now, signature: bad, nowSec: now })).toEqual({ ok: false, reason: "bad_signature" });
  });
});

describe("IC-2: duplicate webhook cannot double charge", () => {
  it("runs the handler once for two deliveries of the same event", async () => {
    const store = memoryWebhookStore();
    let credited = 0;
    const handle = vi.fn(async (e: { id: string; amount: number }) => { credited += e.amount; });
    const args = { provider: "stripe", secret, rawBody: body, timestamp: now, signature: sig, store, nowSec: now, handle };
    expect(await handleWebhook(args)).toBe("processed");
    expect(await handleWebhook(args)).toBe("duplicate");
    expect(handle).toHaveBeenCalledTimes(1);
    expect(credited).toBe(5000);
  });
  it("never records an event whose signature fails", async () => {
    const store = memoryWebhookStore();
    const handle = vi.fn(async () => {});
    expect(await handleWebhook({ provider: "stripe", secret, rawBody: body, timestamp: now, signature: "0".repeat(64), store, nowSec: now, handle })).toBe("rejected");
    expect(handle).not.toHaveBeenCalled();
  });
});
