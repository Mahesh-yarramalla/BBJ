-- CreateTable
CREATE TABLE "OrderTrackingAttempt" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderTrackingAttempt_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "OrderTrackingAttempt_expiresAt_idx" ON "OrderTrackingAttempt"("expiresAt");
