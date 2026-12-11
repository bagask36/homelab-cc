export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureBootstrapUser } = await import("@/lib/auth/users");
    const { startMetricsCollector } = await import("@/lib/db/collector");
    const { startBackupScheduler } = await import("@/lib/backup/scheduler");
    const { startAlertDispatcher } = await import(
      "@/lib/notifications/dispatcher"
    );

    await ensureBootstrapUser();
    startMetricsCollector();
    startBackupScheduler();
    startAlertDispatcher();
  }
}
