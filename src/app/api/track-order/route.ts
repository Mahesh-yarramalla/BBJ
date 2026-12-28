import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkOrderTrackingRateLimit } from "@/lib/order-tracking-rate-limit";

export const dynamic = "force-dynamic";

function getClientIp(request: NextRequest): string {
  // Use the first forwarded IP when running behind a trusted reverse proxy.
  const forwardedFor = request.headers.get("x-forwarded-for");

  if (forwardedFor) {
    const ip = forwardedFor.split(",")[0]?.trim();
    if (ip) return ip;
  }

  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);

    if (ip === "unknown") {
      return NextResponse.json(
        { error: "Unable to process your request. Please try again later." },
        { status: 429, headers: { "Cache-Control": "no-store" } },
      );
    }

    const allowed = await checkOrderTrackingRateLimit(ip);

    if (!allowed) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again in 15 minutes." },
        { status: 429, headers: { "Cache-Control": "no-store" } },
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request. Please check your details and try again." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Invalid request. Please try again." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const requestBody = body as Record<string, unknown>;

    const orderNumber =
      typeof requestBody.orderNumber === "string"
        ? requestBody.orderNumber.trim()
        : "";

    const email =
      typeof requestBody.email === "string"
        ? requestBody.email.trim().toLowerCase()
        : "";

    if (
      !orderNumber ||
      orderNumber.length > 100 ||
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return NextResponse.json(
        { error: "Enter a valid order number and email address." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const order = await prisma.order.findFirst({
      where: {
        orderNumber,
        customerEmail: {
          equals: email,
          mode: "insensitive",
        },
      },
      select: {
        orderNumber: true,
        status: true,
        fulfillmentType: true,
        scheduledFor: true,
        totalPaise: true,
        items: {
          select: {
            productName: true,
            variantName: true,
            quantity: true,
            unit: true,
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: "We couldn't find an order matching those details." },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      { order },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Order tracking error:", error);

    return NextResponse.json(
      { error: "Something went wrong. Please try again later." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
