import "server-only";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
}

export interface EmailProviderResult {
  messageId: string;
  providerName: string;
}

export const SAFE_EMAIL_PROVIDER_ERROR_MESSAGE =
  "Resend email request failed.";

export class SafeEmailProviderError extends Error {
  constructor() {
    super(SAFE_EMAIL_PROVIDER_ERROR_MESSAGE);
    this.name = "SafeEmailProviderError";
  }
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<EmailProviderResult>;
}
