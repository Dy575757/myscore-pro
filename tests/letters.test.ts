import { describe, expect, it } from "vitest";
import { insertIdentifiers, placeholdersIn } from "@/server/letters/identifiers";
import { maskAccount, maskSsn, redactPii } from "@/lib/mask";
import { canTransition } from "@/server/cases/stages";
import { loadProtocol, ProtocolUnavailable, type ProtocolSource } from "@/server/ai/protocol";
import { createHash } from "node:crypto";

describe("masking (AG-4)", () => {
  it("masks SSNs and accounts", () => {
    expect(maskSsn("123-45-6789")).toBe("•••-••-6789");
    expect(maskSsn("")).toBe("•••-••-••••");
    expect(maskAccount("4111111111111111")).toBe("••••1111");
  });
  it("redacts SSN/DOB shapes from free text before logging or AI", () => {
    expect(redactPii("SSN 123-45-6789 born 04/12/1985")).toBe("SSN [REDACTED-SSN] born [REDACTED-DOB]");
  });
});

describe("identifier insertion after AI (AI-5)", () => {
  it("fills placeholders server-side", () => {
    const body = "Name: {{FULL_NAME}}\nSSN ending {{SSN_LAST4}}";
    expect(placeholdersIn(body)).toEqual(["FULL_NAME", "SSN_LAST4"]);
    expect(insertIdentifiers(body, { FULL_NAME: "Test Alpha", SSN_LAST4: "1234" })).toBe("Name: Test Alpha\nSSN ending 1234");
  });
  it("refuses unknown or missing placeholders rather than mailing a broken letter", () => {
    expect(() => insertIdentifiers("{{PASSWORD}}", {})).toThrow(/Unknown placeholder/);
    expect(() => insertIdentifiers("{{SSN}}", {}, "secure_insert")).toThrow(/Missing value/);
    expect(() => insertIdentifiers("{{DOB}}", {})).toThrow(/Missing value/);
  });
});

describe("agent workflow gates (AG-1)", () => {
  const facts = { hasReportImportConsent: true, hasReport: true, strategyApprovedByHuman: false, allLettersFinalApproved: false };
  it("blocks letters until strategy is human-approved", () => {
    expect(canTransition("strategy", "letters", facts)).toMatchObject({ ok: false });
    expect(canTransition("strategy", "letters", { ...facts, strategyApprovedByHuman: true })).toEqual({ ok: true });
  });
  it("blocks strategy without consented report", () => {
    expect(canTransition("intake", "strategy", { ...facts, hasReportImportConsent: false })).toMatchObject({ ok: false });
  });
  it("does not allow skipping stages or auto-repeating letters from the tracker", () => {
    expect(canTransition("activation", "letters", facts)).toMatchObject({ ok: false });
    expect(canTransition("tracker", "letters", facts)).toMatchObject({ ok: false });
  });
});

describe("AI protocol loader (AI-1, SA-4)", () => {
  const text = "PROTOCOL FIXTURE — not the real V2.3";
  const sha = createHash("sha256").update(text).digest("hex");
  const src = (o: Partial<ProtocolSource> = {}): ProtocolSource => ({
    active: async () => ({ name: "ai_disputer", version: "2.3.0", contentSha256: sha }),
    fetchContent: async () => text,
    killSwitchOn: async () => false,
    ...o,
  });
  it("loads a hash-verified active protocol", async () => {
    await expect(loadProtocol(src())).resolves.toEqual({ version: "2.3.0", text });
  });
  it("refuses when none is configured (current state: V2.3 not yet supplied)", async () => {
    await expect(loadProtocol(src({ active: async () => null }))).rejects.toThrow(ProtocolUnavailable);
  });
  it("refuses tampered content", async () => {
    await expect(loadProtocol(src({ fetchContent: async () => text + " " }))).rejects.toThrow(/integrity/);
  });
  it("honours the emergency kill switch", async () => {
    await expect(loadProtocol(src({ killSwitchOn: async () => true }))).rejects.toThrow(/kill switch/);
  });
});
