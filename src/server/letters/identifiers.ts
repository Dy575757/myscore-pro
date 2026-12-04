/**
 * Secure identifier insertion (blueprint §11): the AI only ever sees placeholders. After the
 * letter text is generated, QC'd and approved, the server swaps placeholders for real values
 * fetched from the vault, immediately before rendering the PDF for mailing. The rendered
 * output is never stored back into `letters.body`.
 */
export const PLACEHOLDERS = ["FULL_NAME", "ADDRESS", "DOB", "SSN", "SSN_LAST4", "ACCOUNT_REF"] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];
export type IdentifierValues = Partial<Record<Placeholder, string>>;

const TOKEN = /\{\{([A-Z0-9_]+)\}\}/g;

export function placeholdersIn(body: string): string[] {
  return [...new Set([...body.matchAll(TOKEN)].map((m) => m[1]!))];
}

/** The SSN placeholder V2.3 §06 prescribes for bureau letter headers. */
export const PROTOCOL_SSN_PLACEHOLDER = "[XXX-XX-XXXX]";

/**
 * SSN handling modes. V2.3 §04 calls for a "secure offline SSN placeholder"; the blueprint calls for
 * identifiers "inserted securely after AI". `offline_placeholder` leaves [XXX-XX-XXXX] in the PDF for
 * the consumer to complete by hand; `secure_insert` fills it from the vault at render time.
 * Owner decision 2026-12-04: use the blueprint method. Default is `secure_insert`: the AI only ever
 * sees [XXX-XX-XXXX]; the server fills the real value from the vault when rendering the final PDF,
 * and the rendered PDF is never written back to letters.body. `offline_placeholder` stays available
 * as a per-company override.
 */
export type SsnMode = "offline_placeholder" | "secure_insert";

export function insertIdentifiers(body: string, values: IdentifierValues, ssnMode: SsnMode = "secure_insert"): string {
  if (ssnMode === "secure_insert") body = body.split(PROTOCOL_SSN_PLACEHOLDER).join("{{SSN}}");
  else if (/\{\{SSN\}\}/.test(body)) body = body.replace(/\{\{SSN\}\}/g, PROTOCOL_SSN_PLACEHOLDER);
  const unknown = placeholdersIn(body).filter((p) => !(PLACEHOLDERS as readonly string[]).includes(p));
  if (unknown.length) throw new Error(`Unknown placeholder(s): ${unknown.join(", ")}`);
  return body.replace(TOKEN, (_, key: Placeholder) => {
    const v = values[key];
    if (v === undefined || v === "") throw new Error(`Missing value for placeholder ${key}`);
    return v;
  });
}
