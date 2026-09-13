import { NextResponse } from "next/server";

import { getStorageMetrics } from "@/lib/monitoring/storage";
import { volumeAdjustmentPlanSchema } from "@/types/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { filesystems } = await getStorageMetrics();

    // Check for LVM mapper devices
    const lvmFs = filesystems.filter((fs) => fs.fs.includes("/dev/mapper/"));
    const isLvm = lvmFs.length > 0;

    let volumeGroup = "ubuntu--vg";
    if (isLvm) {
      const match = lvmFs[0].fs.match(/\/dev\/mapper\/([^-]+--[^-]+)-/);
      if (match) {
        volumeGroup = match[1];
      }
    }

    const rootFs =
      filesystems.find((fs) => fs.mount === "/") ??
      filesystems.find((fs) => fs.fs.includes("ubuntu--lv"));

    const srvFs =
      filesystems.find((fs) => fs.mount === "/srv") ??
      filesystems.find((fs) => fs.fs.includes("srv"));

    const sourceVolume = srvFs
      ? {
          name: "srv",
          mount: srvFs.mount,
          fs: srvFs.fs,
          type: srvFs.type,
          size: srvFs.size,
          used: srvFs.used,
          available: srvFs.available,
        }
      : undefined;

    const targetVolume = rootFs
      ? {
          name: "ubuntu--lv",
          mount: rootFs.mount,
          fs: rootFs.fs,
          type: rootFs.type,
          size: rootFs.size,
          used: rootFs.used,
          available: rootFs.available,
        }
      : undefined;

    const defaultTransferGb = 100;
    const srvDevice = srvFs?.fs ?? `/dev/mapper/${volumeGroup}-srv`;
    const srvLv = `/dev/${volumeGroup.replace(/--/g, "-")}/srv`;
    const rootLv = `/dev/${volumeGroup.replace(/--/g, "-")}/ubuntu--lv`;

    const generatedCommands = [
      `# 1. Stop services using /srv (e.g. docker or database)`,
      `sudo systemctl stop docker 2>/dev/null || true`,
      `# 2. Unmount /srv`,
      `sudo umount ${srvFs?.mount ?? "/srv"}`,
      `# 3. Check filesystem integrity before shrinking`,
      `sudo e2fsck -f ${srvDevice}`,
      `# 4. Shrink ext4 filesystem (e.g. to 150G)`,
      `sudo resize2fs ${srvDevice} 150G`,
      `# 5. Shrink logical volume`,
      `sudo lvreduce -L 150G ${srvLv} -y`,
      `# 6. Remount /srv`,
      `sudo mount -a`,
      `# 7. Extend root logical volume to use newly freed space online`,
      `sudo lvextend -r -l +100%FREE ${rootLv}`,
      `# 8. Restart services`,
      `sudo systemctl start docker 2>/dev/null || true`,
    ];

    const script = `#!/bin/bash
set -euo pipefail

echo "=== Homelab LVM Volume Reallocation ==="
echo "This will safely reallocate space from ${sourceVolume?.mount ?? "/srv"} to ${targetVolume?.mount ?? "/"}."
echo "Source: ${srvDevice}"
echo "Target: ${rootLv}"
echo ""
read -p "Are you sure you want to proceed? (y/N): " confirm
if [[ "\$confirm" != "y" && "\$confirm" != "Y" ]]; then
  echo "Aborted."
  exit 1
fi

echo "[1/7] Stopping services..."
systemctl stop docker 2>/dev/null || true

echo "[2/7] Unmounting ${sourceVolume?.mount ?? "/srv"}..."
umount ${sourceVolume?.mount ?? "/srv"}

echo "[3/7] Checking filesystem..."
e2fsck -f ${srvDevice}

echo "[4/7] Resizing filesystem to 150G..."
resize2fs ${srvDevice} 150G

echo "[5/7] Reducing Logical Volume..."
lvreduce -L 150G ${srvLv} -y

echo "[6/7] Remounting..."
mount -a

echo "[7/7] Expanding root logical volume online..."
lvextend -r -l +100%FREE ${rootLv}

echo "Restarting services..."
systemctl start docker 2>/dev/null || true

echo "=== Volume reallocation completed successfully! ==="
df -h / ${sourceVolume?.mount ?? "/srv"}
`;

    const safetyNotes = [
      "Extending an ext4 volume (such as root /) is 100% online and safe without downtime.",
      "Shrinking ext4 requires unmounting the filesystem first. All services writing to that partition (Docker, DBs) must be temporarily stopped.",
      "Always run e2fsck -f before resize2fs to prevent filesystem corruption.",
      "Never reduce the LVM volume to a size smaller than the ext4 filesystem.",
    ];

    const dockerDataOption = {
      suggested: true,
      description:
        "Alternative: If Docker is consuming most of your root disk, you can move Docker's data directory to /srv without shrinking any LVM partitions!",
      steps: [
        "1. Stop Docker: sudo systemctl stop docker",
        "2. Copy existing data: sudo rsync -aP /var/lib/docker/ /srv/docker/",
        "3. Configure daemon: Add {\"data-root\": \"/srv/docker\"} to /etc/docker/daemon.json",
        "4. Start Docker: sudo systemctl start docker",
        "5. After verifying all containers run fine, remove old data: sudo rm -rf /var/lib/docker",
      ],
    };

    const response = volumeAdjustmentPlanSchema.parse({
      status: "ok",
      isLvm,
      volumeGroup,
      sourceVolume,
      targetVolume,
      generatedCommands,
      script,
      safetyNotes,
      dockerDataOption,
    });

    return NextResponse.json(response);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to generate volume adjustment plan";

    return NextResponse.json(
      {
        status: "unavailable",
        isLvm: false,
        errors: [message],
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      transferGb?: number;
      targetSrvSizeGb?: number;
    };

    const { filesystems } = await getStorageMetrics();
    const lvmFs = filesystems.filter((fs) => fs.fs.includes("/dev/mapper/"));
    let volumeGroup = "ubuntu--vg";
    if (lvmFs.length > 0) {
      const match = lvmFs[0].fs.match(/\/dev\/mapper\/([^-]+--[^-]+)-/);
      if (match) {
        volumeGroup = match[1];
      }
    }

    const srvFs = filesystems.find((fs) => fs.mount === "/srv");
    const srvDevice = srvFs?.fs ?? `/dev/mapper/${volumeGroup}-srv`;
    const srvLv = `/dev/${volumeGroup.replace(/--/g, "-")}/srv`;
    const rootLv = `/dev/${volumeGroup.replace(/--/g, "-")}/ubuntu--lv`;

    const targetSizeGb = body.targetSrvSizeGb || 100;

    const commands = [
      `sudo systemctl stop docker 2>/dev/null || true`,
      `sudo umount /srv`,
      `sudo e2fsck -f ${srvDevice}`,
      `sudo resize2fs ${srvDevice} ${targetSizeGb}G`,
      `sudo lvreduce -L ${targetSizeGb}G ${srvLv} -y`,
      `sudo mount -a`,
      `sudo lvextend -r -l +100%FREE ${rootLv}`,
      `sudo systemctl start docker 2>/dev/null || true`,
    ];

    const script = `#!/bin/bash
set -euo pipefail

echo "=== Homelab LVM Volume Reallocation ==="
echo "Resizing /srv to ${targetSizeGb}G and allocating remaining space to root /"
echo "Device: ${srvDevice}"
echo ""

read -p "Proceed with resizing? (y/N): " confirm
if [[ "\$confirm" != "y" && "\$confirm" != "Y" ]]; then
  echo "Aborted."
  exit 1
fi

systemctl stop docker 2>/dev/null || true
umount /srv
e2fsck -f ${srvDevice}
resize2fs ${srvDevice} ${targetSizeGb}G
lvreduce -L ${targetSizeGb}G ${srvLv} -y
mount -a
lvextend -r -l +100%FREE ${rootLv}
systemctl start docker 2>/dev/null || true

echo "Done! Current disk status:"
df -h / /srv
`;

    return NextResponse.json({
      status: "ok",
      targetSizeGb,
      commands,
      script,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to calculate reallocation";

    return NextResponse.json(
      { status: "unavailable", errors: [message] },
      { status: 400 }
    );
  }
}
