
import { NextRequest, NextResponse } from "next/server";
import { destroyAdminSession } from "@/lib/admin-auth";

export const runtime = "nodejs";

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

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  }

  try {
    await destroyAdminSession();
    return NextResponse.json({ success: true });
  } catch {
    // The cookie is cleared by destroyAdminSession's finally block.
    // Report failure because database revocation could not be confirmed.
    return NextResponse.json(
      { error: "Logout could not be completed. Please try again." },
      { status: 503 },
    );
  }
}
