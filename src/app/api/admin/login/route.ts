
import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  createAdminSession,
  verifyAdminPassword,
} from "@/lib/admin-auth";

export const runtime = "nodejs";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function getRateLimitKey(windowStart: number): string {
  const secret = process.env.AUTH_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("Authentication configuration is invalid.");
  }

  // Development-only shared identifier.
  // Never trust arbitrary forwarding headers.
  const clientKey = "local-development";

  return createHmac("sha256", secret)
    .update(`${clientKey}:${windowStart}`)
    .digest("hex");
}

function hasSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");

  if (!origin || !host) return false;

  try {
    const originUrl = new URL(origin);

    return (
      (originUrl.protocol === "http:" ||
        originUrl.protocol === "https:") &&
      originUrl.host === host
    );
  } catch {
    return false;
  }
}

function unavailableResponse() {
  return NextResponse.json(
    { error: "Authentication is temporarily unavailable." },
    { status: 503 },
  );
}

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request." },
      { status: 400 },
    );
  }

  const password =
    typeof body === "object" &&
    body !== null &&
    "password" in body &&
    typeof body.password === "string"
      ? body.password
      : "";

  if (!password || password.length > 1024) {
    return NextResponse.json(
      { error: "Enter a valid password." },
      { status: 400 },
    );
  }

  const now = Date.now();
  const windowStart = Math.floor(now / WINDOW_MS) * WINDOW_MS;
  const windowEnd = new Date(windowStart + WINDOW_MS);

  let key: string;

  try {
    key = getRateLimitKey(windowStart);

    // Remove expired buckets opportunistically.
    // This cleanup is best-effort and must not block login.
    void prisma.adminLoginAttempt
      .deleteMany({
        where: { expiresAt: { lte: new Date(now) } },
      })
      .catch(() => undefined);

    // Atomic insert/increment prevents concurrent counter races.
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "AdminLoginAttempt"
        ("key", "count", "expiresAt", "updatedAt")
      VALUES
        (${key}, 1, ${windowEnd}, CURRENT_TIMESTAMP)
      ON CONFLICT ("key")
      DO UPDATE SET
        "count" = "AdminLoginAttempt"."count" + 1,
        "updatedAt" = CURRENT_TIMESTAMP
      RETURNING "count"
    `;

    const attempts = rows[0]?.count;

    if (typeof attempts !== "number") {
      throw new Error("Rate limit counter could not be read.");
    }

    // Count each validly-shaped login submission.
    // The first five are eligible for password verification.
    if (attempts > MAX_ATTEMPTS) {
      const retryAfter = Math.max(
        1,
        Math.ceil((windowEnd.getTime() - Date.now()) / 1000),
      );

      return NextResponse.json(
        { error: "Too many login attempts. Try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(retryAfter) },
        },
      );
    }
  } catch {
    return unavailableResponse();
  }

  let valid: boolean;

  try {
    valid = await verifyAdminPassword(password);
  } catch {
    return unavailableResponse();
  }

  if (!valid) {
    return NextResponse.json(
      { error: "Invalid password." },
      { status: 401 },
    );
  }

  try {
    await createAdminSession();
  } catch {
    return unavailableResponse();
  }

  return NextResponse.json({ success: true });
}
