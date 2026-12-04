/**
 * Deadline logic from Master AI Protocol V2.3 §08. Deadlines are computed from ACTUAL receipt dates
 * only, and every result carries its legal basis and a reminder to verify exceptions and business-day
 * rules. These are tracking aids, not legal conclusions; a missed deadline never guarantees deletion.
 */
export type DeadlineKind =
  | "cra_reinvestigation"      // 15 U.S.C. § 1681i(a)(1)(A)-(B)
  | "cra_furnisher_notice"     // § 1681i(a)(2)
  | "cra_results_notice"       // § 1681i(a)(6)
  | "cra_procedure_description"// § 1681i(a)(7)
  | "cra_reinsertion_notice"   // § 1681i(a)(5)(B)
  | "collector_validation"     // § 1692g(a)-(b)
  | "cfpb_company_response";   // CFPB process guidance, not statute

export type Deadline = { kind: DeadlineKind; due: string | null; basis: string; verify: string };

const VERIFY_DAYS = "Verify applicable exceptions and holiday/business-day rules.";

function addDays(iso: string, n: number): Date {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d;
}

/** Adds business days, skipping weekends and the supplied holiday dates (YYYY-MM-DD). */
export function addBusinessDays(iso: string, n: number, holidays: ReadonlySet<string> = new Set()): Date {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  let left = n;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6 && !holidays.has(d.toISOString().slice(0, 10))) left--;
  }
  return d;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

export function computeDeadline(kind: DeadlineKind, opts: {
  receivedAt?: string | null;          // actual receipt by the recipient
  completedAt?: string | null;         // reinvestigation completion (for results notice)
  reinsertedAt?: string | null;
  qualifyingExtension?: boolean;       // consumer supplied qualifying info during the period
  holidays?: ReadonlySet<string>;
}): Deadline {
  const h = opts.holidays;
  switch (kind) {
    case "cra_reinvestigation": {
      const basis = "15 U.S.C. § 1681i(a)(1)(A)-(B): generally 30 days from receipt; up to 15 more in qualifying cases.";
      if (!opts.receivedAt) return { kind, due: null, basis, verify: "Awaiting actual receipt date." };
      return { kind, due: ymd(addDays(opts.receivedAt, opts.qualifyingExtension ? 45 : 30)), basis, verify: VERIFY_DAYS };
    }
    case "cra_furnisher_notice": {
      const basis = "15 U.S.C. § 1681i(a)(2): generally 5 business days from receipt to notify the furnisher.";
      if (!opts.receivedAt) return { kind, due: null, basis, verify: "Awaiting actual receipt date." };
      return { kind, due: ymd(addBusinessDays(opts.receivedAt, 5, h)), basis, verify: VERIFY_DAYS };
    }
    case "cra_results_notice": {
      const basis = "15 U.S.C. § 1681i(a)(6): results generally within 5 business days after completion.";
      if (!opts.completedAt) return { kind, due: null, basis, verify: "Awaiting actual completion date." };
      return { kind, due: ymd(addBusinessDays(opts.completedAt, 5, h)), basis, verify: VERIFY_DAYS };
    }
    case "cra_procedure_description": {
      const basis = "15 U.S.C. § 1681i(a)(7): description within 15 days of receiving the request.";
      if (!opts.receivedAt) return { kind, due: null, basis, verify: "Awaiting actual receipt date." };
      return { kind, due: ymd(addDays(opts.receivedAt, 15)), basis, verify: VERIFY_DAYS };
    }
    case "cra_reinsertion_notice": {
      const basis = "15 U.S.C. § 1681i(a)(5)(B): certification and notice generally within 5 business days of reinsertion.";
      if (!opts.reinsertedAt) return { kind, due: null, basis, verify: "Awaiting reinsertion date." };
      return { kind, due: ymd(addBusinessDays(opts.reinsertedAt, 5, h)), basis, verify: VERIFY_DAYS };
    }
    case "collector_validation":
      return { kind, due: null, basis: "15 U.S.C. § 1692g(a)-(b): no universal 30-day collector response deadline; collection must cease as required pending verification of a timely written dispute.", verify: "Evaluate the consumer's validation period from the validation notice." };
    case "cfpb_company_response": {
      const basis = "CFPB guidance: companies generally respond within 15 days; some final responses within 60 days. Not a bureau reinvestigation deadline.";
      if (!opts.receivedAt) return { kind, due: null, basis, verify: "Record the complaint number and actual submission date." };
      return { kind, due: ymd(addDays(opts.receivedAt, 15)), basis, verify: "Verify current CFPB guidance." };
    }
  }
}
