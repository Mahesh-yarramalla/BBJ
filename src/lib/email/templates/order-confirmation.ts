import "server-only";

type FulfillmentType = "DELIVERY" | "PICKUP";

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
  id: string;
  name: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string;
  state: string;
  postcode: string | null;
  instructions: string | null;
}

interface OrderItemPayload {
  productName: string;
  variantName: string;
  unit: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
}

export interface OrderConfirmationPayload {
  customerName: string;
  orderNumber: string;
  fulfillmentType: FulfillmentType;
  scheduledFor: string | null;
  fulfillmentSlot: FulfillmentSlotPayload;
  delivery: DeliveryPayload | null;
  pickup: PickupPayload | null;
  items: OrderItemPayload[];
  subtotalPaise: number;
  deliveryFeePaise: number;
  discountPaise: number;
  totalPaise: number;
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

function formatInr(amountPaise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(amountPaise / 100);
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

function getFulfillmentDetails(payload: OrderConfirmationPayload): string[] {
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

export function renderOrderConfirmation(
  payload: OrderConfirmationPayload,
): RenderedEmail {
  const fulfillmentLabel =
    payload.fulfillmentType === "DELIVERY" ? "Delivery" : "Pickup";
  const scheduledFor = formatScheduledFor(payload.scheduledFor);
  const fulfillmentDetails = getFulfillmentDetails(payload);
  const subject = `Order confirmation - ${payload.orderNumber}`;

  const itemRows = payload.items
    .map(
      (item) => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #e5d8c7;">
            ${escapeHtml(item.productName)} — ${escapeHtml(item.variantName)}
            <br><span style="color:#49382d;">${item.quantity} ${escapeHtml(item.unit)} × ${escapeHtml(formatInr(item.unitPricePaise))}</span>
          </td>
          <td style="padding:8px;text-align:right;border-bottom:1px solid #e5d8c7;">
            ${escapeHtml(formatInr(item.lineTotalPaise))}
          </td>
        </tr>`,
    )
    .join("");

  const slotDetails = [
    payload.fulfillmentSlot.label,
    `${payload.fulfillmentSlot.startTime}–${payload.fulfillmentSlot.endTime}`,
  ]
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim())
    .filter(Boolean);
  const scheduleHtml = [
    scheduledFor
      ? `<strong>Scheduled:</strong> ${escapeHtml(scheduledFor)}`
      : "",
    slotDetails.length
      ? `<strong>Slot:</strong> ${slotDetails.map(escapeHtml).join(" ")}`
      : "",
  ]
    .filter(Boolean)
    .join("<br>");
  const scheduleBlockHtml = scheduleHtml ? `<p>${scheduleHtml}</p>` : "";
  const fulfillmentHtml = fulfillmentDetails.length
    ? `<p><strong>${fulfillmentLabel} details:</strong><br>${fulfillmentDetails.map(escapeHtml).join("<br>")}</p>`
    : "";

  const textItems = payload.items
    .map(
      (item) =>
        `- ${item.productName} — ${item.variantName}: ${item.quantity} ${item.unit} × ${formatInr(item.unitPricePaise)} = ${formatInr(item.lineTotalPaise)}`,
    )
    .join("\n");
  const text = [
    "Bake and Bloom By Joe",
    "Order confirmation",
    "",
    `Hello ${payload.customerName},`,
    `Your order ${payload.orderNumber} has been recorded.`,
    `Fulfilment: ${fulfillmentLabel}`,
    ...(scheduledFor ? [`Scheduled: ${scheduledFor}`] : []),
    ...(slotDetails.length
      ? [
          `Slot: ${slotDetails
            .map((value) => value.replace("–", "-"))
            .join(" ")}`,
        ]
      : []),
    ...(fulfillmentDetails.length
      ? [`${fulfillmentLabel} details:`, ...fulfillmentDetails]
      : []),
    "",
    "Items:",
    textItems,
    "",
    `Subtotal: ${formatInr(payload.subtotalPaise)}`,
    `Delivery fee: ${formatInr(payload.deliveryFeePaise)}`,
    `Discount: ${formatInr(payload.discountPaise)}`,
    `Total: ${formatInr(payload.totalPaise)}`,
    "",
    "Freshly baked with care · Coimbatore",
  ].join("\n");

  const html = `
    <div style="margin:0;padding:24px;background-color:#f6f0e6;color:#49382d;font-family:Arial,sans-serif;">
      <div style="max-width:600px;margin:0 auto;padding:24px;background-color:#ffffff;border:1px solid #e5d8c7;">
        <p style="margin-top:0;color:#68765a;font-size:13px;letter-spacing:1px;">BAKE AND BLOOM BY JOE</p>
        <h1 style="font-family:Georgia,serif;color:#49382d;">Order confirmation</h1>
        <p>Hello ${escapeHtml(payload.customerName)},</p>
        <p>Your order <strong>${escapeHtml(payload.orderNumber)}</strong> has been recorded.</p>
        <p><strong>Fulfilment:</strong> ${fulfillmentLabel}</p>
        ${scheduleBlockHtml}
        ${fulfillmentHtml}
        <h2 style="font-family:Georgia,serif;color:#68765a;">Order details</h2>
        <table style="width:100%;border-collapse:collapse;">
          <tbody>${itemRows}</tbody>
        </table>
        <table style="width:100%;margin-top:16px;border-collapse:collapse;">
          <tbody>
            <tr><td style="padding:4px 0;">Subtotal</td><td style="padding:4px 0;text-align:right;">${escapeHtml(formatInr(payload.subtotalPaise))}</td></tr>
            <tr><td style="padding:4px 0;">Delivery fee</td><td style="padding:4px 0;text-align:right;">${escapeHtml(formatInr(payload.deliveryFeePaise))}</td></tr>
            <tr><td style="padding:4px 0;">Discount</td><td style="padding:4px 0;text-align:right;">${escapeHtml(formatInr(payload.discountPaise))}</td></tr>
            <tr><td style="padding:8px 0;border-top:1px solid #e5d8c7;"><strong>Total</strong></td><td style="padding:8px 0;border-top:1px solid #e5d8c7;text-align:right;"><strong>${escapeHtml(formatInr(payload.totalPaise))}</strong></td></tr>
          </tbody>
        </table>
        <p style="margin-bottom:0;color:#68765a;">Freshly baked with care · Coimbatore</p>
      </div>
    </div>`;

  return { subject, html, text };
}
