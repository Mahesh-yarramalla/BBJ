import "server-only";

import type {
  EmailMessage,
  EmailProvider,
  EmailProviderResult,
} from "@/lib/email/email-provider";

export class ConsoleEmailProvider implements EmailProvider {
  async send(message: EmailMessage): Promise<EmailProviderResult> {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        'Console email previews are not allowed when NODE_ENV="production".',
      );
    }

    const providerName = "console";
    const messageId = `console-${message.idempotencyKey}`;

    console.info("[email:console] Preview only; no email was sent.", {
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });

    return { messageId, providerName };
  }
}
