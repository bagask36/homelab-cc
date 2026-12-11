import { Header } from "@/components/layout/header";
import { DesktopSidebar } from "@/components/layout/sidebar";

type AppShellProps = {
  children: React.ReactNode;
};

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="flex h-svh overflow-hidden bg-background">
      <DesktopSidebar />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Header />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1600px] p-4 lg:p-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
