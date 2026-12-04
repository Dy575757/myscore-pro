import { redirect } from "next/navigation";
import { demoCurrentCode } from "@/server/auth/flow";
import { currentUser, homeFor } from "@/server/auth/session";
import { Button, Card, Notice } from "../../ui";
import { verifyCode } from "../actions";

export const dynamic = "force-dynamic";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const u = await currentUser();
  if (!u) redirect("/login");
  if (u.aal === 2) redirect(homeFor(u));
  const demoCode = await demoCurrentCode(u.id);
  return (
    <main className="mx-auto max-w-md px-6 py-16 space-y-6">
      <h1 className="text-3xl font-bold">Two-step sign-in</h1>
      <p className="text-[var(--muted)]">Signed in as {u.displayName}. Enter the 6-digit code from your authenticator app.</p>
      {error && <Notice tone="error">{error}</Notice>}
      <Card>
        <form action={verifyCode} className="space-y-4">
          <label className="block space-y-2">
            <span className="text-sm text-[var(--muted)]">Step 2 of 2 · Authenticator code</span>
            <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required
              className="w-full rounded-lg bg-black/20 border border-white/20 px-3 py-2 text-2xl tracking-[0.4em] text-center" />
          </label>
          <Button type="submit" className="w-full">Verify</Button>
        </form>
      </Card>
      {demoCode && (
        <Notice>
          Demo helper (demo mode only): the current code for this synthetic account is{" "}
          <strong data-testid="demo-code" className="text-gold tracking-widest">{demoCode}</strong>. Codes change every 30 seconds and work once.
        </Notice>
      )}
    </main>
  );
}
