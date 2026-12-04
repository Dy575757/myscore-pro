import { describe, expect, it } from "vitest";
import { contrast, resolveTheme, SIGNATURE_THEME_ID, THEMES, themeIssues, validateCustomTheme } from "@/lib/themes";

describe("white-label themes (WL-2, WL-3, BR-2)", () => {
  it("ships exactly the 12 blueprint presets", () => {
    expect(THEMES.map((t) => t.name)).toEqual([
      "Signature Evergreen", "Obsidian Gold", "Royal Sapphire", "Platinum Elite", "Crimson Luxury", "Royal Amethyst",
      "Arctic Blue", "Midnight Emerald", "Rose Gold", "Executive Bronze", "Pearl Luxury", "Modern Corporate",
    ]);
  });
  it("signature theme uses the V2.3 brand colours (evergreen #123D32, gold #D6BA79)", () => {
    expect(THEMES[0]).toMatchObject({ surface: "#123D32", accent: "#D6BA79" });
  });
  it.each(THEMES.map((t) => [t.name, t] as const))("%s meets WCAG AA", (_n, t) => {
    expect(themeIssues(t)).toEqual([]);
  });
  it("custom builder rejects unreadable combinations", () => {
    const bad = { ...THEMES[3]!, id: "x", text: "#DDDDDD" };
    const r = validateCustomTheme(bad);
    expect(r.ok).toBe(false);
  });
  it("contrast math matches known values", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
  });
  it("super admin and academy always resolve to signature", () => {
    expect(resolveTheme("platform_admin", "rose-gold").id).toBe(SIGNATURE_THEME_ID);
    expect(resolveTheme("academy", "rose-gold").id).toBe(SIGNATURE_THEME_ID);
    expect(resolveTheme("tenant", "rose-gold").id).toBe("rose-gold");
  });
});
