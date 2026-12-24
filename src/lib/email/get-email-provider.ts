import "server-only";

import { ConsoleEmailProvider } from "@/lib/email/console-provider";
import type { EmailProvider } from "@/lib/email/email-provider";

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

  throw new Error(
    `Email provider "${configuredProvider}" is not implemented. Configure EMAIL_PROVIDER="console" until a provider is supported.`,
  );
}
