import { useState } from "react";
import { CheckCircle2, Circle, ExternalLink, ShieldCheck } from "lucide-react";

export interface AndroidPermissionStatus {
  foregroundServiceRunning: boolean;
  notificationListenerEnabled: boolean;
  accessibilityEnabled: boolean;
  dndOverrideGranted: boolean;
  phoneStateGranted: boolean;
  postNotificationsGranted: boolean;
}

interface AndroidOnboardingCardProps {
  status: AndroidPermissionStatus;
  onGrantPermission: (permission: string) => void;
  onStartForegroundService: () => void;
  onDismiss?: () => void;
}

export function AndroidOnboardingCard({
  status,
  onGrantPermission,
  onStartForegroundService,
  onDismiss,
}: AndroidOnboardingCardProps) {
  const [collapsed, setCollapsed] = useState(false);

  const items = [
    {
      key: "foreground",
      title: "Background Sync Service",
      description: "Keeps _localconnect._tcp.local mDNS & LAN WebSocket alive.",
      granted: status.foregroundServiceRunning,
      actionLabel: "Start Service",
      onClick: onStartForegroundService,
    },
    {
      key: "notification_listener",
      title: "Notification Listener",
      description: "Mirrors notifications & enables inline quick-replies from Windows.",
      granted: status.notificationListenerEnabled,
      actionLabel: "Grant Access",
      onClick: () => onGrantPermission("notification_listener"),
    },
    {
      key: "accessibility",
      title: "Remote Control (Accessibility)",
      description: "Allows tap, drag, and Back/Home/Recents control from Windows (zero ADB).",
      granted: status.accessibilityEnabled,
      actionLabel: "Enable",
      onClick: () => onGrantPermission("accessibility"),
    },
    {
      key: "dnd_policy",
      title: "Do Not Disturb Override",
      description: "Allows Find My Phone ring alerts to sound through silent/DND.",
      granted: status.dndOverrideGranted,
      actionLabel: "Allow Override",
      onClick: () => onGrantPermission("dnd_policy"),
    },
    {
      key: "phone_state",
      title: "Incoming Call Detection",
      description: "Auto-pauses Windows media when your phone rings.",
      granted: status.phoneStateGranted,
      actionLabel: "Allow",
      onClick: () => onGrantPermission("phone_state"),
    },
    {
      key: "post_notifications",
      title: "Status & File Notifications",
      description: "Displays persistent local sync status & Quick Share alerts.",
      granted: status.postNotificationsGranted,
      actionLabel: "Allow",
      onClick: () => onGrantPermission("post_notifications"),
    },
  ];

  const grantedCount = items.filter((i) => i.granted).length;

  return (
    <section className="rounded-2xl border border-sky-500/30 bg-slate-900/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-sky-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Android Permissions Onboarding ({grantedCount}/{items.length})
            </h2>
            <p className="text-[11px] text-slate-400">
              Grant local-only OS permissions for background sync, notifications, and Find My Phone
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="rounded-lg px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
          >
            {collapsed ? "Expand" : "Minimize"}
          </button>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-lg px-2.5 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            >
              Hide
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <div
              key={item.key}
              className="flex items-start justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
            >
              <div className="flex items-start gap-2 min-w-0">
                {item.granted ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-100">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {item.description}
                  </p>
                </div>
              </div>
              {!item.granted && (
                <button
                  type="button"
                  onClick={item.onClick}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-500/20 px-2 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/30"
                >
                  {item.actionLabel}
                  <ExternalLink className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
