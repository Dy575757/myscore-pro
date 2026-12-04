// End-to-end click-through of the five-stage agent workflow on the demo data.
// Usage: BASE_URL=http://localhost:3100 SHOTS=docs/screens node tests/e2e/agent-flow.mjs
// Needs a freshly seeded demo database (scripts/db-setup.sh --demo) and a running app in demo mode.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // preinstalled globally; not a project dependency
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS;
const CASE = "d0000000-0000-4000-8000-00000000ca51";
const USERS = { owner: "d0000000-0000-4000-8000-0000000000a1", casey: "d0000000-0000-4000-8000-0000000000a2",
                morgan: "d0000000-0000-4000-8000-0000000000a3", jordan: "d0000000-0000-4000-8000-0000000000e1" };
const today = new Date().toISOString().slice(0, 10);
const log = (m) => console.log(`ok: ${m}`);

const browser = await chromium.launch();
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };

async function signIn(uid, { wrongCodeFirst = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.check(`input[value="${uid}"]`);
  await page.click("text=Continue");
  await page.waitForURL(/\/login\/verify/);
  if (wrongCodeFirst) {
    await page.fill("input[name=code]", "000000");
    await page.click("button:has-text('Verify')");
    await page.waitForURL(/error=/);
    assert.match(await page.textContent("main [role=alert]"), /not valid/);
    log("wrong two-step code is refused");
  }
  const code = (await page.textContent("[data-testid=demo-code]")).trim();
  await page.fill("input[name=code]", code);
  await page.click("button:has-text('Verify')");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return { ctx, page };
}

// Server actions post in the background and then soft-navigate; wait for the POST and the re-render.
async function submit(page, locator) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.url().startsWith(BASE)), locator.click()]);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(250);
}

const expectOk = async (page, re) => {
  const err = await page.$("main [role=alert]");
  if (err) throw new Error(`action failed: ${await err.textContent()}`);
  if (re) assert.match(await page.content(), re);
};

// ── Unauthenticated access is redirected to sign-in ──
{
  const ctx = await browser.newContext({ deviceScaleFactor: SHOTS ? 2 : 1 }); const page = await ctx.newPage();
  await page.goto(`${BASE}/agent/cases/${CASE}`);
  assert.match(page.url(), /\/login$/); log("signed-out user is sent to sign-in");
  await shot(page, "01-login");
  await ctx.close();
}

// ── Agent works the case end to end ──
const { ctx, page } = await signIn(USERS.casey, { wrongCodeFirst: true });
assert.match(page.url(), /\/agent$/); log("agent lands on the dashboard after two-step sign-in");
await page.waitForSelector("h1:has-text('Dashboard')");
await shot(page, "00-dashboard-empty");
await page.click("nav[aria-label=Workspace] >> text=Cases");
await page.waitForURL(/\/agent\/cases$/);
assert.equal(await page.locator("tbody tr").count(), 1, "agent sees only the assigned case"); log("agent sees only their assigned case");
await shot(page, "02-cases");
await page.click("text=Jordan Sample");

// 1. audit
await submit(page, page.locator("button:has-text('Run report audit')"));
await expectOk(page, /Reported after the reporting period/);
log("stage 1: mock AI audit stored and shown (obsolete account flagged)");
await shot(page, "03-audit");

// 2. intake
await page.click("a:has-text('2 · Intake')");
await page.waitForSelector("fieldset legend");
const answers = { "Northwind Collections": "not_recognized", "Harbor Bank": "disputes", "Old Mill Recovery": "disputes", "Summit Auto Finance": "agrees", "Brightline Telecom": "unknown" };
for (const fs of await page.locator("fieldset:has(legend)").all()) {
  const legend = await fs.locator("legend").textContent();
  const creditor = Object.keys(answers).find((c) => legend.includes(c));
  await fs.locator(`input[value=${answers[creditor]}]`).check();
}
await page.locator("fieldset:has(legend:has-text('Harbor Bank')) input[name^='explain:']").fill("Paid in full in March 2025; balance should be $0.");
for (const n of ["identity", "authorization", "review"]) await page.check(`input[name=${n}]`);
await submit(page, page.locator("button:has-text('Save and continue to strategy')"));
await expectOk(page, /moved to strategy/);
log("stage 2: intake saved and case advanced (database stage gate passed)");

// 3. strategy
await submit(page, page.locator("button:has-text('Propose strategy')"));
await expectOk(page, /15 U\.S\.C\. § 1681c\(a\)/);
assert.doesNotMatch(await page.textContent("main"), /Summit Auto Finance/, "agreed-accurate item is not in the strategy");
log("stage 3: strategy proposed; accurate item excluded; account-type laws shown");
await shot(page, "04-strategy");
await page.check("form:has(button:has-text('Approve strategy')) input[type=checkbox]");
await submit(page, page.locator("button:has-text('Approve strategy')"));
await expectOk(page, /Strategy approved/);
log("stage 3: human approval recorded");

// 4. letters
await page.click("a:has-text('4 · Letters')");
await page.waitForSelector("button:has-text('Draft letters')");
await submit(page, page.locator("button:has-text('Draft letters')"));
await expectOk(page);
const nLetters = await page.locator("[data-testid=letter-header]").count();
assert.equal(nLetters, 3, "one letter per bureau");
assert.equal(await page.locator("text=QC blocked approval").count(), 0, "all letters pass QC");
log(`stage 4: ${nLetters} letters drafted and QC-passed`);
await shot(page, "05-letters");

// an edit that breaks QC blocks approval, then fixing it restores it
const first = page.locator("form:has(textarea)").first();
const body = await first.locator("textarea").inputValue();
await first.locator("textarea").fill(body.replace("Sincerely,", "I will sue if this is not fixed.\n\nSincerely,"));
await submit(page, first.locator("button:has-text('Save edits')"));
assert.ok(await page.locator("text=QC blocked approval").count() >= 1); log("edit with a litigation threat is blocked by QC");
const again = page.locator("form:has(textarea)").first();
await again.locator("textarea").fill(body);
await submit(page, again.locator("button:has-text('Save edits')"));
assert.equal(await page.locator("text=QC blocked approval").count(), 0); log("reverting the edit passes QC again");

for (let i = 0; i < nLetters; i++) {
  const form = page.locator("form:has(button:has-text('Give final approval'))").first();
  await form.locator("input[type=checkbox]").check();
  await submit(page, form.locator("button"));
  await expectOk(page, /Letter approved/);
}
log("stage 4: every letter given final human approval");
await submit(page, page.locator("button:has-text('Move case to tracker')"));
assert.match(page.url(), /tab=tracker/);
log("stage 4 → 5: case moved to tracker (database gate passed)");

// 5. tracker
for (let i = 0; i < nLetters; i++) {
  const form = page.locator("form:has(button:has-text('I confirm it was sent'))").first();
  await form.locator("input[name=sentAt]").fill(today);
  await form.locator("input[name=trackingRef]").fill(`DEMO-TRACK-${i + 1}`);
  await submit(page, form.locator("button"));
  await expectOk(page, /Submission recorded/);
}
const rf = page.locator("form:has(button:has-text('Record receipt'))").first();
await rf.locator("input[name=receivedAt]").fill(today);
await submit(page, rf.locator("button"));
await expectOk(page, /deadline calculated/);
log("stage 5: actual sent dates and a receipt recorded; deadline computed from receipt");
await shot(page, "06-tracker");
await ctx.close();

// ── Another agent cannot open this case ──
{
  const { ctx, page } = await signIn(USERS.morgan);
  assert.equal(await page.locator("text=Jordan Sample").count(), 0);
  const res = await page.goto(`${BASE}/agent/cases/${CASE}`);
  assert.equal(res.status(), 404); log("unassigned agent gets 404 for the case (row-level security)");
  await ctx.close();
}

// ── Consumer sees their own tracker, not internal data ──
{
  const { ctx, page } = await signIn(USERS.jordan);
  assert.match(page.url(), /\/portal$/);
  await page.waitForSelector("h1:has-text('Your dispute progress')");
  assert.match(await page.textContent("main"), /Sent/);
  const res = await page.goto(`${BASE}/agent`);
  assert.match(page.url(), /\/portal$/, "consumer is kept out of the agent workspace"); void res;
  log("consumer portal shows their items; agent workspace is off limits");
  await page.goto(`${BASE}/portal`); await shot(page, "07-portal");
  await ctx.close();
}

// ── Owner sees the audit log ──
{
  const { ctx, page } = await signIn(USERS.owner);
  await page.waitForSelector("h1:has-text('Dashboard')");
  await shot(page, "00-dashboard");
  await page.goto(`${BASE}/agent/cases`);
  assert.equal(await page.locator("tbody tr").count(), 2, "owner sees every case in the company");
  await page.click("nav[aria-label=Workspace] >> text=Audit log");
  await page.waitForURL(/audit-log/);
  await page.waitForSelector("h1:has-text('Audit log')");
  const text = await page.textContent("main");
  for (const a of ["auth.mfa_failed", "auth.mfa_verified", "case.strategy_approved", "letter.final_approved", "tracker.submitted"]) assert.ok(text.includes(a), a);
  log("owner sees all cases and the audit trail of each step");
  await shot(page, "08-audit-log");
  await ctx.close();
}

await browser.close();
console.log("E2E_AGENT_FLOW_PASSED");
