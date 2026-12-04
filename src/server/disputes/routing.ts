import type { AccountType } from "@/server/legal/library";
import type { RecipientType } from "@/server/qc";

/**
 * Chooses who receives each dispute. MyScorePro is a credit repair organization, and under
 * 12 CFR § 1022.43(b)(1)(iii) a furnisher need not investigate a direct dispute that a CRO prepared.
 * So account disputes always go to the consumer reporting agencies, whose § 1681i(a)(2) notice
 * obliges the furnisher to investigate under § 1681s-2(b). Collector validation requests are an
 * FDCPA right (§ 1692g), not a furnisher direct dispute, and stay available alongside.
 */
export type Route = { recipientType: RecipientType; bureau?: string; purpose: "accuracy_dispute" | "validation_request" | "freeze_request" };

export function routeIssue(input: {
  accountType: AccountType;
  reportingBureaus: string[];          // bureaus actually reporting the item
  collectorInvolved?: boolean;         // a debt collector is collecting or reporting it
  validationEligible?: boolean;        // agent judged a timely § 1692g request is available
  secondaryBureaus?: string[];
}): Route[] {
  if (input.accountType === "secondary_freeze")
    return (input.secondaryBureaus ?? []).map((b) => ({ recipientType: "secondary_bureau", bureau: b, purpose: "freeze_request" }));
  const routes: Route[] = input.reportingBureaus.map((b) => ({ recipientType: "cra", bureau: b, purpose: "accuracy_dispute" }));
  if (input.accountType === "collection" && input.collectorInvolved && input.validationEligible)
    routes.push({ recipientType: "debt_collector", purpose: "validation_request" });
  return routes; // never a furnisher-direct route
}
