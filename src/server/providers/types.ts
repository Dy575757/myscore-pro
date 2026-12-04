/** Provider-independent adapter contracts. Business code depends on these, never on a vendor SDK. */

export type MailService = "first_class" | "certified" | "certified_return_receipt";

export interface MailProvider {
  readonly id: string;
  /** Price in cents for one letter. Must come from the provider's current rate card, not a constant. */
  quote(service: MailService, pages: number): Promise<number>;
  /** Submit a letter. The idempotency key MUST be forwarded so a retry cannot mail twice. */
  submit(input: { idempotencyKey: string; service: MailService; recipientAddress: string; pdf: Uint8Array }):
    Promise<{ providerRef: string; accepted: boolean }>;
}

export type Bureau = "equifax" | "experian" | "transunion";

export interface ScoreReading { bureau: Bureau; score: number; model: string; source: string; asOf: string }

export interface MonitoringProvider {
  readonly id: string;
  /** Pull an authorized report. Callers must have verified report_import consent first. */
  importReport(input: { consumerRef: string; consentEvidenceHash: string }):
    Promise<{ reportRef: string; bureaus: Bureau[]; scores: ScoreReading[] }>;
}

export interface AiCompletion { text: string; inputTokens: number; outputTokens: number; model: string }

export interface AiProvider {
  readonly id: string;
  complete(input: { system: string; prompt: string; maxTokens: number }): Promise<AiCompletion>;
}

export interface PaymentsProvider {
  readonly id: string;
  createCheckout(input: { tenantId: string; priceCode: string; idempotencyKey: string }): Promise<{ url: string }>;
}
