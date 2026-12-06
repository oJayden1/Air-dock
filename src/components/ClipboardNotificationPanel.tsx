import { useRef, useState } from "react";
import {
  Bell,
  ClipboardCopy,
  ClipboardPaste,
  ExternalLink,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  isValidLocalUrl,
  type ClipboardSyncPayload,
  type NotificationPushPayload,
} from "@/protocol/schema";
import type { PeerDevice } from "@/services/transport";

interface ClipboardNotificationPanelProps {
  selectedDevice: PeerDevice | null;
  clipboardItems: ClipboardSyncPayload[];
  notifications: NotificationPushPayload[];
  onPushClipboard: (targetDeviceId: string, text: string) => void;
  onBroadcastClipboard?: (text: string) => void;
  onSendUrl: (targetDeviceId: string, url: string) => void;
  onDismissNotification: (targetDeviceId: string, notificationId: string) => void;
  onReplyNotification: (targetDeviceId: string, notificationId: string, replyText: string) => void;
  onClearNotifications: () => void;
}

export function ClipboardNotificationPanel({
  selectedDevice,
  clipboardItems,
  notifications,
  onPushClipboard,
  onBroadcastClipboard,
  onSendUrl,
  onDismissNotification,
  onReplyNotification,
  onClearNotifications,
}: ClipboardNotificationPanelProps) {
  const [tab, setTab] = useState<"clipboard" | "notifications">("clipboard");
  const [draftClip, setDraftClip] = useState("");
  const [draftUrl, setDraftUrl] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [clipFeedback, setClipFeedback] = useState<{
    tone: "info" | "warn";
    text: string;
  } | null>(null);
  const clipInputRef = useRef<HTMLInputElement | null>(null);

  const canSend = Boolean(selectedDevice?.paired);
  const canBroadcast = Boolean(onBroadcastClipboard || selectedDevice?.paired);

  const showFeedback = (tone: "info" | "warn", text: string) => {
    setClipFeedback({ tone, text });
    window.setTimeout(() => {
      setClipFeedback((curr) => (curr?.text === text ? null : curr));
    }, 3500);
  };

  const dispatchClipboard = (text: string) => {
    if (onBroadcastClipboard) {
      onBroadcastClipboard(text);
    } else if (selectedDevice) {
      onPushClipboard(selectedDevice.deviceId, text);
    }
  };

  const handleSendCurrentClipboard = async () => {
    if (!canBroadcast) return;
    if (typeof navigator === "undefined" || !navigator.clipboard?.readText) {
      showFeedback(
        "warn",
        "Clipboard read unavailable — paste text into the box above and press Push."
      );
      clipInputRef.current?.focus();
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      const trimmed = text.trim();
      if (!trimmed) {
        showFeedback("warn", "System clipboard is empty.");
        return;
      }
      dispatchClipboard(trimmed);
      showFeedback(
        "info",
        `Sent current clipboard (${trimmed.length} chars) to clipboard mesh.`
      );
    } catch {
      showFeedback(
        "warn",
        "Clipboard read blocked (Android/browser restriction) — paste above and press Push."
      );
      clipInputRef.current?.focus();
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API may be restricted in headless contexts; still show feedback
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1200);
  };

  return (
    <section className="flex h-full flex-col gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-xl bg-slate-950/70 p-1 ring-1 ring-slate-800">
          <button
            type="button"
            onClick={() => setTab("clipboard")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === "clipboard"
                ? "bg-slate-800 text-slate-100"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <ClipboardCopy className="h-3.5 w-3.5" />
            Clipboard ({clipboardItems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("notifications")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === "notifications"
                ? "bg-slate-800 text-slate-100"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Bell className="h-3.5 w-3.5" />
            Notifications ({notifications.length})
          </button>
        </div>

        {tab === "notifications" && notifications.length > 0 && (
          <button
            type="button"
            onClick={onClearNotifications}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      {tab === "clipboard" ? (
        <div className="flex flex-1 flex-col gap-3 overflow-hidden">
          {/* Push / Broadcast Clipboard */}
          <div className="flex flex-col gap-2">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = draftClip.trim();
                if (!canBroadcast || !trimmed) return;
                dispatchClipboard(trimmed);
                setDraftClip("");
              }}
            >
              <input
                ref={clipInputRef}
                type="text"
                value={draftClip}
                onChange={(e) => setDraftClip(e.target.value)}
                placeholder={
                  canBroadcast
                    ? onBroadcastClipboard
                      ? "Broadcast clipboard text to paired mesh…"
                      : `Push clipboard text to ${selectedDevice?.name}…`
                    : "Pair a device to sync clipboard…"
                }
                disabled={!canBroadcast}
                className="flex-1 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!canBroadcast || !draftClip.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                Push
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={!canBroadcast}
                onClick={() => void handleSendCurrentClipboard()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                title="Read current system clipboard and broadcast to active mesh peers"
              >
                <ClipboardPaste className="h-3.5 w-3.5 text-sky-400" />
                Send Current Clipboard
              </button>
              {clipFeedback && (
                <span
                  className={`text-[11px] ${
                    clipFeedback.tone === "warn" ? "text-amber-300" : "text-sky-300"
                  }`}
                >
                  {clipFeedback.text}
                </span>
              )}
            </div>
          </div>

          {/* Send URL to Peer */}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!selectedDevice || !isValidLocalUrl(draftUrl)) return;
              onSendUrl(selectedDevice.deviceId, draftUrl.trim());
              setDraftUrl("");
            }}
          >
            <input
              type="url"
              value={draftUrl}
              onChange={(e) => setDraftUrl(e.target.value)}
              placeholder="Open URL on peer (https:// or http://192.168.x.x)…"
              disabled={!canSend}
              className="flex-1 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!canSend || !isValidLocalUrl(draftUrl)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open URL
            </button>
          </form>

          {/* Clipboard History */}
          <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
            {clipboardItems.length === 0 ? (
              <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/30 p-4 text-xs text-slate-500">
                Synced clipboard snippets will appear here.
              </div>
            ) : (
              clipboardItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/50 p-2.5"
                >
                  <div className="min-w-0">
                    <p className="break-all font-mono text-xs text-slate-200">
                      {item.text}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {item.originDeviceName} •{" "}
                      {new Date(item.timestampMs).toLocaleTimeString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(item.id, item.text)}
                    className="shrink-0 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-700"
                  >
                    {copiedId === item.id ? "Copied" : "Copy"}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
          {notifications.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/30 p-4 text-xs text-slate-500">
              No mirrored notifications yet.
            </div>
          ) : (
            notifications.map((notif) => (
              <div
                key={notif.id}
                className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-300">
                        {notif.appName}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {new Date(notif.timestampMs).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-100">
                      {notif.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">{notif.body}</p>
                  </div>
                  {notif.dismissible && selectedDevice && (
                    <button
                      type="button"
                      aria-label="Dismiss notification"
                      onClick={() =>
                        onDismissNotification(selectedDevice.deviceId, notif.id)
                      }
                      className="rounded-lg p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {notif.canReply && selectedDevice && (
                  <form
                    className="flex gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const text = (replyDrafts[notif.id] ?? "").trim();
                      if (!text) return;
                      onReplyNotification(selectedDevice.deviceId, notif.id, text);
                      setReplyDrafts((prev) => ({ ...prev, [notif.id]: "" }));
                    }}
                  >
                    <input
                      type="text"
                      value={replyDrafts[notif.id] ?? ""}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [notif.id]: e.target.value,
                        }))
                      }
                      placeholder="Quick reply…"
                      className="flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-sky-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      Reply
                    </button>
                  </form>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
