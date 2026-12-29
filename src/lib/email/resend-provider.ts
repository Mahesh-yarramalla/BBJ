import "server-only";

import { Resend } from "resend";
import type {
  EmailMessage,
  EmailProvider,
  EmailProviderResult,
} from "@/lib/email/email-provider";
import { SafeEmailProviderError } from "@/lib/email/email-provider";

export class ResendEmailProvider implements EmailProvider {
  private readonly resend: Resend;

  constructor(
    apiKey: string,
    private readonly from: string,
    private readonly replyTo?: string,
  ) {
    this.resend = new Resend(apiKey);
  }

  async send(message: EmailMessage): Promise<EmailProviderResult> {
    const { data, error } = await this.resend.emails.send(
      {
        from: this.from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(this.replyTo ? { replyTo: this.replyTo } : {}),
      },
      { idempotencyKey: message.idempotencyKey },
    );

    if (error) throw new SafeEmailProviderError();

    if (!data?.id) {
      throw new Error("Resend did not return an email message ID.");
    }

    return {
      messageId: data.id,
      providerName: "resend",
    };
  }
}
