import type { SessionUser } from "@/lib/auth/session";
import { getPrisma, isDatabaseConfigured } from "@/lib/db/prisma";
import {
  auditActionSchema,
  type AuditAction,
  type AuditCategory,
} from "@/types/audit";

export type AuditLogInput = {
  user: SessionUser;
  action: AuditAction;
  target: string;
  targetName?: string;
  success: boolean;
  message?: string;
};

export async function writeAuditLog(entry: AuditLogInput): Promise<void> {
  if (!isDatabaseConfigured()) {
    console.warn(
      `[audit] ${entry.action} on ${entry.target} by ${entry.user.username} (database unavailable)`
    );
    return;
  }

  const prisma = getPrisma();
  if (!prisma) return;

  try {
    await prisma.auditLog.create({
      data: {
        userId: entry.user.userId,
        username: entry.user.username,
        action: entry.action,
        target: entry.target,
        targetName: entry.targetName,
        success: entry.success,
        message: entry.message,
      },
    });
  } catch (error) {
    console.error(
      "[audit] Failed to write audit log:",
      error instanceof Error ? error.message : error
    );
  }
}

type AuditLogRow = {
  id: string;
  timestamp: Date;
  userId: string;
  username: string;
  action: string;
  target: string;
  targetName: string | null;
  success: boolean;
  message: string | null;
};

function toAuditEntry(log: AuditLogRow) {
  const parsedAction = auditActionSchema.safeParse(log.action);
  if (!parsedAction.success) {
    return null;
  }

  return {
    id: log.id,
    timestamp: log.timestamp.toISOString(),
    userId: log.userId,
    username: log.username,
    action: parsedAction.data,
    target: log.target,
    targetName: log.targetName,
    success: log.success,
    message: log.message,
  };
}

function isEntry<T>(entry: T | null): entry is T {
  return entry !== null;
}

export type AuditLogQuery = {
  page: number;
  pageSize: number;
  q?: string;
  category?: AuditCategory;
  status?: "success" | "failed";
  sort?: "asc" | "desc";
};

export async function queryAuditLogs(query: AuditLogQuery) {
  if (!isDatabaseConfigured()) {
    return { logs: [], total: 0 };
  }

  const prisma = getPrisma();
  if (!prisma) return { logs: [], total: 0 };

  const q = query.q?.trim();
  const where = {
    ...(query.category ? { action: { startsWith: `${query.category}.` } } : {}),
    ...(query.status ? { success: query.status === "success" } : {}),
    ...(q
      ? {
          OR: [
            { username: { contains: q, mode: "insensitive" as const } },
            { target: { contains: q, mode: "insensitive" as const } },
            { targetName: { contains: q, mode: "insensitive" as const } },
            { message: { contains: q, mode: "insensitive" as const } },
            { action: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { timestamp: query.sort ?? "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.auditLog.count({ where }),
  ]);

  return { logs: rows.map(toAuditEntry).filter(isEntry), total };
}
