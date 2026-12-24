import "server-only";

type FulfillmentType = "DELIVERY" | "PICKUP";
type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PREPARING"
  | "READY_FOR_PICKUP"
  | "OUT_FOR_DELIVERY"
  | "COMPLETED"
  | "CANCELLED";

interface FulfillmentSlotPayload {
  label: string;
  startTime: string;
  endTime: string;
}

interface DeliveryPayload {
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postcode: string | null;
}

interface PickupPayload {
  name: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string;
  state: string;
  postcode: string | null;
  instructions: string | null;
}

export interface OrderStatusUpdatePayload {
  customerName: string;
  orderNumber: string;
  previousStatus: OrderStatus;
  newStatus: OrderStatus;
  fulfillmentType: FulfillmentType;
  scheduledFor: string | null;
  fulfillmentSlot: FulfillmentSlotPayload | null;
  delivery: DeliveryPayload | null;
  pickup: PickupPayload | null;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

function formatScheduledFor(value: string | null): string | null {
  if (!value) return null;

  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function formatStatus(status: OrderStatus): string {
  return status
    .split("_")
    .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
    .join(" ");
}

function getFulfillmentDetails(payload: OrderStatusUpdatePayload): string[] {
  const details: Array<string | null> = [];

  if (payload.fulfillmentType === "DELIVERY" && payload.delivery) {
    details.push(
      payload.delivery.addressLine1,
      payload.delivery.addressLine2,
      payload.delivery.city,
      payload.delivery.state,
      payload.delivery.postcode,
    );
  } else if (payload.fulfillmentType === "PICKUP" && payload.pickup) {
    details.push(
      payload.pickup.name,
      payload.pickup.addressLine1,
      payload.pickup.addressLine2,
      payload.pickup.city,
      payload.pickup.state,
      payload.pickup.postcode,
      payload.pickup.instructions,
    );
  }

  return details.filter((value): value is string => Boolean(value));
}

export function renderOrderStatusUpdate(
  payload: OrderStatusUpdatePayload,
): RenderedEmail {
  const fulfillmentLabel =
    payload.fulfillmentType === "DELIVERY" ? "Delivery" : "Pickup";
  const previousStatus = formatStatus(payload.previousStatus);
  const newStatus = formatStatus(payload.newStatus);
  const scheduledFor = formatScheduledFor(payload.scheduledFor);
  const fulfillmentDetails = getFulfillmentDetails(payload);
  const subject = `Order update - ${payload.orderNumber}`;

  const scheduleHtml = [
    scheduledFor
      ? `<strong>Scheduled:</strong> ${escapeHtml(scheduledFor)}`
      : "",
    payload.fulfillmentSlot
      ? `<strong>Slot:</strong> ${escapeHtml(payload.fulfillmentSlot.label)} (${escapeHtml(payload.fulfillmentSlot.startTime)}–${escapeHtml(payload.fulfillmentSlot.endTime)})`
      : "",
  ]
    .filter(Boolean)
    .join("<br>");
  const scheduleBlockHtml = scheduleHtml ? `<p>${scheduleHtml}</p>` : "";
  const fulfillmentHtml = fulfillmentDetails.length
    ? `<p><strong>${fulfillmentLabel} details:</strong><br>${fulfillmentDetails.map(escapeHtml).join("<br>")}</p>`
    : "";

  const text = [
    "Bake and Bloom By Joe",
    "Order status update",
    "",
    `Hello ${payload.customerName},`,
    `Order: ${payload.orderNumber}`,
    `Status: ${previousStatus} → ${newStatus}`,
    `Fulfilment: ${fulfillmentLabel}`,
    ...(scheduledFor ? [`Scheduled: ${scheduledFor}`] : []),
    ...(payload.fulfillmentSlot
      ? [
          `Slot: ${payload.fulfillmentSlot.label} (${payload.fulfillmentSlot.startTime}-${payload.fulfillmentSlot.endTime})`,
        ]
      : []),
    ...(fulfillmentDetails.length
      ? [`${fulfillmentLabel} details:`, ...fulfillmentDetails]
      : []),
    "",
    "Freshly baked with care · Coimbatore",
  ].join("\n");

  const html = `
    <div style="margin:0;padding:24px;background-color:#f6f0e6;color:#49382d;font-family:Arial,sans-serif;">
      <div style="max-width:600px;margin:0 auto;padding:24px;background-color:#ffffff;border:1px solid #e5d8c7;">
        <p style="margin-top:0;color:#68765a;font-size:13px;letter-spacing:1px;">BAKE AND BLOOM BY JOE</p>
        <h1 style="font-family:Georgia,serif;color:#49382d;">Order status update</h1>
        <p>Hello ${escapeHtml(payload.customerName)},</p>
        <p>Order <strong>${escapeHtml(payload.orderNumber)}</strong> status changed from <strong>${escapeHtml(previousStatus)}</strong> to <strong>${escapeHtml(newStatus)}</strong>.</p>
        <p><strong>Fulfilment:</strong> ${fulfillmentLabel}</p>
        ${scheduleBlockHtml}
        ${fulfillmentHtml}
        <p style="margin-bottom:0;color:#68765a;">Freshly baked with care · Coimbatore</p>
      </div>
    </div>`;

  return { subject, html, text };
}
