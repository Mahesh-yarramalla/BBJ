import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConsoleEmailProvider } from "@/lib/email/console-provider";
import { getEmailProvider } from "@/lib/email/get-email-provider";

const { resendProviderConstructor } = vi.hoisted(() => ({
  resendProviderConstructor: vi.fn(),
}));

vi.mock("@/lib/email/resend-provider", () => ({
  ResendEmailProvider: class {
    constructor(...args: unknown[]) {
      resendProviderConstructor(...args);
    }
  },
}));

describe("getEmailProvider", () => {
  beforeEach(() => {
    vi.stubEnv("EMAIL_PROVIDER", "");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("EMAIL_FROM", "");
    vi.stubEnv("EMAIL_REPLY_TO", "");
    vi.stubEnv("NODE_ENV", "test");
    resendProviderConstructor.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("selects the console provider outside production", () => {
    vi.stubEnv("EMAIL_PROVIDER", "console");

    expect(getEmailProvider()).toBeInstanceOf(ConsoleEmailProvider);
  });

  it("selects Resend with normalized configuration", () => {
    vi.stubEnv("EMAIL_PROVIDER", "  RESEND ");
    vi.stubEnv("RESEND_API_KEY", " fake-key ");
    vi.stubEnv("EMAIL_FROM", " bakery@example.test ");
    vi.stubEnv("EMAIL_REPLY_TO", " support@example.test ");

    getEmailProvider();

    expect(resendProviderConstructor).toHaveBeenCalledWith(
      "fake-key",
      "bakery@example.test",
      "support@example.test",
    );
  });

  it("passes undefined when the optional reply-to address is empty", () => {
    vi.stubEnv("EMAIL_PROVIDER", "resend");
    vi.stubEnv("RESEND_API_KEY", "fake-key");
    vi.stubEnv("EMAIL_FROM", "bakery@example.test");
    vi.stubEnv("EMAIL_REPLY_TO", "");

    getEmailProvider();

    expect(resendProviderConstructor).toHaveBeenCalledWith(
      "fake-key",
      "bakery@example.test",
      undefined,
    );
  });

  it("requires EMAIL_PROVIDER", () => {
    expect(() => getEmailProvider()).toThrow(
      'EMAIL_PROVIDER is not configured.',
    );
  });

  it("requires the Resend API key and sender address", () => {
    vi.stubEnv("EMAIL_PROVIDER", "resend");

    expect(() => getEmailProvider()).toThrow("RESEND_API_KEY is required");

    vi.stubEnv("RESEND_API_KEY", "fake-key");
    expect(() => getEmailProvider()).toThrow("EMAIL_FROM is required");
  });

  it("rejects a malformed sender address", () => {
    vi.stubEnv("EMAIL_PROVIDER", "resend");
    vi.stubEnv("RESEND_API_KEY", "fake-key");
    vi.stubEnv("EMAIL_FROM", "not-an-email");

    expect(() => getEmailProvider()).toThrow(
      "EMAIL_FROM must be a valid email address.",
    );
    expect(resendProviderConstructor).not.toHaveBeenCalled();
  });

  it("rejects a malformed reply-to address", () => {
    vi.stubEnv("EMAIL_PROVIDER", "resend");
    vi.stubEnv("RESEND_API_KEY", "fake-key");
    vi.stubEnv("EMAIL_FROM", "bakery@example.test");
    vi.stubEnv("EMAIL_REPLY_TO", "not-an-email");

    expect(() => getEmailProvider()).toThrow(
      "EMAIL_REPLY_TO must be a valid email address.",
    );
    expect(resendProviderConstructor).not.toHaveBeenCalled();
  });

  it("rejects unsupported providers", () => {
    vi.stubEnv("EMAIL_PROVIDER", "unsupported");

    expect(() => getEmailProvider()).toThrow(
      'Email provider "unsupported" is not supported.',
    );
  });

  it("rejects console provider in production", () => {
    vi.stubEnv("EMAIL_PROVIDER", "console");
    vi.stubEnv("NODE_ENV", "production");

    expect(() => getEmailProvider()).toThrow(
      'EMAIL_PROVIDER="console" is not allowed',
    );
  });
});
