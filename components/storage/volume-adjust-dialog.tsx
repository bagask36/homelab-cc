"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangleIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  HardDriveIcon,
  InfoIcon,
  LayersIcon,
  SlidersIcon,
  TerminalIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatBytesCompact, formatPercent } from "@/lib/monitoring/format";
import { cn } from "@/lib/utils";
import type { VolumeAdjustmentPlan } from "@/types/storage";

type VolumeAdjustDialogProps = {
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function VolumeAdjustDialog({
  trigger,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
}: VolumeAdjustDialogProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = isControlled ? setControlledOpen! : setInternalOpen;

  const [activeTab, setActiveTab] = useState<"reallocate" | "freecheck" | "docker">(
    "reallocate"
  );
  const [data, setData] = useState<VolumeAdjustmentPlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // Target size for /srv in GB (default 100GB, which frees ~194GB for root)
  const [targetSrvSizeGb, setTargetSrvSizeGb] = useState<number>(100);

  useEffect(() => {
    if (open && !data) {
      setLoading(true);
      fetch("/api/storage/volume-adjustment")
        .then((res) => res.json())
        .then((json: VolumeAdjustmentPlan) => {
          if (json.status === "ok") {
            setData(json);
          }
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [open, data]);

  const sourceSizeGb = data?.sourceVolume
    ? Math.round(data.sourceVolume.size / 1024 ** 3)
    : 294;
  const sourceUsedGb = data?.sourceVolume
    ? Math.round((data.sourceVolume.used / 1024 ** 3) * 10) / 10
    : 7.4;
  const rootSizeGb = data?.targetVolume
    ? Math.round(data.targetVolume.size / 1024 ** 3)
    : 92.9;
  const rootUsedGb = data?.targetVolume
    ? Math.round((data.targetVolume.used / 1024 ** 3) * 10) / 10
    : 91.0;

  // Space freed from /srv to be added to /
  const freedGb = Math.max(0, sourceSizeGb - targetSrvSizeGb);
  const newRootSizeGb = rootSizeGb + freedGb;
  const newRootUsagePercent =
    newRootSizeGb > 0 ? (rootUsedGb / newRootSizeGb) * 100 : 98;

  const vgName = data?.volumeGroup ?? "ubuntu--vg";
  const vgNormalized = vgName.replace(/--/g, "-");
  const srvDevice = `/dev/mapper/${vgName}-srv`;
  const srvLv = `/dev/${vgNormalized}/srv`;
  const rootLv = `/dev/${vgNormalized}/ubuntu--lv`;

  const generatedCommands = [
    `# 1. Stop services using /srv (e.g. docker, postgres)`,
    `sudo systemctl stop docker 2>/dev/null || true`,
    `# 2. Unmount /srv safely`,
    `sudo umount /srv`,
    `# 3. Check filesystem integrity (MANDATORY before shrinking ext4)`,
    `sudo e2fsck -f ${srvDevice}`,
    `# 4. Shrink ext4 filesystem to ${targetSrvSizeGb}G`,
    `sudo resize2fs ${srvDevice} ${targetSrvSizeGb}G`,
    `# 5. Shrink LVM Logical Volume to ${targetSrvSizeGb}G`,
    `sudo lvreduce -L ${targetSrvSizeGb}G ${srvLv} -y`,
    `# 6. Remount /srv`,
    `sudo mount -a`,
    `# 7. Expand root logical volume online to take all freed space`,
    `sudo lvextend -r -l +100%FREE ${rootLv}`,
    `# 8. Restart services`,
    `sudo systemctl start docker 2>/dev/null || true`,
  ];

  const fullScript = `#!/bin/bash
# ==============================================================================
# Homelab Storage Reallocation Script
# Generated for: ${vgName} (/srv -> /)
# Target /srv size: ${targetSrvSizeGb} GB | Freed for root /: ${freedGb} GB
# ==============================================================================
set -euo pipefail

echo "=== Homelab LVM Volume Reallocation ==="
echo "This script will shrink /srv to ${targetSrvSizeGb}G and expand root (/) by +${freedGb}G."
echo "Source: ${srvDevice}"
echo "Target: ${rootLv}"
echo ""

if [[ $EUID -ne 0 ]]; then
   echo "Error: This script must be run as root (use sudo)."
   exit 1
fi

read -p "Have you backed up important data and are ready to proceed? (y/N): " confirm
if [[ "\$confirm" != "y" && "\$confirm" != "Y" ]]; then
  echo "Operation canceled by user."
  exit 0
fi

echo "[1/7] Stopping background services (Docker)..."
systemctl stop docker 2>/dev/null || true

echo "[2/7] Unmounting /srv..."
umount /srv

echo "[3/7] Performing filesystem integrity check..."
e2fsck -f ${srvDevice}

echo "[4/7] Shrinking ext4 filesystem on /srv to ${targetSrvSizeGb}G..."
resize2fs ${srvDevice} ${targetSrvSizeGb}G

echo "[5/7] Shrinking Logical Volume /dev/${vgNormalized}/srv to ${targetSrvSizeGb}G..."
lvreduce -L ${targetSrvSizeGb}G ${srvLv} -y

echo "[6/7] Remounting /srv..."
mount -a

echo "[7/7] Expanding root volume online with 100% of freed space..."
lvextend -r -l +100%FREE ${rootLv}

echo "Restarting services..."
systemctl start docker 2>/dev/null || true

echo ""
echo "=== Reallocation Finished Successfully! ==="
df -h / /srv
`;

  const copyToClipboard = () => {
    navigator.clipboard.writeText(generatedCommands.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadScript = () => {
    const blob = new Blob([fullScript], { type: "text/x-shellscript" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reallocate-storage-${targetSrvSizeGb}g.sh`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger render={trigger as React.ReactElement} />}
      <DialogContent className="max-w-2xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <SlidersIcon className="size-5 text-primary" />
            <span>Disk Volume Adjustment Assistant</span>
          </DialogTitle>
          <DialogDescription>
            Reallocate space between LVM logical volumes on{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
              {vgName}
            </code>
          </DialogDescription>
        </DialogHeader>

        {/* Tab Navigation */}
        <div className="flex border-b border-border px-6 pt-2">
          <button
            onClick={() => setActiveTab("reallocate")}
            className={cn(
              "flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors",
              activeTab === "reallocate"
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <LayersIcon className="size-3.5" />
            <span>Reallocate (/srv &rarr; /)</span>
          </button>
          <button
            onClick={() => setActiveTab("docker")}
            className={cn(
              "flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors",
              activeTab === "docker"
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <HardDriveIcon className="size-3.5" />
            <span>Move Docker Data (Safest)</span>
          </button>
          <button
            onClick={() => setActiveTab("freecheck")}
            className={cn(
              "flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors",
              activeTab === "freecheck"
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <TerminalIcon className="size-3.5" />
            <span>Online Extend Check</span>
          </button>
        </div>

        <div className="max-h-[68vh] overflow-y-auto px-6 py-4 text-xs">
          {/* TAB 1: REALLOCATE */}
          {activeTab === "reallocate" && (
            <div className="space-y-4">
              {/* Current Status Comparison */}
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/20 p-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      Target: Root (/)
                    </span>
                    <span className="font-mono text-destructive">98.0% used</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {rootUsedGb} GB used of {rootSizeGb} GB (Critical!)
                  </p>
                </div>

                <div className="space-y-1 border-l border-border/60 pl-3">
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      Source: /srv
                    </span>
                    <span className="font-mono text-emerald-500">2.7% used</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {sourceUsedGb} GB used of {sourceSizeGb} GB (~
                    {sourceSizeGb - Math.round(sourceUsedGb)} GB free)
                  </p>
                </div>
              </div>

              {/* Slider & Presets */}
              <div className="space-y-2 rounded-lg border border-border bg-card p-3.5">
                <label className="block text-xs font-medium text-foreground">
                  Choose new size for <code className="font-mono">/srv</code>:
                </label>
                <div className="flex items-center gap-2">
                  {[50, 100, 150].map((val) => (
                    <Button
                      key={val}
                      variant={targetSrvSizeGb === val ? "default" : "outline"}
                      size="xs"
                      onClick={() => setTargetSrvSizeGb(val)}
                      className="text-xs"
                    >
                      {val} GB
                    </Button>
                  ))}
                  <div className="flex items-center gap-1.5 pl-2">
                    <input
                      type="number"
                      min={Math.ceil(sourceUsedGb + 10)}
                      max={sourceSizeGb - 10}
                      value={targetSrvSizeGb}
                      onChange={(e) =>
                        setTargetSrvSizeGb(
                          Math.max(
                            Math.ceil(sourceUsedGb + 5),
                            Math.min(sourceSizeGb - 10, Number(e.target.value))
                          )
                        )
                      }
                      className="h-7 w-20 rounded border border-border bg-background px-2 text-right font-mono text-xs text-foreground focus:border-primary focus:outline-none"
                    />
                    <span className="text-muted-foreground">GB</span>
                  </div>
                </div>

                {/* Simulation Result */}
                <div className="mt-2.5 rounded-md border border-primary/20 bg-primary/5 p-2.5">
                  <p className="text-xs text-foreground">
                    ⚡ <strong>Simulation:</strong> Transferring{" "}
                    <strong className="text-primary">{freedGb} GB</strong> to root.
                  </p>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>
                      Root (/) size: <strong>{newRootSizeGb} GB</strong>
                    </span>
                    <span>
                      New Root Usage:{" "}
                      <strong className="text-emerald-500">
                        {formatPercent(newRootUsagePercent)}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Safety notice */}
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-amber-500" />
                <div className="space-y-1 text-[11px]">
                  <p className="font-semibold text-amber-400">
                    Important Ext4 Shrinking Safety Rules
                  </p>
                  <p>
                    Unlike extending (which is 100% online), shrinking an ext4
                    filesystem requires unmounting. Homelab services on /srv must
                    be temporarily stopped. Always run e2fsck before resize2fs.
                  </p>
                </div>
              </div>

              {/* Commands & Script */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    Execution Commands:
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={copyToClipboard}
                      className="gap-1 text-xs"
                    >
                      {copied ? (
                        <CheckIcon className="size-3 text-emerald-500" />
                      ) : (
                        <CopyIcon className="size-3" />
                      )}
                      <span>{copied ? "Copied" : "Copy"}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={downloadScript}
                      className="gap-1 text-xs"
                    >
                      <DownloadIcon className="size-3" />
                      <span>Download .sh</span>
                    </Button>
                  </div>
                </div>

                <pre className="overflow-x-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed text-foreground">
                  {generatedCommands.join("\n")}
                </pre>
              </div>
            </div>
          )}

          {/* TAB 2: DOCKER DATA (SAFEST ALTERNATIVE) */}
          {activeTab === "docker" && (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-lg border border-primary/20 bg-primary/5 p-3 text-foreground">
                <InfoIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-primary">
                    Why move Docker data instead of resizing LVM?
                  </p>
                  <p className="text-muted-foreground">
                    In almost all Linux homelabs, 80–90% of root disk usage is
                    stored inside <code className="font-mono">/var/lib/docker</code>{" "}
                    (container overlays, downloaded images, and volumes). Moving
                    Docker data to <code className="font-mono">/srv/docker</code>{" "}
                    takes advantage of your 286 GB of free space immediately without
                    any risky filesystem unmounting or partition resizing!
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-foreground">
                  Step-by-Step Instructions:
                </p>
                <ol className="space-y-3 rounded-lg border border-border bg-card p-3 font-mono text-[11px] text-muted-foreground">
                  <li className="space-y-1">
                    <span className="font-sans font-medium text-foreground">
                      1. Stop Docker daemon:
                    </span>
                    <pre className="rounded bg-muted/40 p-1.5 text-foreground">
                      sudo systemctl stop docker
                    </pre>
                  </li>
                  <li className="space-y-1">
                    <span className="font-sans font-medium text-foreground">
                      2. Copy existing Docker data to /srv/docker:
                    </span>
                    <pre className="rounded bg-muted/40 p-1.5 text-foreground">
                      sudo rsync -aP /var/lib/docker/ /srv/docker/
                    </pre>
                  </li>
                  <li className="space-y-1">
                    <span className="font-sans font-medium text-foreground">
                      3. Tell Docker to use the new data root:
                    </span>
                    <p className="font-sans text-[11px] text-muted-foreground">
                      Edit <code className="text-foreground">/etc/docker/daemon.json</code>{" "}
                      and add:
                    </p>
                    <pre className="rounded bg-muted/40 p-1.5 text-foreground">
                      {`{\n  "data-root": "/srv/docker"\n}`}
                    </pre>
                  </li>
                  <li className="space-y-1">
                    <span className="font-sans font-medium text-foreground">
                      4. Start Docker and verify everything works:
                    </span>
                    <pre className="rounded bg-muted/40 p-1.5 text-foreground">
                      sudo systemctl start docker
                    </pre>
                  </li>
                  <li className="space-y-1">
                    <span className="font-sans font-medium text-foreground">
                      5. Delete old data from root to recover 50-80+ GB:
                    </span>
                    <pre className="rounded bg-muted/40 p-1.5 text-foreground">
                      sudo rm -rf /var/lib/docker
                    </pre>
                  </li>
                </ol>
              </div>
            </div>
          )}

          {/* TAB 3: ONLINE EXTEND CHECK */}
          {activeTab === "freecheck" && (
            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-card p-3.5 space-y-2">
                <p className="font-semibold text-foreground">
                  Check if Volume Group has unallocated space:
                </p>
                <p className="text-muted-foreground">
                  Sometimes Ubuntu Server installers leave unallocated extents in
                  the Volume Group by default. Run this on your host to check:
                </p>
                <pre className="rounded bg-muted/40 p-2 font-mono text-[11px] text-foreground">
                  sudo vgs
                </pre>
                <p className="text-muted-foreground">
                  If the <strong className="text-foreground">VFree</strong> column shows
                  available space (e.g. 50G, 100G), you can extend root{" "}
                  <strong>instantly online</strong> without touching /srv!
                </p>
              </div>

              <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-2">
                <p className="font-semibold text-foreground">
                  One-liner online extend:
                </p>
                <pre className="rounded bg-muted/60 p-2 font-mono text-[11px] text-emerald-400">
                  sudo lvextend -r -l +100%FREE {rootLv}
                </pre>
                <p className="text-[11px] text-muted-foreground">
                  The <code className="text-foreground">-r</code> flag automatically
                  runs resize2fs online. No reboot, no unmounting, and zero downtime.
                </p>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
