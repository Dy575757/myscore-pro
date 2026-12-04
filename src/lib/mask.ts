/** Masking for display and logs (blueprint §09, §18). Full identifiers never leave the server vault. */

export function maskSsn(input: string | null | undefined): string {
  const digits = (input ?? "").replace(/\D/g, "");
  if (digits.length < 4) return "•••-••-••••";
  return `•••-••-${digits.slice(-4)}`;
}

export function maskAccount(input: string | null | undefined): string {
  const s = (input ?? "").replace(/\s/g, "");
  if (s.length <= 4) return "••••";
  return `••••${s.slice(-4)}`;
}

export function maskDob(_input: string | null | undefined): string {
  return "••/••/••••";
}

const SSN_RE = /\b(?!000|666|9\d\d)\d{3}[- ]?(?!00)\d{2}[- ]?(?!0000)\d{4}\b/g;
const DOB_RE = /\b(0?[1-9]|1[0-2])[/-](0?[1-9]|[12]\d|3[01])[/-](19|20)\d{2}\b/g;

/** Redacts SSN- and DOB-shaped values from free text before it is logged or sent to an AI model. */
export function redactPii(text: string): string {
  return text.replace(SSN_RE, "[REDACTED-SSN]").replace(DOB_RE, "[REDACTED-DOB]");
}

export function containsRawSsn(text: string): boolean {
  SSN_RE.lastIndex = 0;
  return SSN_RE.test(text);
}
