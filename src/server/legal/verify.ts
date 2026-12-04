import { createHash } from "node:crypto";
import { OFFICIAL_REFS, uslmIdentifier, type OfficialRef } from "./sources";

/**
 * Automated statute verification (owner decision 2026-12-04: the system, not a person, verifies
 * current official text, per V2.3 §05 "Statute selection gate" and §10). For each provision it
 * confirms the section and every cited subdivision exist in the current official text, that the
 * section is not marked repealed, and records the source, its currency point, the date and a hash
 * of the text. A later run whose hash differs means the law changed and must be re-reviewed.
 *
 * This verifies existence and currency of the text. It does not decide whether a provision fits a
 * case's facts; that is the strategy stage's job and is still checked by QC and the agent.
 */
export type Verification = {
  id: string;
  ok: boolean;
  problems: string[];
  notes?: string[];
  heading: string | null;
  sourceUrl: string;
  sourceVersion: string;       // e.g. "USC current through Pub. L. 119-149" or "eCFR 2026-12-02"
  verifiedAt: string;          // YYYY-MM-DD
  textSha256: string | null;   // of the normalized text of the cited section/subdivisions
};

/** Returns the full element (start tag … matching end tag) whose identifier attribute equals `identifier`. */
export function extractUslmElement(xml: string, identifier: string): string | null {
  const attr = `identifier="${identifier}"`;
  const at = xml.indexOf(attr);
  if (at < 0) return null;
  const start = xml.lastIndexOf("<", at);
  const tag = /^<([A-Za-z][\w:-]*)/.exec(xml.slice(start))?.[1];
  if (!tag) return null;
  const re = new RegExp(`<(/?)${tag}(?=[\\s>/])[^>]*?(/?)>`, "g");
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    if (m[1] === "/") depth--;
    else if (m[2] !== "/") depth++;
    if (depth === 0) return xml.slice(start, m.index + m[0].length);
  }
  return null;
}

export function xmlText(fragment: string): string {
  return fragment
    .replace(/<(note|notes|sourceCredit)[\s>][\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#8217;|&rsquo;/g, "’")
    .replace(/\s+/g, " ").trim();
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export function verifyUsc(id: string, ref: Extract<OfficialRef, { kind: "usc" }>, titleXml: string,
  src: { url: string; version: string; date: string }): Verification {
  const problems: string[] = [];
  const section = extractUslmElement(titleXml, uslmIdentifier(ref, []));
  if (!section) return { id, ok: false, problems: [`section ${ref.section} not found`], heading: null, sourceUrl: src.url, sourceVersion: src.version, verifiedAt: src.date, textSha256: null };
  const startTag = section.slice(0, section.indexOf(">") + 1);
  if (/status="(repealed|transferred|omitted)"/.test(startTag)) problems.push(`section ${ref.section} is marked ${/status="(\w+)"/.exec(startTag)![1]}`);
  const heading = /<heading>([\s\S]*?)<\/heading>/.exec(section)?.[1]?.trim() ?? null;
  if (heading && /repealed/i.test(heading)) problems.push(`section ${ref.section} heading says repealed`);
  const texts: string[] = [];
  const notes: string[] = [];
  for (const path of ref.paths) {
    let el = path.length ? extractUslmElement(section, uslmIdentifier(ref, path)) : section;
    if (!el && path.length === 1) {
      el = untaggedSubsection(section, path[0]!);
      if (el) notes.push(`(${path[0]}) located by its text marker; OLRC did not tag subsections of § ${ref.section}`);
    }
    if (!el) { problems.push(`subdivision (${path.join(")(")}) not found in § ${ref.section}`); continue; }
    texts.push(xmlText(el));
  }
  return { id, ok: problems.length === 0, problems, notes, heading, sourceUrl: src.url, sourceVersion: src.version, verifiedAt: src.date,
           textSha256: texts.length ? sha(texts.join("\n")) : null };
}

/**
 * Fallback for sections whose subsections are not tagged in the USLM file: walk the top-level
 * markers "(a) Heading", "(b) Heading", … in alphabetical order, at the same indent level as "(a)" (so
 * a clause "(i)" is not mistaken for subsection (i)), and return the text up to the next marker.
 */
export function untaggedSubsection(sectionXml: string, letter: string): string | null {
  if (!/^[a-z]$/.test(letter)) return null;
  const all = [...sectionXml.matchAll(/<p([^>]*)>\(([a-z])\)\s*[A-Z]/g)];
  // Subsections share the indent class of "(a)"; clauses like "(i) In general" sit deeper.
  const level = /class="([^"]*)"/.exec(all.find((m) => m[2] === "a")?.[1] ?? "")?.[1];
  if (!level) return null;
  const paras = all.filter((m) => /class="([^"]*)"/.exec(m[1]!)?.[1] === level).map((m) => Object.assign(m, { 1: m[2] }));
  let expect = "a";
  let startAt = -1;
  for (const m of paras) {
    if (m[1] !== expect) continue;
    if (startAt >= 0) return sectionXml.slice(startAt, m.index);
    if (expect === letter) startAt = m.index!;
    expect = String.fromCharCode(expect.charCodeAt(0) + 1);
  }
  if (startAt < 0) return null;
  const notesAt = sectionXml.indexOf("<notes", startAt);
  return sectionXml.slice(startAt, notesAt > 0 ? notesAt : undefined);
}

export function verifyCfr(id: string, ref: Extract<OfficialRef, { kind: "cfr" }>, sectionXml: string,
  src: { url: string; version: string; date: string }): Verification {
  const problems: string[] = [];
  const head = /<HEAD>([\s\S]*?)<\/HEAD>/.exec(sectionXml)?.[1]?.trim() ?? null;
  if (!new RegExp(`<DIV8[^>]*N="${ref.section.replace(".", "\\.")}"`).test(sectionXml)) problems.push(`§ ${ref.section} not found`);
  if (head && /\[Reserved\]|removed/i.test(head)) problems.push(`§ ${ref.section} is reserved or removed`);
  const text = xmlText(sectionXml);
  if (text.length < 50) problems.push(`§ ${ref.section} text is unexpectedly short`);
  return { id, ok: problems.length === 0, problems, heading: head, sourceUrl: src.url, sourceVersion: src.version, verifiedAt: src.date,
           textSha256: problems.length ? null : sha(text) };
}

export interface OfficialSourceFetcher {
  /** Latest OLRC release point, the title's USLM XML, and its download URL. */
  uscTitle(title: number): Promise<{ xml: string; url: string; releasePoint: string }>;
  /** eCFR section XML as of the title's latest issue date. */
  cfrSection(title: number, part: string, section: string): Promise<{ xml: string; url: string; asOf: string }>;
}

export async function verifyAll(ids: string[], fetcher: OfficialSourceFetcher, today: string): Promise<Verification[]> {
  const out: Verification[] = [];
  const titles = new Map<number, Awaited<ReturnType<OfficialSourceFetcher["uscTitle"]>>>();
  for (const id of ids) {
    const ref = OFFICIAL_REFS[id];
    if (!ref) { out.push({ id, ok: false, problems: ["no official source mapping"], heading: null, sourceUrl: "", sourceVersion: "", verifiedAt: today, textSha256: null }); continue; }
    try {
      if (ref.kind === "usc") {
        if (!titles.has(ref.title)) titles.set(ref.title, await fetcher.uscTitle(ref.title));
        const t = titles.get(ref.title)!;
        out.push(verifyUsc(id, ref, t.xml, { url: t.url, version: `USC current through Pub. L. ${t.releasePoint}`, date: today }));
      } else {
        const c = await fetcher.cfrSection(ref.title, ref.part, ref.section);
        out.push(verifyCfr(id, ref, c.xml, { url: c.url, version: `eCFR as of ${c.asOf}`, date: today }));
      }
    } catch (e) {
      out.push({ id, ok: false, problems: [`fetch failed: ${String(e)}`], heading: null, sourceUrl: "", sourceVersion: "", verifiedAt: today, textSha256: null });
    }
  }
  return out;
}
