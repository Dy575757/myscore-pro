import { redirect } from "next/navigation";
import { readEnv } from "@/lib/env";
import { withService } from "@/server/db";
import { currentUser, homeFor } from "@/server/auth/session";
import { Button, Card, Notice } from "../ui";
import { startDemoSignIn } from "./actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const u = await currentUser();
  if (u?.aal === 2) redirect(homeFor(u));
  const demo = readEnv().APP_MODE === "demo";
  const accounts = demo
    ? await withService(async (c) => (await c.query<{ user_id: string; display_name: string }>(
        `select u.user_id, u.display_name from user_profiles u join auth_factors f using (user_id)
          join (select user_id from memberships m join tenants t on t.id = m.tenant_id where t.is_demo
                union select user_id from consumers k join tenants t on t.id = k.tenant_id where t.is_demo) d using (user_id)
          order by u.display_name`)).rows)
    : [];

  return (
    <main className="mx-auto max-w-md px-6 py-16 space-y-6">
      <h1 className="text-3xl font-bold">Sign in</h1>
      {error && <Notice tone="error">{error}</Notice>}
      {demo ? (
        <Card>
          <form action={startDemoSignIn} className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm text-[var(--muted)] mb-2">Step 1 of 2 · Choose a demo account (synthetic people only)</legend>
              {accounts.map((a, i) => (
                <label key={a.user_id} className="flex items-center gap-3 rounded-lg border border-white/10 px-3 py-2 hover:border-gold/50 cursor-pointer">
                  <input type="radio" name="userId" value={a.user_id} defaultChecked={i === 0} required />
                  <span>{a.display_name}</span>
                </label>
              ))}
            </fieldset>
            <Button type="submit" className="w-full">Continue</Button>
          </form>
        </Card>
      ) : (
        <Notice>Sign-in uses Supabase Auth with two-step verification in this environment. It is not connected yet; see docs/adr/0011.</Notice>
      )}
      <p className="text-xs text-[var(--muted)]">Every account uses two-step sign-in. Staff cannot reach client data without it.</p>
    </main>
  );
}
