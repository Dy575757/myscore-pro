import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signed session token: base64url(JSON payload) "." base64url(HMAC-SHA256). The payload holds only
 * the user id, assurance level and expiry; roles are looked up on every request, so revoking a
 * membership takes effect immediately. aal1 = first factor only; aal2 = two-step sign-in complete.
 */
export type SessionPayload = { uid: string; aal: 1 | 2; exp: number; iat: number };

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export function signSession(p: SessionPayload, secret: string): string {
  const body = b64(JSON.stringify(p));
  return `${body}.${b64(createHmac("sha256", secret).update(body).digest())}`;
}

export function verifySession(token: string | undefined, secret: string, now = Date.now()): SessionPayload | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as SessionPayload;
    if (typeof p.uid !== "string" || (p.aal !== 1 && p.aal !== 2) || typeof p.exp !== "number") return null;
    if (p.exp * 1000 <= now) return null;
    return p;
  } catch {
    return null;
  }
}
