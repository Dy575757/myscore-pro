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

export function insertIdentifiers(body: string, values: IdentifierValues): string {
  const unknown = placeholdersIn(body).filter((p) => !(PLACEHOLDERS as readonly string[]).includes(p));
  if (unknown.length) throw new Error(`Unknown placeholder(s): ${unknown.join(", ")}`);
  return body.replace(TOKEN, (_, key: Placeholder) => {
    const v = values[key];
    if (v === undefined || v === "") throw new Error(`Missing value for placeholder ${key}`);
    return v;
  });
}
