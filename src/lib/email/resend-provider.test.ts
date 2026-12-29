import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResendEmailProvider } from "@/lib/email/resend-provider";
import {
  SAFE_EMAIL_PROVIDER_ERROR_MESSAGE,
  SafeEmailProviderError,
} from "@/lib/email/email-provider";

const { sendMock, constructorMock } = vi.hoisted(() => ({
  sendMock: vi.fn(),
  constructorMock: vi.fn(),
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMock };

    constructor(apiKey: string) {
      constructorMock(apiKey);
    }
  },
}));

const apiKey = "re_fake_test_key";
const message = {
  to: "customer@example.test",
  subject: "Order received",
  html: "<p>Thanks</p>",
  text: "Thanks",
  idempotencyKey: "order-created:test-order",
};

describe("ResendEmailProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendMock.mockResolvedValue({
      data: { id: "resend-message-id" },
      error: null,
    });
  });

  it("maps the message, reply-to, and idempotency key and returns provider details", async () => {
    const provider = new ResendEmailProvider(
      apiKey,
      "Bake & Bloom <bakery@example.test>",
      "support@example.test",
    );

    await expect(provider.send(message)).resolves.toEqual({
      messageId: "resend-message-id",
      providerName: "resend",
    });

    expect(constructorMock).toHaveBeenCalledWith(apiKey);
    expect(sendMock).toHaveBeenCalledWith(
      {
        from: "Bake & Bloom <bakery@example.test>",
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        replyTo: "support@example.test",
      },
      { idempotencyKey: message.idempotencyKey },
    );
  });

  it("omits reply-to when it is not configured", async () => {
    const provider = new ResendEmailProvider(apiKey, "bakery@example.test");

    await provider.send(message);

    expect(sendMock).toHaveBeenCalledWith(
      {
        from: "bakery@example.test",
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      },
      { idempotencyKey: message.idempotencyKey },
    );
  });

  it("uses only the trusted generic message for unknown provider errors", async () => {
    const sensitiveValues = [
      apiKey,
      "Bearer hidden-token",
      "unknown-secret-value",
    ];
    sendMock.mockResolvedValue({
      data: null,
      error: {
        name: `unknown-${sensitiveValues[0]}-${sensitiveValues[1]}`,
        message: `Provider failure ${sensitiveValues.join(" ")}`,
      },
    });
    const provider = new ResendEmailProvider(apiKey, "bakery@example.test");

    let caughtError: unknown;
    try {
      await provider.send(message);
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(SafeEmailProviderError);
    expect((caughtError as Error).message).toBe(
      SAFE_EMAIL_PROVIDER_ERROR_MESSAGE,
    );
    for (const sensitiveValue of sensitiveValues) {
      expect((caughtError as Error).message).not.toContain(sensitiveValue);
    }

    const persistedErrorMessage =
      caughtError instanceof SafeEmailProviderError
        ? SAFE_EMAIL_PROVIDER_ERROR_MESSAGE
        : "Email notification processing failed.";
    expect(persistedErrorMessage).toBe(SAFE_EMAIL_PROVIDER_ERROR_MESSAGE);
    for (const sensitiveValue of sensitiveValues) {
      expect(persistedErrorMessage).not.toContain(sensitiveValue);
    }
  });

  it("rejects a successful response without a message ID", async () => {
    sendMock.mockResolvedValue({ data: null, error: null });
    const provider = new ResendEmailProvider(apiKey, "bakery@example.test");

    await expect(provider.send(message)).rejects.toThrow(
      "Resend did not return an email message ID.",
    );
  });
});
