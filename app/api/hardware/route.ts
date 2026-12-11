import { NextResponse } from "next/server";

import { getHardwareHealth } from "@/lib/monitoring/hardware";
import { hardwareResponseSchema } from "@/types/hardware";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const hardware = hardwareResponseSchema.parse(await getHardwareHealth());
    return NextResponse.json(hardware);
  } catch (error) {
    return NextResponse.json(
      {
        status: "unavailable",
        timestamp: new Date().toISOString(),
        errors: [
          error instanceof Error
            ? error.message
            : "Hardware health unavailable",
        ],
      },
      { status: 503 }
    );
  }
}
