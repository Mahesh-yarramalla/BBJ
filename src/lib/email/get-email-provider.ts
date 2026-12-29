import "server-only";

import { ConsoleEmailProvider } from "@/lib/email/console-provider";
import type { EmailProvider } from "@/lib/email/email-provider";
import { ResendEmailProvider } from "@/lib/email/resend-provider";

const EMAIL_ADDRESS_PATTERN =
  /^[A-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?\.)+[A-Z]{2,63}$/i;

function isValidAddress(value: string): boolean {
  if (/[\r\n]/.test(value)) return false;

  const displayAddress = /^(.*?)\s*<([^<>]+)>$/.exec(value);
  let address = value;
  if (displayAddress) {
    if (!displayAddress[1].trim()) return false;
    address = displayAddress[2];
  } else if (/[<>]/.test(value)) {
    return false;
  }

  return EMAIL_ADDRESS_PATTERN.test(address);
}

export function getEmailProvider(): EmailProvider {
  const configuredProvider = process.env.EMAIL_PROVIDER?.trim().toLowerCase();

  if (!configuredProvider) {
    throw new Error(
      "EMAIL_PROVIDER is not configured. Set it to \"console\" or a supported provider.",
    );
  }

  if (configuredProvider === "console") {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        'EMAIL_PROVIDER="console" is not allowed when NODE_ENV="production". Configure a production email provider.',
      );
    }

    return new ConsoleEmailProvider();
  }

  if (configuredProvider === "resend") {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.EMAIL_FROM?.trim();
    const replyTo = process.env.EMAIL_REPLY_TO?.trim();

    if (!apiKey) {
      throw new Error(
        'RESEND_API_KEY is required when EMAIL_PROVIDER is set to "resend".',
      );
    }

    if (!from) {
      throw new Error(
        'EMAIL_FROM is required when EMAIL_PROVIDER is set to "resend".',
      );
    }

    if (!isValidAddress(from)) {
      throw new Error("EMAIL_FROM must be a valid email address.");
    }

    if (replyTo && !isValidAddress(replyTo)) {
      throw new Error("EMAIL_REPLY_TO must be a valid email address.");
    }

    return new ResendEmailProvider(apiKey, from, replyTo || undefined);
  }

  throw new Error(
    `Email provider "${configuredProvider}" is not supported. Configure EMAIL_PROVIDER as "console" or "resend".`,
  );
}
