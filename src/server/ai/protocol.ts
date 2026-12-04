import { createHash } from "node:crypto";

/**
 * Server-only loader for the AI Disputer protocol (blueprint §11, SA-4).
 *
 * The approved V2.3 protocol text has NOT been supplied yet. This module therefore refuses to
 * run generation rather than improvising a protocol. When the owner provides it, the text is
 * stored in the server secret store, its SHA-256 recorded in protocol_versions, and this loader
 * verifies the hash before every use so a tampered or swapped prompt cannot run.
 */
export class ProtocolUnavailable extends Error {
  constructor(msg: string) { super(msg); this.name = "ProtocolUnavailable"; }
}

export type ActiveProtocol = { name: string; version: string; contentSha256: string };

export interface ProtocolSource {
  active(name: string): Promise<ActiveProtocol | null>;
  fetchContent(name: string, version: string): Promise<string | null>;
  killSwitchOn(): Promise<boolean>;
}

export async function loadProtocol(src: ProtocolSource, name = "ai_disputer"): Promise<{ version: string; text: string }> {
  if (await src.killSwitchOn()) throw new ProtocolUnavailable("AI generation is disabled by the platform kill switch.");
  const meta = await src.active(name);
  if (!meta) throw new ProtocolUnavailable(`No approved, active "${name}" protocol is configured.`);
  const text = await src.fetchContent(name, meta.version);
  if (!text) throw new ProtocolUnavailable(`Protocol ${name}@${meta.version} content is missing from the secret store.`);
  const sha = createHash("sha256").update(text).digest("hex");
  if (sha !== meta.contentSha256) throw new ProtocolUnavailable(`Protocol ${name}@${meta.version} failed integrity check.`);
  return { version: meta.version, text };
}
