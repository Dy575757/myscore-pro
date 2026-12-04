import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { readEnv } from "@/lib/env";
import { withService } from "@/server/db";
import { signSession, verifySession, type SessionPayload } from "./session-token";

export const SESSION_COOKIE = "msp_session";
const FIRST_FACTOR_TTL = 10 * 60;        // seconds to finish two-step sign-in
const SESSION_TTL = 8 * 60 * 60;         // a working day

let ephemeralSecret: string | undefined;

/** SESSION_SECRET is required outside demo mode. Demo falls back to a per-process random secret. */
function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (readEnv().APP_MODE !== "demo") throw new Error("SESSION_SECRET (32+ characters) is required outside demo mode.");
  ephemeralSecret ??= randomBytes(32).toString("hex");
  return ephemeralSecret;
}

export async function setSession(uid: string, aal: 1 | 2): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const token = signSession({ uid, aal, iat: now, exp: now + (aal === 2 ? SESSION_TTL : FIRST_FACTOR_TTL) }, secret());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", path: "/", secure: readEnv().APP_MODE !== "demo" && process.env.NODE_ENV === "production",
    maxAge: aal === 2 ? SESSION_TTL : FIRST_FACTOR_TTL,
  });
}

export async function clearSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function readSession(): Promise<SessionPayload | null> {
  return verifySession((await cookies()).get(SESSION_COOKIE)?.value, secret());
}

export type StaffRole = "company_owner" | "office_manager" | "credit_manager" | "credit_agent";
const STAFF_ROLES: readonly string[] = ["company_owner", "office_manager", "credit_manager", "credit_agent"];

export type CurrentUser = {
  id: string;
  displayName: string;
  aal: 1 | 2;
  staff: { tenantId: string; role: StaffRole }[];
  consumer: { id: string; tenantId: string } | null;
  hasTotp: boolean;
};

/** Roles are read fresh on every request: a revoked membership stops working at once. */
export async function loadUser(uid: string, aal: 1 | 2): Promise<CurrentUser | null> {
  return withService(async (c) => {
    const p = await c.query<{ display_name: string; has_totp: boolean }>(
      `select display_name, exists (select 1 from auth_factors f where f.user_id = u.user_id) as has_totp
         from user_profiles u where user_id = $1`, [uid]);
    if (!p.rows[0]) return null;
    const m = await c.query<{ tenant_id: string; role: string }>(
      `select tenant_id, role::text from memberships where user_id = $1 and revoked_at is null`, [uid]);
    const k = await c.query<{ id: string; tenant_id: string }>(
      `select id, tenant_id from consumers where user_id = $1 and archived_at is null limit 1`, [uid]);
    return {
      id: uid,
      displayName: p.rows[0].display_name,
      aal,
      hasTotp: p.rows[0].has_totp,
      staff: m.rows.filter((r) => STAFF_ROLES.includes(r.role)).map((r) => ({ tenantId: r.tenant_id, role: r.role as StaffRole })),
      consumer: k.rows[0] ? { id: k.rows[0].id, tenantId: k.rows[0].tenant_id } : null,
    };
  });
}

export async function currentUser(): Promise<CurrentUser | null> {
  const s = await readSession();
  return s ? loadUser(s.uid, s.aal) : null;
}

/** Staff pages and actions: signed in, staff membership, and two-step sign-in completed. */
export async function requireStaff(): Promise<CurrentUser> {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (u.aal < 2) redirect("/login/verify");
  if (u.staff.length === 0) redirect(u.consumer ? "/portal" : "/login");
  return u;
}

/** Consumer portal: signed in with two-step sign-in, and linked to a consumer record. */
export async function requireConsumer(): Promise<CurrentUser> {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (u.aal < 2) redirect("/login/verify");
  if (!u.consumer) redirect(u.staff.length ? "/agent" : "/login");
  return u;
}

export function homeFor(u: CurrentUser): string {
  return u.staff.length ? "/agent" : u.consumer ? "/portal" : "/login";
}

export function isOwner(u: CurrentUser): boolean {
  return u.staff.some((s) => s.role === "company_owner");
}
