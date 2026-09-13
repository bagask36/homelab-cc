-- CreateEnum
CREATE TYPE "BackupType" AS ENUM ('DATABASE', 'FILES', 'FULL');

-- CreateEnum
CREATE TYPE "DatabaseType" AS ENUM ('POSTGRES', 'MYSQL', 'MONGODB', 'SQLITE', 'NONE');

-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCESS', 'FAILED');

-- CreateTable
CREATE TABLE "BackupJob" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "containerId" TEXT,
    "containerName" TEXT NOT NULL,
    "backupType" "BackupType" NOT NULL DEFAULT 'FULL',
    "databaseType" "DatabaseType" NOT NULL DEFAULT 'NONE',
    "dbContainerId" TEXT,
    "dbContainerName" TEXT,
    "dbUser" TEXT,
    "dbName" TEXT,
    "dbPassword" TEXT,
    "filePath" TEXT,
    "cronSchedule" TEXT NOT NULL DEFAULT '0 2 * * *',
    "retentionDays" INTEGER NOT NULL DEFAULT 7,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMPTZ(3),
    "lastStatus" "BackupStatus",
    "nextRunAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BackupJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BackupHistory" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "status" "BackupStatus" NOT NULL DEFAULT 'PENDING',
    "fileName" TEXT,
    "filePath" TEXT,
    "fileSizeBytes" DOUBLE PRECISION,
    "durationMs" INTEGER,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "BackupHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BackupJob_enabled_idx" ON "BackupJob"("enabled");

-- CreateIndex
CREATE INDEX "BackupHistory_jobId_idx" ON "BackupHistory"("jobId");

-- CreateIndex
CREATE INDEX "BackupHistory_startedAt_idx" ON "BackupHistory"("startedAt" DESC);

-- AddForeignKey
ALTER TABLE "BackupHistory" ADD CONSTRAINT "BackupHistory_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "BackupJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
