import fs from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";

import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { getPrisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ historyId: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) {
    return session;
  }

  const { historyId } = await context.params;

  const prisma = getPrisma();
  if (!prisma) {
    return NextResponse.json(
      { status: "unavailable", errors: ["Database not configured"] },
      { status: 503 }
    );
  }

  try {
    const history = await prisma.backupHistory.findUnique({
      where: { id: historyId },
    });

    if (!history || !history.filePath) {
      return NextResponse.json(
        { status: "unavailable", errors: ["Backup record not found"] },
        { status: 404 }
      );
    }

    try {
      const fileStat = await stat(history.filePath);
      const nodeStream = fs.createReadStream(history.filePath);
      // Convert node stream to web readable stream for NextResponse
      const webStream = Readable.toWeb(nodeStream) as ReadableStream;

      const fileName = history.fileName || "backup.tar.gz";

      return new NextResponse(webStream, {
        status: 200,
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Disposition": `attachment; filename="${encodeURIComponent(
            fileName
          )}"`,
          "Content-Length": String(fileStat.size),
        },
      });
    } catch {
      return NextResponse.json(
        {
          status: "unavailable",
          errors: ["Backup file does not exist on disk (may have expired)"],
        },
        { status: 404 }
      );
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to download backup file";
    return NextResponse.json(
      { status: "unavailable", errors: [message] },
      { status: 500 }
    );
  }
}
