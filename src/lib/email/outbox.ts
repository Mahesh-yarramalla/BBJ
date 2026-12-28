import "server-only";

import { EmailNotificationType, Prisma } from "@prisma/client";

export interface CreateEmailNotificationInput {
  eventKey: string;
  orderId: string;
  type: EmailNotificationType;
  toEmail: string;
  subject: string;
  payload: Prisma.InputJsonValue;
}

export type CreateEmailNotificationResult =
  | { result: "created" }
  | { result: "already_exists" };

function isEventKeyUniqueViolation(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  ) {
    return false;
  }

  const target = error.meta?.target;
  const targets = Array.isArray(target) ? target : [target];

  return targets.some(
    (value) =>
      typeof value === "string" && value.toLowerCase().includes("eventkey"),
  );
}

export async function createEmailNotification(
  tx: Prisma.TransactionClient,
  input: CreateEmailNotificationInput,
): Promise<CreateEmailNotificationResult> {
  if (typeof input.eventKey !== "string") {
    throw new Error("Email notification eventKey is required.");
  }
  if (typeof input.orderId !== "string") {
    throw new Error("Email notification orderId is required.");
  }
  if (typeof input.toEmail !== "string") {
    throw new Error("Email notification recipient address is required.");
  }
  if (typeof input.subject !== "string") {
    throw new Error("Email notification subject is required.");
  }

  const eventKey = input.eventKey.trim();
  const orderId = input.orderId.trim();
  const toEmail = input.toEmail.trim().toLowerCase();
  const subject = input.subject.trim();

  if (!eventKey) {
    throw new Error("Email notification eventKey is required.");
  }
  if (!orderId) {
    throw new Error("Email notification orderId is required.");
  }
  if (!subject) {
    throw new Error("Email notification subject is required.");
  }
  if (!Object.values(EmailNotificationType).includes(input.type)) {
    throw new Error("Email notification type is invalid.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
    throw new Error("Email notification recipient address is invalid.");
  }
  if (input.payload === undefined) {
    throw new Error("Email notification payload is required.");
  }

  try {
    const created = await tx.emailNotification.createMany({
      data: {
        eventKey,
        orderId,
        type: input.type,
        toEmail,
        subject,
        payload: input.payload,
      },
      skipDuplicates: true,
    });

    return created.count === 1
      ? { result: "created" }
      : { result: "already_exists" };
  } catch (error) {
    if (isEventKeyUniqueViolation(error)) {
      return { result: "already_exists" };
    }

    throw error;
  }
}
