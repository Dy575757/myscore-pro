"use server";

import { redirect } from "next/navigation";
import { demoFirstFactor, secondFactor } from "@/server/auth/flow";
import { clearSession, homeFor, loadUser, readSession, setSession } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { withUser } from "@/server/db";

export async function startDemoSignIn(formData: FormData): Promise<void> {
  const uid = String(formData.get("userId") ?? "");
  const r = await demoFirstFactor(uid);
  if (!r.ok) redirect(`/login?error=${encodeURIComponent(r.reason)}`);
  await setSession(uid, 1);
  redirect("/login/verify");
}

export async function verifyCode(formData: FormData): Promise<void> {
  const s = await readSession();
  if (!s) redirect("/login?error=" + encodeURIComponent("Your sign-in expired. Start again."));
  const r = await secondFactor(s.uid, String(formData.get("code") ?? ""));
  if (!r.ok) redirect(`/login/verify?error=${encodeURIComponent(r.reason)}`);
  await setSession(s.uid, 2);
  const u = await loadUser(s.uid, 2);
  redirect(u ? homeFor(u) : "/login");
}

export async function signOut(): Promise<void> {
  const s = await readSession();
  if (s) await withUser(s.uid, (c) => audit(c, { tenantId: null, action: "auth.sign_out" })).catch(() => {});
  await clearSession();
  redirect("/login");
}
