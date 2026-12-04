import { describe, expect, it } from "vitest";
import { extractUslmElement, untaggedSubsection, verifyAll, verifyCfr, verifyUsc, type OfficialSourceFetcher } from "@/server/legal/verify";
import { OFFICIAL_REFS, uslmIdentifier } from "@/server/legal/sources";
import { PROTOCOL_LIBRARY } from "@/server/legal/library";

// Synthetic USLM shaped like the OLRC file (not real statutory text).
const D = "–";
const TITLE = `<uscDoc><main>
<section identifier="/us/usc/t15/s1681i"><num>§ 1681i.</num><heading> Procedure</heading>
 <subsection identifier="/us/usc/t15/s1681i/a"><num>(a)</num>
  <paragraph identifier="/us/usc/t15/s1681i/a/1"><num>(1)</num><content>Reinvestigate.</content>
   <subparagraph identifier="/us/usc/t15/s1681i/a/1/A"><content>A text</content></subparagraph>
   <subparagraph identifier="/us/usc/t15/s1681i/a/1/B"><content>B text</content></subparagraph>
  </paragraph>
  <paragraph identifier="/us/usc/t15/s1681i/a/7"><num>(7)</num><content>Describe procedure.</content></paragraph>
 </subsection>
 <notes><note>Amendments history</note></notes>
</section>
<section identifier="/us/usc/t15/s1681c${D}1"><num>§ 1681c-1.</num><heading> Alerts</heading>
 <p class="indent2">(a) One-call alerts</p><p class="indent3">(i) In general clause inside (a)</p>
 <p class="indent2">(b) Extended alerts</p><p class="indent2">(c) Active duty</p><p class="indent2">(d) Procedures</p>
 <p class="indent2">(e) Referrals</p><p class="indent2">(f) Reseller</p><p class="indent2">(g) Other agencies</p>
 <p class="indent2">(h) Limitations</p><p class="indent5">(i) In general deeper clause</p>
 <p class="indent2">(i) National security freeze text</p><p class="indent2">(j) Protected consumers</p>
</section>
<section identifier="/us/usc/t15/s1681x" status="repealed"><heading> Repealed</heading></section>
</main></uscDoc>`;
const src = { url: "https://uscode.house.gov/x.zip", version: "USC current through Pub. L. 119-149", date: "2026-12-04" };

describe("USLM extraction", () => {
  it("returns the whole nested element", () => {
    const el = extractUslmElement(TITLE, "/us/usc/t15/s1681i/a/1")!;
    expect(el).toContain("B text");
    expect(el).not.toContain("Describe procedure");
  });
  it("uses an en dash for hyphenated sections", () => {
    expect(uslmIdentifier({ kind: "usc", title: 15, section: "1681s-2", paths: [] }, ["a", "8"])).toBe(`/us/usc/t15/s1681s${D}2/a/8`);
  });
  it("finds untagged subsections by marker sequence and indent level, not stray clauses", () => {
    const sec = extractUslmElement(TITLE, `/us/usc/t15/s1681c${D}1`)!;
    expect(untaggedSubsection(sec, "i")).toContain("National security freeze");
    expect(untaggedSubsection(sec, "i")).not.toContain("deeper clause");
    expect(untaggedSubsection(sec, "z")).toBeNull();
  });
});

describe("verification results", () => {
  it("passes when every cited subdivision exists", () => {
    const r = verifyUsc("15usc1681i-a1", OFFICIAL_REFS["15usc1681i-a1"] as never, TITLE, src);
    expect(r.ok).toBe(true);
    expect(r.textSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r.heading).toBe("Procedure");
  });
  it("fails on a missing subdivision or a repealed section", () => {
    expect(verifyUsc("x", { kind: "usc", title: 15, section: "1681i", paths: [["a", "9"]] }, TITLE, src).problems[0]).toMatch(/\(a\)\(9\) not found/);
    expect(verifyUsc("x", { kind: "usc", title: 15, section: "1681x", paths: [[]] }, TITLE, src).ok).toBe(false);
    expect(verifyUsc("x", { kind: "usc", title: 15, section: "1699", paths: [[]] }, TITLE, src).ok).toBe(false);
  });
  it("the hash changes when the law's text changes, and ignores editorial notes", () => {
    const ref = OFFICIAL_REFS["15usc1681i-a7"] as never;
    const a = verifyUsc("a", ref, TITLE, src).textSha256;
    expect(verifyUsc("a", ref, TITLE.replace("Amendments history", "New note"), src).textSha256).toBe(a);
    expect(verifyUsc("a", ref, TITLE.replace("Describe procedure.", "Describe procedure within 10 days."), src).textSha256).not.toBe(a);
  });
  it("checks CFR sections", () => {
    const xml = `<DIV8 N="1022.43" TYPE="SECTION"><HEAD>§ 1022.43 Direct disputes.</HEAD><P>${"text ".repeat(20)}</P></DIV8>`;
    expect(verifyCfr("c", { kind: "cfr", title: 12, part: "1022", section: "1022.43", paths: [[]] }, xml, src).ok).toBe(true);
    expect(verifyCfr("c", { kind: "cfr", title: 12, part: "1022", section: "1022.44", paths: [[]] }, xml, src).ok).toBe(false);
  });
  it("records fetch failures instead of passing them", async () => {
    const broken: OfficialSourceFetcher = { uscTitle: async () => { throw new Error("offline"); }, cfrSection: async () => { throw new Error("offline"); } };
    const r = await verifyAll(["15usc1681i-a1", "12cfr1022.43", "nope"], broken, "2026-12-04");
    expect(r.every((x) => !x.ok)).toBe(true);
  });
  it("every library entry has an official-source mapping", () => {
    expect(PROTOCOL_LIBRARY.filter((e) => !OFFICIAL_REFS[e.id]).map((e) => e.id)).toEqual([]);
  });
});
