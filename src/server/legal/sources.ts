/**
 * Official-source locations for each library entry (V2.3 §10: uscode.house.gov, ecfr.gov).
 * U.S. Code: Office of the Law Revision Counsel USLM XML; identifiers use an en dash for
 * hyphenated section numbers (e.g. 1681s–2). CFR: eCFR versioner API.
 */
export type OfficialRef =
  | { kind: "usc"; title: number; section: string; paths: string[][] }
  | { kind: "cfr"; title: number; part: string; section: string; paths: string[][] };

const usc = (section: string, ...paths: string[][]): OfficialRef => ({ kind: "usc", title: 15, section, paths: paths.length ? paths : [[]] });
const cfr = (part: string, section: string): OfficialRef => ({ kind: "cfr", title: 12, part, section, paths: [[]] });

export const OFFICIAL_REFS: Record<string, OfficialRef> = {
  "15usc1681b": usc("1681b"),
  "15usc1681c-a": usc("1681c", ["a"]),
  "15usc1681c-c": usc("1681c", ["c"]),
  "15usc1681c-1": usc("1681c-1"),
  "15usc1681c-1-i": usc("1681c-1", ["i"]),
  "15usc1681c-2": usc("1681c-2"),
  "15usc1681e-b": usc("1681e", ["b"]),
  "15usc1681g": usc("1681g"),
  "15usc1681i-a1": usc("1681i", ["a", "1"], ["a", "1", "A"], ["a", "1", "B"]),
  "15usc1681i-a4": usc("1681i", ["a", "4"]),
  "15usc1681i-a5a": usc("1681i", ["a", "5", "A"]),
  "15usc1681i-a5b": usc("1681i", ["a", "5", "B"]),
  "15usc1681i-a6": usc("1681i", ["a", "6"]),
  "15usc1681i-a7": usc("1681i", ["a", "7"]),
  "15usc1681i-b": usc("1681i", ["b"]),
  "15usc1681s-2-a1": usc("1681s-2", ["a", "1"]),
  "15usc1681s-2-a2": usc("1681s-2", ["a", "2"]),
  "15usc1681s-2-a3": usc("1681s-2", ["a", "3"]),
  "15usc1681s-2-a5": usc("1681s-2", ["a", "5"]),
  "15usc1681s-2-a8": usc("1681s-2", ["a", "8"]),
  "15usc1681s-2-b": usc("1681s-2", ["b"]),
  "15usc1692e-2a": usc("1692e", ["2", "A"]),
  "15usc1692e-8": usc("1692e", ["8"]),
  "15usc1692f-1": usc("1692f", ["1"]),
  "15usc1692g": usc("1692g", ["a"], ["b"]),
  "12cfr1006.30": cfr("1006", "1006.30"),
  "12cfr1006.34": cfr("1006", "1006.34"),
  "12cfr1006.38": cfr("1006", "1006.38"),
  "12cfr1022.42": cfr("1022", "1022.42"),
  "12cfr1022.43": cfr("1022", "1022.43"),
};

/** USLM identifier, e.g. /us/usc/t15/s1681s–2/a/8 */
export function uslmIdentifier(ref: Extract<OfficialRef, { kind: "usc" }>, path: string[]): string {
  return [`/us/usc/t${ref.title}/s${ref.section.replace(/-/g, "–")}`, ...path].join("/");
}
