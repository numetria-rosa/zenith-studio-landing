-- CreateTable
CREATE TABLE "ZeenBusinessRequest" (
    "id" TEXT NOT NULL,
    "agencyName" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "website" TEXT NOT NULL DEFAULT '',
    "teamSize" TEXT NOT NULL,
    "trips" TEXT NOT NULL,
    "whatsapp" TEXT NOT NULL,
    "billing" TEXT NOT NULL,
    "contact" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ZeenBusinessRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ZeenBusinessRequest_createdAt_idx" ON "ZeenBusinessRequest"("createdAt");
