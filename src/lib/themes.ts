/**
 * White-label theme presets (blueprint §16). Every theme must pass WCAG AA contrast:
 * body text on background ≥ 4.5:1, accent on background ≥ 3:1 (UI components / large text).
 */
export type Theme = {
  id: string;
  name: string;
  mode: "dark" | "light";
  bg: string;       // page background
  surface: string;  // cards
  text: string;     // body text
  muted: string;    // secondary text
  primary: string;  // brand base colour
  accent: string;   // highlights, gauges, focus rings
};

export const SIGNATURE_THEME_ID = "signature-evergreen";

export const THEMES: readonly Theme[] = [
  { id: SIGNATURE_THEME_ID, name: "Signature Evergreen", mode: "dark", bg: "#0B2A22", surface: "#123D32", text: "#F2F0EA", muted: "#BFCBC5", primary: "#123D32", accent: "#D6BA79" },
  { id: "obsidian-gold", name: "Obsidian Gold", mode: "dark", bg: "#0B0B0D", surface: "#16161A", text: "#F5F2EA", muted: "#B5B0A4", primary: "#16161A", accent: "#D6BA79" },
  { id: "royal-sapphire", name: "Royal Sapphire", mode: "dark", bg: "#07122B", surface: "#0F1F45", text: "#EEF2FB", muted: "#AEB9D6", primary: "#0F1F45", accent: "#7FA8FF" },
  { id: "platinum-elite", name: "Platinum Elite", mode: "light", bg: "#F4F5F7", surface: "#FFFFFF", text: "#1A1D23", muted: "#4F5662", primary: "#2B2F36", accent: "#5B6472" },
  { id: "crimson-luxury", name: "Crimson Luxury", mode: "dark", bg: "#1A0609", surface: "#2C0B11", text: "#F8EEEF", muted: "#D1B3B8", primary: "#2C0B11", accent: "#E8A0A9" },
  { id: "royal-amethyst", name: "Royal Amethyst", mode: "dark", bg: "#140A22", surface: "#221338", text: "#F3EEFA", muted: "#C2B4D8", primary: "#221338", accent: "#C7A4F5" },
  { id: "arctic-blue", name: "Arctic Blue", mode: "light", bg: "#F2F8FC", surface: "#FFFFFF", text: "#0D2233", muted: "#3F5566", primary: "#0D2233", accent: "#1C6E9E" },
  { id: "midnight-emerald", name: "Midnight Emerald", mode: "dark", bg: "#040F0C", surface: "#0A1F19", text: "#E9F5F0", muted: "#A8C4B9", primary: "#0A1F19", accent: "#3DDC97" },
  { id: "rose-gold", name: "Rose Gold", mode: "light", bg: "#FBF5F3", surface: "#FFFFFF", text: "#2E1D1A", muted: "#5E4A46", primary: "#2E1D1A", accent: "#A55E4F" },
  { id: "executive-bronze", name: "Executive Bronze", mode: "dark", bg: "#16110B", surface: "#241B12", text: "#F4EEE6", muted: "#C6B7A4", primary: "#241B12", accent: "#CD9B5E" },
  { id: "pearl-luxury", name: "Pearl Luxury", mode: "light", bg: "#FAF8F4", surface: "#FFFFFF", text: "#24221E", muted: "#55514A", primary: "#24221E", accent: "#8A6E3B" },
  { id: "modern-corporate", name: "Modern Corporate", mode: "light", bg: "#F6F7F9", surface: "#FFFFFF", text: "#111827", muted: "#4B5563", primary: "#111827", accent: "#2563EB" },
];

const HEX = /^#[0-9a-fA-F]{6}$/;

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  if (!HEX.test(hex)) throw new Error(`invalid hex colour: ${hex}`);
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export type ThemeIssue = { pair: string; ratio: number; required: number };

export function themeIssues(t: Theme): ThemeIssue[] {
  const checks: [string, string, string, number][] = [
    ["text/bg", t.text, t.bg, 4.5],
    ["text/surface", t.text, t.surface, 4.5],
    ["muted/surface", t.muted, t.surface, 4.5],
    ["accent/bg", t.accent, t.bg, 3],
  ];
  return checks
    .map(([pair, a, b, required]) => ({ pair, ratio: Math.round(contrast(a, b) * 100) / 100, required }))
    .filter((c) => c.ratio < c.required);
}

/** Custom hex builder: reject a tenant theme that fails accessibility instead of silently shipping it. */
export function validateCustomTheme(t: Theme): { ok: true } | { ok: false; issues: ThemeIssue[] } {
  const issues = themeIssues(t);
  return issues.length ? { ok: false, issues } : { ok: true };
}

/** Super admin and academy always use the signature theme (blueprint §16). */
export function resolveTheme(area: "platform_admin" | "academy" | "tenant", tenantThemeId?: string | null): Theme {
  const signature = THEMES[0]!;
  if (area !== "tenant" || !tenantThemeId) return signature;
  return THEMES.find((t) => t.id === tenantThemeId) ?? signature;
}
