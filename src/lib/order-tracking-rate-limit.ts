import { createHash, randomInt } from "node:crypto";
import { prisma } from "@/lib/prisma";

const MAX_ATTEMPTS = 10;
const CLEANUP_CHANCE = 0.02;

export async function checkOrderTrackingRateLimit(
  clientIp: string,
): Promise<boolean> {
  const key = createHash("sha256").update(clientIp).digest("hex");

  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "OrderTrackingAttempt" ("key", "count", "expiresAt", "updatedAt")
    VALUES (
      ${key},
      1,
      NOW() + INTERVAL '15 minutes',
      NOW()
    )
    ON CONFLICT ("key")
    DO UPDATE SET
      "count" = CASE
        WHEN "OrderTrackingAttempt"."expiresAt" <= NOW() THEN 1
        ELSE "OrderTrackingAttempt"."count" + 1
      END,
      "expiresAt" = CASE
        WHEN "OrderTrackingAttempt"."expiresAt" <= NOW()
          THEN NOW() + INTERVAL '15 minutes'
        ELSE "OrderTrackingAttempt"."expiresAt"
      END,
      "updatedAt" = NOW()
    RETURNING "count"
  `;

  // Occasionally remove expired tracking attempts.
  if (randomInt(100) < CLEANUP_CHANCE * 100) {
    await prisma.orderTrackingAttempt.deleteMany({
      where: {
        expiresAt: {
          lt: new Date(),
        },
      },
    });
  }

  return Number(rows[0]?.count ?? MAX_ATTEMPTS + 1) <= MAX_ATTEMPTS;
}
