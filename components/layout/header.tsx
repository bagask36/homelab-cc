"use client";

import { usePathname } from "next/navigation";

import { navGroups, navItems } from "@/components/layout/nav-config";
import { HeaderStatus } from "@/components/layout/header-status";
import { MobileSidebar } from "@/components/layout/sidebar";
import { UserMenu } from "@/components/layout/user-menu";
import { useMetrics } from "@/hooks/useMetrics";

function usePageMeta() {
  const pathname = usePathname();
  const item =
    navItems.find((nav) =>
      nav.href === "/"
        ? pathname === "/"
        : pathname === nav.href || pathname.startsWith(`${nav.href}/`)
    ) ?? navItems[0];
  const group = navGroups.find((g) => g.items.includes(item))?.label ?? "System";
  return { item, group };
}

export function Header() {
  const { data } = useMetrics();
  const { item, group } = usePageMeta();

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-xl supports-backdrop-filter:bg-background/65">
      <div className="flex h-16 items-center gap-4 px-4 lg:px-8">
        <MobileSidebar />

        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
            {group}
          </p>
          <div className="flex min-w-0 items-baseline gap-2">
            <h1 className="truncate text-base font-semibold">{item.title}</h1>
            <span className="hidden truncate font-mono text-xs text-muted-foreground md:inline">
              {data?.hostname ?? "—"}
              {data?.os && ` · ${data.os.distro} ${data.os.release}`}
            </span>
          </div>
        </div>

        <HeaderStatus />
        <UserMenu />
      </div>
    </header>
  );
}
