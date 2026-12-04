import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, hotp, otpauthUri, stepAt, totp, verifyTotp } from "@/server/auth/totp";
import { signSession, verifySession } from "@/server/auth/session-token";

const RFC_KEY = Buffer.from("12345678901234567890");

describe("TOTP / HOTP (RFC 4226, RFC 6238)", () => {
  it("matches the RFC 4226 HOTP test values", () => {
    const expected = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
    expected.forEach((code, counter) => expect(hotp(RFC_KEY, counter)).toBe(code));
  });

  it("matches the RFC 6238 SHA-1 test vectors", () => {
    const vectors: [number, string][] = [[59, "94287082"], [1111111109, "07081804"], [1111111111, "14050471"],
      [1234567890, "89005924"], [2000000000, "69279037"], [20000000000, "65353130"]];
    for (const [t, code] of vectors) expect(hotp(RFC_KEY, Math.floor(t / 30), 8)).toBe(code);
  });

  it("round-trips base32", () => {
    const secret = base32Encode(RFC_KEY);
    expect(secret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode(secret).equals(RFC_KEY)).toBe(true);
  });

  it("accepts the current code once, and refuses replay of the same step", () => {
    const secret = base32Encode(RFC_KEY);
    const now = 1_700_000_000_000;
    const code = totp(secret, now);
    const first = verifyTotp(secret, code, 0, now);
    expect(first.ok).toBe(true);
    const step = first.ok ? first.step : 0;
    expect(verifyTotp(secret, code, step, now).ok).toBe(false);
  });

  it("tolerates one step of clock drift but not two", () => {
    const secret = base32Encode(RFC_KEY);
    const now = 1_700_000_000_000;
    expect(verifyTotp(secret, totp(secret, now - 30_000), 0, now).ok).toBe(true);
    expect(verifyTotp(secret, totp(secret, now - 60_000), 0, now).ok).toBe(false);
  });

  it("rejects malformed codes", () => {
    const secret = base32Encode(RFC_KEY);
    for (const bad of ["", "12345", "1234567", "abcdef", "12 345"]) expect(verifyTotp(secret, bad, 0).ok).toBe(false);
  });

  it("builds an authenticator enrolment URI", () => {
    expect(otpauthUri("ABC", "a@b.invalid")).toMatch(/^otpauth:\/\/totp\/MyScorePro:a%40b\.invalid\?secret=ABC&issuer=MyScorePro/);
    expect(stepAt(59_000)).toBe(1);
  });
});

describe("signed session token", () => {
  const secret = "x".repeat(32);
  const now = 1_700_000_000_000;
  const payload = { uid: "d0000000-0000-4000-8000-0000000000a2", aal: 2 as const, iat: now / 1000, exp: now / 1000 + 60 };

  it("verifies a token it signed", () => {
    expect(verifySession(signSession(payload, secret), secret, now)).toEqual(payload);
  });

  it("rejects a tampered payload (e.g. raising aal1 to aal2)", () => {
    const token = signSession({ ...payload, aal: 1 }, secret);
    const [, sig] = token.split(".");
    const forged = `${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${sig}`;
    expect(verifySession(forged, secret, now)).toBeNull();
  });

  it("rejects a token signed with another secret, expired tokens and garbage", () => {
    expect(verifySession(signSession(payload, "y".repeat(32)), secret, now)).toBeNull();
    expect(verifySession(signSession(payload, secret), secret, now + 61_000)).toBeNull();
    expect(verifySession("not-a-token", secret, now)).toBeNull();
    expect(verifySession(undefined, secret, now)).toBeNull();
  });
});
