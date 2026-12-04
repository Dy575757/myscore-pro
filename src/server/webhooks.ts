import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Generic signed-webhook verification: HMAC-SHA256 over `${timestamp}.${rawBody}`, with a
 * replay window. Each vendor adapter maps its own header format onto this (Stripe's
 * `t=…,v1=…` is the same construction). Verification must run on the RAW body bytes.
 */
export function signWebhook(secret: string, timestamp: number, rawBody: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

export type VerifyResult = { ok: true } | { ok: false; reason: "bad_signature" | "stale" | "malformed" };

export function verifyWebhook(opts: {
  secret: string; rawBody: string; timestamp: number; signature: string; nowSec?: number; toleranceSec?: number;
}): VerifyResult {
  const now = opts.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(opts.timestamp) || !/^[0-9a-f]{64}$/.test(opts.signature)) return { ok: false, reason: "malformed" };
  if (Math.abs(now - opts.timestamp) > (opts.toleranceSec ?? 300)) return { ok: false, reason: "stale" };
  const expected = Buffer.from(signWebhook(opts.secret, opts.timestamp, opts.rawBody), "hex");
  const given = Buffer.from(opts.signature, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given) ? { ok: true } : { ok: false, reason: "bad_signature" };
}

/** Storage for processed events; production implementation inserts into public.webhook_events (PK dedupe). */
export interface WebhookStore {
  /** Returns true if this is the first time the event is recorded, false if already seen. */
  recordOnce(provider: string, eventId: string, payloadSha256: string): Promise<boolean>;
}

export function memoryWebhookStore(): WebhookStore {
  const seen = new Set<string>();
  return {
    async recordOnce(provider, eventId) {
      const k = `${provider}:${eventId}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    },
  };
}

export type WebhookOutcome = "processed" | "duplicate" | "rejected";

/**
 * Verify → dedupe → handle. A duplicate delivery returns "duplicate" without invoking the
 * handler, so a retried "payment succeeded" or "mail accepted" event cannot be applied twice
 * (acceptance IC-2). Handlers must themselves be idempotent as defence in depth.
 */
export async function handleWebhook<E extends { id: string }>(opts: {
  provider: string; secret: string; rawBody: string; timestamp: number; signature: string;
  store: WebhookStore; nowSec?: number; handle: (event: E) => Promise<void>;
}): Promise<WebhookOutcome> {
  const v = verifyWebhook(opts);
  if (!v.ok) return "rejected";
  let event: E;
  try { event = JSON.parse(opts.rawBody) as E; } catch { return "rejected"; }
  if (!event?.id) return "rejected";
  const sha = createHash("sha256").update(opts.rawBody).digest("hex");
  if (!(await opts.store.recordOnce(opts.provider, event.id, sha))) return "duplicate";
  await opts.handle(event);
  return "processed";
}
