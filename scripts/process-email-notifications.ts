import { processEmailNotifications } from "@/lib/email/process-email-notifications";
import { prisma } from "@/lib/prisma";

async function main(): Promise<void> {
  let exitCode = 0;

  try {
    const result = await processEmailNotifications();
    console.info(
      [
        "Email notification processing complete:",
        `claimed=${result.claimed}`,
        `sent=${result.sent}`,
        `retrying=${result.retrying}`,
        `failed=${result.failed}`,
        `lostClaims=${result.lostClaims}`,
      ].join(" "),
    );
    if (result.failed > 0) {
      console.error(
        `Email notification processing completed with ${result.failed} terminal failure(s).`,
      );
      exitCode = 1;
    }
  } catch {
    console.error("Email notification processing failed.");
    exitCode = 1;
  } finally {
    try {
      await prisma.$disconnect();
    } catch {
      console.error("Prisma disconnect failed.");
      exitCode = 1;
    }
  }

  process.exitCode = exitCode;
}

void main();
