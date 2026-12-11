-- CreateEnum
CREATE TYPE "OffsiteTargetType" AS ENUM ('S3', 'LOCAL');

-- CreateEnum
CREATE TYPE "OffsiteUploadStatus" AS ENUM ('PENDING', 'UPLOADING', 'SUCCESS', 'FAILED');

-- CreateTable
CREATE TABLE "OffsiteTarget" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "OffsiteTargetType" NOT NULL,
    "config" JSONB NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "retentionDays" INTEGER,
    "lastError" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "OffsiteTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BackupUpload" (
    "id" TEXT NOT NULL,
    "historyId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "status" "OffsiteUploadStatus" NOT NULL DEFAULT 'PENDING',
    "remoteKey" TEXT,
    "sizeBytes" DOUBLE PRECISION,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "BackupUpload_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BackupUpload_targetId_status_idx" ON "BackupUpload"("targetId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "BackupUpload_historyId_targetId_key" ON "BackupUpload"("historyId", "targetId");

-- AddForeignKey
ALTER TABLE "BackupUpload" ADD CONSTRAINT "BackupUpload_historyId_fkey" FOREIGN KEY ("historyId") REFERENCES "BackupHistory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BackupUpload" ADD CONSTRAINT "BackupUpload_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "OffsiteTarget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

