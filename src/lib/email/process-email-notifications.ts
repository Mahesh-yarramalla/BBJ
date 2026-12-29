import "server-only";

import {
  EmailNotificationStatus,
  EmailNotificationType,
  FulfillmentType,
  OrderStatus,
  Prisma,
} from "@prisma/client";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  SAFE_EMAIL_PROVIDER_ERROR_MESSAGE,
  SafeEmailProviderError,
  type EmailProvider,
} from "@/lib/email/email-provider";
import { getEmailProvider } from "@/lib/email/get-email-provider";
import {
  renderOrderConfirmation,
  type OrderConfirmationPayload,
} from "@/lib/email/templates/order-confirmation";
import {
  renderOrderStatusUpdate,
  type OrderStatusUpdatePayload,
} from "@/lib/email/templates/order-status-update";

const BATCH_SIZE = 10;
const LEASE_DURATION_MS = 5 * 60 * 1000;
const PROVIDER_SEND_TIMEOUT_MS = 4 * 60 * 1000;
const BASE_RETRY_DELAY_MS = 60 * 1000;
const MAX_RETRY_DELAY_MS = 6 * 60 * 60 * 1000;
const MAX_ERROR_LENGTH = 500;

type NotificationCandidate = {
  id: string;
  status: EmailNotificationStatus;
  attempts: number;
  maxAttempts: number;
};

type WorkerResult = {
  claimed: number;
  sent: number;
  retrying: number;
  failed: number;
  lostClaims: number;
};

class SafeNotificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SafeNotificationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readObject(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new SafeNotificationError(`Invalid notification payload: ${label}.`);
  }
  return value;
}

function readString(
  object: Record<string, unknown>,
  key: string,
): string {
  const value = object[key];
  if (typeof value !== "string") {
    throw new SafeNotificationError(`Invalid notification payload: ${key}.`);
  }
  return value;
}

function readNullableString(
  object: Record<string, unknown>,
  key: string,
): string | null {
  const value = object[key];
  if (value === null || typeof value === "string") return value;
  throw new SafeNotificationError(`Invalid notification payload: ${key}.`);
}

function readNumber(object: Record<string, unknown>, key: string): number {
  const value = object[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new SafeNotificationError(`Invalid notification payload: ${key}.`);
  }
  return value;
}

function parseFulfillmentType(value: unknown): FulfillmentType {
  if (value === FulfillmentType.DELIVERY || value === FulfillmentType.PICKUP) {
    return value;
  }
  throw new SafeNotificationError(
    "Invalid notification payload: fulfillmentType.",
  );
}

function parseOrderStatus(value: unknown): OrderStatus {
  switch (value) {
    case OrderStatus.PENDING:
    case OrderStatus.CONFIRMED:
    case OrderStatus.PREPARING:
    case OrderStatus.READY_FOR_PICKUP:
    case OrderStatus.OUT_FOR_DELIVERY:
    case OrderStatus.COMPLETED:
    case OrderStatus.CANCELLED:
      return value;
    default:
      throw new SafeNotificationError(
        "Invalid notification payload: order status.",
      );
  }
}

function parseFulfillmentSlot(value: unknown) {
  const slot = readObject(value, "fulfillmentSlot");
  return {
    label: readString(slot, "label"),
    startTime: readString(slot, "startTime"),
    endTime: readString(slot, "endTime"),
  };
}

function parseDelivery(value: unknown) {
  if (value === null) return null;
  const delivery = readObject(value, "delivery");
  return {
    addressLine1: readNullableString(delivery, "addressLine1"),
    addressLine2: readNullableString(delivery, "addressLine2"),
    city: readNullableString(delivery, "city"),
    state: readNullableString(delivery, "state"),
    postcode: readNullableString(delivery, "postcode"),
  };
}

function parseConfirmationPickup(value: unknown) {
  if (value === null) return null;
  const pickup = readObject(value, "pickup");
  return {
    id: readString(pickup, "id"),
    name: readString(pickup, "name"),
    addressLine1: readNullableString(pickup, "addressLine1"),
    addressLine2: readNullableString(pickup, "addressLine2"),
    city: readString(pickup, "city"),
    state: readString(pickup, "state"),
    postcode: readNullableString(pickup, "postcode"),
    instructions: readNullableString(pickup, "instructions"),
  };
}

function parseStatusPickup(value: unknown) {
  if (value === null) return null;
  const pickup = readObject(value, "pickup");
  return {
    name: readString(pickup, "name"),
    addressLine1: readNullableString(pickup, "addressLine1"),
    addressLine2: readNullableString(pickup, "addressLine2"),
    city: readString(pickup, "city"),
    state: readString(pickup, "state"),
    postcode: readNullableString(pickup, "postcode"),
    instructions: readNullableString(pickup, "instructions"),
  };
}

function parseOrderConfirmationPayload(
  value: Prisma.JsonValue,
): OrderConfirmationPayload {
  const payload = readObject(value, "root");
  const rawItems = payload.items;
  if (!Array.isArray(rawItems)) {
    throw new SafeNotificationError("Invalid notification payload: items.");
  }

  return {
    customerName: readString(payload, "customerName"),
    orderNumber: readString(payload, "orderNumber"),
    fulfillmentType: parseFulfillmentType(payload.fulfillmentType),
    scheduledFor: readNullableString(payload, "scheduledFor"),
    fulfillmentSlot: parseFulfillmentSlot(payload.fulfillmentSlot),
    delivery: parseDelivery(payload.delivery),
    pickup: parseConfirmationPickup(payload.pickup),
    items: rawItems.map((value: unknown) => {
      const item = readObject(value, "item");
      return {
        productName: readString(item, "productName"),
        variantName: readString(item, "variantName"),
        unit: readString(item, "unit"),
        quantity: readNumber(item, "quantity"),
        unitPricePaise: readNumber(item, "unitPricePaise"),
        lineTotalPaise: readNumber(item, "lineTotalPaise"),
      };
    }),
    subtotalPaise: readNumber(payload, "subtotalPaise"),
    deliveryFeePaise: readNumber(payload, "deliveryFeePaise"),
    discountPaise: readNumber(payload, "discountPaise"),
    totalPaise: readNumber(payload, "totalPaise"),
  };
}

function parseOrderStatusUpdatePayload(
  value: Prisma.JsonValue,
): OrderStatusUpdatePayload {
  const payload = readObject(value, "root");
  return {
    customerName: readString(payload, "customerName"),
    orderNumber: readString(payload, "orderNumber"),
    previousStatus: parseOrderStatus(payload.previousStatus),
    newStatus: parseOrderStatus(payload.newStatus),
    fulfillmentType: parseFulfillmentType(payload.fulfillmentType),
    scheduledFor: readNullableString(payload, "scheduledFor"),
    fulfillmentSlot:
      payload.fulfillmentSlot === null
        ? null
        : parseFulfillmentSlot(payload.fulfillmentSlot),
    delivery: parseDelivery(payload.delivery),
    pickup: parseStatusPickup(payload.pickup),
  };
}

function getSafeErrorMessage(error: unknown): string {
  if (error instanceof SafeEmailProviderError) {
    return SAFE_EMAIL_PROVIDER_ERROR_MESSAGE;
  }

  const message =
    error instanceof SafeNotificationError
      ? error.message
      : "Email notification processing failed.";
  return message.slice(0, MAX_ERROR_LENGTH);
}

function getRetryDelayMs(attempts: number): number {
  const exponent = Math.max(0, Math.min(attempts - 1, 20));
  return Math.min(
    BASE_RETRY_DELAY_MS * 2 ** exponent,
    MAX_RETRY_DELAY_MS,
  );
}

async function sendWithTimeout(
  provider: ReturnType<typeof getEmailProvider>,
  message: Parameters<ReturnType<typeof getEmailProvider>["send"]>[0],
) {
  let timeout: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      provider.send(message),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Email provider request timed out.")),
          PROVIDER_SEND_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function markFailedOrRetry(
  notificationId: string,
  workerId: string,
  attempts: number,
  maxAttempts: number,
  error: unknown,
): Promise<"retrying" | "failed" | "lost"> {
  const now = new Date();
  const terminal =
    error instanceof SafeNotificationError || attempts >= maxAttempts;
  const result = await prisma.emailNotification.updateMany({
    where: {
      id: notificationId,
      status: EmailNotificationStatus.PROCESSING,
      processedBy: workerId,
      processingLeaseUntil: { gt: now },
    },
    data: {
      status: terminal
        ? EmailNotificationStatus.FAILED
        : EmailNotificationStatus.PENDING,
      ...(!terminal && {
        nextAttemptAt: new Date(now.getTime() + getRetryDelayMs(attempts)),
      }),
      lastError: getSafeErrorMessage(error),
      processingStartedAt: null,
      processingLeaseUntil: null,
      processedBy: null,
    },
  });

  if (result.count !== 1) return "lost";
  return terminal ? "failed" : "retrying";
}

async function markExhaustedCandidate(
  candidate: NotificationCandidate,
  now: Date,
): Promise<boolean> {
  const result = await prisma.emailNotification.updateMany({
    where: {
      id: candidate.id,
      attempts: { gte: candidate.maxAttempts },
      OR: [
        {
          status: EmailNotificationStatus.PENDING,
          nextAttemptAt: { lte: now },
        },
        {
          status: EmailNotificationStatus.PROCESSING,
          processingLeaseUntil: { lte: now },
        },
      ],
    },
    data: {
      status: EmailNotificationStatus.FAILED,
      lastError: "Notification retry limit reached before processing.",
      processingStartedAt: null,
      processingLeaseUntil: null,
      processedBy: null,
    },
  });
  return result.count === 1;
}

async function processClaimedNotification(
  notificationId: string,
  workerId: string,
  attempts: number,
  maxAttempts: number,
  provider: EmailProvider,
): Promise<"sent" | "retrying" | "failed" | "lost"> {
  try {
    const notification = await prisma.emailNotification.findUnique({
      where: { id: notificationId },
      select: {
        eventKey: true,
        type: true,
        toEmail: true,
        subject: true,
        payload: true,
        order: { select: { orderNumber: true } },
      },
    });

    if (!notification) {
      throw new SafeNotificationError("Notification record is missing.");
    }

    let rendered: { subject: string; html: string; text: string };
    if (notification.type === EmailNotificationType.ORDER_CREATED) {
      const payload = parseOrderConfirmationPayload(notification.payload);
      if (payload.orderNumber !== notification.order.orderNumber) {
        throw new SafeNotificationError(
          "Notification order details do not match.",
        );
      }
      rendered = renderOrderConfirmation(payload);
    } else if (
      notification.type === EmailNotificationType.ORDER_STATUS_CHANGED
    ) {
      const payload = parseOrderStatusUpdatePayload(notification.payload);
      if (payload.orderNumber !== notification.order.orderNumber) {
        throw new SafeNotificationError(
          "Notification order details do not match.",
        );
      }
      rendered = renderOrderStatusUpdate(payload);
    } else {
      throw new SafeNotificationError("Notification type is not supported.");
    }

    const message = {
      to: notification.toEmail,
      subject: rendered.subject || notification.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey: notification.eventKey,
    };
    const sendStartedAt = new Date();
    const renewed = await prisma.emailNotification.updateMany({
      where: {
        id: notificationId,
        status: EmailNotificationStatus.PROCESSING,
        processedBy: workerId,
        processingLeaseUntil: { gt: sendStartedAt },
      },
      data: {
        processingLeaseUntil: new Date(
          sendStartedAt.getTime() + LEASE_DURATION_MS,
        ),
      },
    });

    if (renewed.count !== 1) return "lost";

    // This reduces overlap, but cannot ensure exactly-once delivery if the provider call outlives the lease.
    const providerResult = await sendWithTimeout(provider, message);

    const completedAt = new Date();
    const sent = await prisma.emailNotification.updateMany({
      where: {
        id: notificationId,
        status: EmailNotificationStatus.PROCESSING,
        processedBy: workerId,
        processingLeaseUntil: { gt: completedAt },
      },
      data: {
        status: EmailNotificationStatus.SENT,
        providerName: providerResult.providerName,
        providerMessageId: providerResult.messageId,
        sentAt: new Date(),
        lastError: null,
        processingStartedAt: null,
        processingLeaseUntil: null,
        processedBy: null,
      },
    });

    return sent.count === 1 ? "sent" : "lost";
  } catch (error) {
    return markFailedOrRetry(
      notificationId,
      workerId,
      attempts,
      maxAttempts,
      error,
    );
  }
}

export async function processEmailNotifications(): Promise<WorkerResult> {
  const provider = getEmailProvider();
  const result: WorkerResult = {
    claimed: 0,
    sent: 0,
    retrying: 0,
    failed: 0,
    lostClaims: 0,
  };
  const now = new Date();
  const workerId = randomUUID();
  const candidates = await prisma.emailNotification.findMany({
    where: {
      OR: [
        {
          status: EmailNotificationStatus.PENDING,
          nextAttemptAt: { lte: now },
        },
        {
          status: EmailNotificationStatus.PROCESSING,
          processingLeaseUntil: { lte: now },
        },
      ],
    },
    select: {
      id: true,
      status: true,
      attempts: true,
      maxAttempts: true,
    },
    orderBy: { nextAttemptAt: "asc" },
    take: BATCH_SIZE,
  });

  for (const candidate of candidates) {
    const claimTime = new Date();

    if (candidate.attempts >= candidate.maxAttempts) {
      const markedFailed = await markExhaustedCandidate(candidate, claimTime);
      if (markedFailed) result.failed += 1;
      else result.lostClaims += 1;
      continue;
    }

    const claimed = await prisma.emailNotification.updateMany({
      where: {
        id: candidate.id,
        attempts: { lt: candidate.maxAttempts },
        OR: [
          {
            status: EmailNotificationStatus.PENDING,
            nextAttemptAt: { lte: claimTime },
          },
          {
            status: EmailNotificationStatus.PROCESSING,
            processingLeaseUntil: { lte: claimTime },
          },
        ],
      },
      data: {
        status: EmailNotificationStatus.PROCESSING,
        processingStartedAt: claimTime,
        processingLeaseUntil: new Date(
          claimTime.getTime() + LEASE_DURATION_MS,
        ),
        processedBy: workerId,
        attempts: { increment: 1 },
      },
    });

    if (claimed.count !== 1) {
      result.lostClaims += 1;
      continue;
    }

    result.claimed += 1;
    const processingResult = await processClaimedNotification(
      candidate.id,
      workerId,
      candidate.attempts + 1,
      candidate.maxAttempts,
      provider,
    );
    result[processingResult === "lost" ? "lostClaims" : processingResult] += 1;
  }

  return result;
}
