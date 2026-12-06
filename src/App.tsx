import { useEffect, useMemo, useRef, useState } from "react";
import {
  BellPlus,
  ClipboardPaste,
  FileDown,
  PhoneIncoming,
  Radio,
  Shield,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import type {
  ClipboardSyncPayload,
  MediaAction,
  NotificationPushPayload,
} from "@/protocol/schema";
import {
  isTauriRuntime,
  TauriTransport,
  type FileTransferItem,
  type IncomingPairRequest,
  type LocalEndpoint,
  type PeerDevice,
  type TransportAdapter,
} from "@/services/transport";
import { LoopbackMockTransport } from "@/services/mockPeer";
import { DeviceSidebar } from "@/components/DeviceSidebar";
import { QuickShareZone } from "@/components/QuickShareZone";
import { ClipboardNotificationPanel } from "@/components/ClipboardNotificationPanel";
import { ScreenMirrorStage } from "@/components/ScreenMirrorStage";
import { PinPairingModal } from "@/components/PinPairingModal";
import { IncomingPairPinModal } from "@/components/IncomingPairPinModal";
import {
  AndroidOnboardingCard,
  type AndroidPermissionStatus,
} from "@/components/AndroidOnboardingCard";

interface PendingPairState {
  deviceId: string;
  deviceName: string;
  sessionId: string;
  mockPin?: string;
  error?: string;
}

export function App() {
  const [mockMode, setMockMode] = useState<boolean>(() => !isTauriRuntime());
  const [devices, setDevices] = useState<PeerDevice[]>([]);
  const [localEndpoint, setLocalEndpoint] = useState<LocalEndpoint | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [clipboardItems, setClipboardItems] = useState<ClipboardSyncPayload[]>([]);
  const [notifications, setNotifications] = useState<NotificationPushPayload[]>([]);
  const [transfers, setTransfers] = useState<FileTransferItem[]>([]);
  const [pendingPair, setPendingPair] = useState<PendingPairState | null>(null);
  const [incomingPair, setIncomingPair] = useState<IncomingPairRequest | null>(null);
  const [showAndroidOnboarding, setShowAndroidOnboarding] = useState<boolean>(false);
  const [androidPerms, setAndroidPerms] = useState<AndroidPermissionStatus>({
    foregroundServiceRunning: false,
    notificationListenerEnabled: false,
    accessibilityEnabled: false,
    dndOverrideGranted: false,
    phoneStateGranted: false,
    postNotificationsGranted: false,
  });
  const [statusLine, setStatusLine] = useState<string>(
    "Ready • Zero internet / zero cloud relays"
  );

  const transportRef = useRef<TransportAdapter | null>(null);
  const mockRef = useRef<LoopbackMockTransport | null>(null);

  const isWindowsHost = useMemo(() => {
    if (typeof navigator === "undefined") return false;
    return navigator.userAgent.toLowerCase().includes("windows");
  }, []);

  const isAndroidHost = useMemo(() => {
    if (typeof navigator === "undefined") return false;
    return navigator.userAgent.toLowerCase().includes("android");
  }, []);

  useEffect(() => {
    setDevices([]);
    setSelectedDeviceId(null);
    setPendingPair(null);

    const adapter: TransportAdapter = mockMode
      ? new LoopbackMockTransport()
      : isTauriRuntime()
        ? new TauriTransport()
        : new LoopbackMockTransport();

    transportRef.current = adapter;
    mockRef.current = adapter instanceof LoopbackMockTransport ? adapter : null;

    const unsubscribe = adapter.subscribe((event) => {
      switch (event.kind) {
        case "device_discovered":
          setDevices((prev) => {
            const exists = prev.some((d) => d.deviceId === event.device.deviceId);
            const next = exists
              ? prev.map((d) =>
                  d.deviceId === event.device.deviceId ? event.device : d
                )
              : [...prev, event.device];
            return next;
          });
          setSelectedDeviceId((curr) =>
            curr ?? (event.device.paired ? event.device.deviceId : null)
          );
          break;

        case "device_updated":
          setDevices((prev) =>
            prev.map((d) =>
              d.deviceId === event.device.deviceId ? event.device : d
            )
          );
          break;

        case "pair_challenge": {
          setDevices((curr) => {
            const dev = curr.find(
              (d) => d.deviceId === event.challenge.targetDeviceId
            );
            setPendingPair({
              deviceId: event.challenge.targetDeviceId,
              deviceName: dev?.name ?? event.challenge.targetDeviceId,
              sessionId: event.challenge.sessionId,
              mockPin: event.mockPin,
            });
            return curr;
          });
          break;
        }

        case "incoming_pair_request":
          setIncomingPair(event.request);
          break;

        case "pair_result":
          if (event.result.accepted) {
            setPendingPair(null);
            setIncomingPair(null);
            setSelectedDeviceId(event.result.deviceId);
          } else {
            setPendingPair((prev) =>
              prev ? { ...prev, error: event.result.reason ?? "Pairing failed" } : null
            );
          }
          break;

        case "clipboard_received":
          setClipboardItems((prev) => [event.item, ...prev].slice(0, 30));
          break;

        case "notification_received":
          setNotifications((prev) => [event.item, ...prev].slice(0, 30));
          break;

        case "notification_dismissed":
          setNotifications((prev) => prev.filter((n) => n.id !== event.id));
          break;

        case "transfer_updated":
          setTransfers((prev) => {
            const exists = prev.some(
              (t) => t.transferId === event.transfer.transferId
            );
            return exists
              ? prev.map((t) =>
                  t.transferId === event.transfer.transferId ? event.transfer : t
                )
              : [event.transfer, ...prev];
          });
          break;

        case "log":
          setStatusLine(event.message);
          break;
      }
    });

    void adapter.start().then(() => {
      void adapter.getLocalEndpoint().then(setLocalEndpoint).catch(() => {});
    });

    return () => {
      unsubscribe();
      void adapter.stop();
    };
  }, [mockMode]);

  const refreshAndroidStatus = async () => {
    if (!isTauriRuntime() || !isAndroidHost) return;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const st = await invoke<AndroidPermissionStatus>("get_android_bridge_status");
      setAndroidPerms({
        foregroundServiceRunning: st.foregroundServiceRunning,
        notificationListenerEnabled: st.notificationListenerEnabled,
        accessibilityEnabled: st.accessibilityEnabled,
        dndOverrideGranted: st.dndOverrideGranted,
        phoneStateGranted: st.phoneStateGranted,
        postNotificationsGranted: st.postNotificationsGranted,
      });
    } catch {
      // Ignore outside native Android
    }
  };

  useEffect(() => {
    if (!isTauriRuntime() || !isAndroidHost) return;
    void refreshAndroidStatus();
    const onFocus = () => void refreshAndroidStatus();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [isAndroidHost]);

  const pairedDevices = useMemo(() => devices.filter((d) => d.paired), [devices]);
  const selectedDevice = useMemo(
    () => devices.find((d) => d.deviceId === selectedDeviceId) ?? pairedDevices[0] ?? null,
    [devices, selectedDeviceId, pairedDevices]
  );

  const handlePushClipboard = (targetDeviceId: string, text: string) => {
    void transportRef.current?.sendClipboard(targetDeviceId, text);
    setClipboardItems((prev) => [
      {
        id: `local-${Date.now()}`,
        originDeviceId: "local-host",
        originDeviceName: "This Device",
        contentType: "text/plain",
        text,
        timestampMs: Date.now(),
      },
      ...prev,
    ]);
  };

  const handleSendFiles = (targetDeviceId: string, files: File[]) => {
    for (const file of files) {
      void transportRef.current?.sendFile(targetDeviceId, file);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-slate-900/70 px-5 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-100">
                Air-dock
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-500/25">
                <WifiOff className="h-3 w-3" />
                100% Offline • Local Only
              </span>
            </div>
            <p className="text-xs text-slate-400">
              USB / Local Wi-Fi / Hotspot companion • Self-signed TLS
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mockMode && mockRef.current && (
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 px-2 py-1">
              <span className="px-1 text-[11px] font-medium text-slate-400">
                Simulate:
              </span>
              <button
                type="button"
                onClick={() => mockRef.current?.simulateIncomingNotification()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                <BellPlus className="h-3 w-3 text-sky-400" />
                Notification
              </button>
              <button
                type="button"
                onClick={() => mockRef.current?.simulateIncomingClipboard()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                <ClipboardPaste className="h-3 w-3 text-sky-400" />
                Clipboard
              </button>
              <button
                type="button"
                onClick={() => mockRef.current?.simulateIncomingFileOffer()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                <FileDown className="h-3 w-3 text-sky-400" />
                Incoming File
              </button>
              <button
                type="button"
                onClick={() => mockRef.current?.simulateIncomingCall()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                <PhoneIncoming className="h-3 w-3 text-amber-400" />
                Incoming Call
              </button>
              <button
                type="button"
                onClick={() => mockRef.current?.simulateIncomingPairRequest()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                <ShieldCheck className="h-3 w-3 text-emerald-400" />
                Incoming Pair
              </button>
              <button
                type="button"
                onClick={() => setShowAndroidOnboarding((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                Android Setup
              </button>
            </div>
          )}

          {/* Local Loopback / Mock Peer Toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={mockMode}
            onClick={() => setMockMode((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              mockMode
                ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                : "border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-800"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                mockMode ? "bg-sky-400" : "bg-slate-500"
              }`}
            />
            Local Loopback / Mock Peer
          </button>
        </div>
      </header>

      {/* Main Single-Screen Workspace */}
      <main className="grid flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-12">
        {/* Left Sidebar: Paired & Nearby Devices */}
        <div className="lg:col-span-4 xl:col-span-3">
          <DeviceSidebar
            devices={devices}
            selectedDeviceId={selectedDevice?.deviceId ?? null}
            localEndpoint={localEndpoint}
            onSelectDevice={setSelectedDeviceId}
            onRequestPair={(id) => void transportRef.current?.requestPair(id)}
            onUnpair={(id) => void transportRef.current?.unpair(id)}
            onTriggerRing={(id, active) =>
              void transportRef.current?.triggerRing(id, active)
            }
            onMediaControl={(id: string, action: MediaAction) =>
              void transportRef.current?.sendMediaControl(id, action)
            }
            onToggleClipboardPause={(id) =>
              void transportRef.current?.toggleClipboardPause(id)
            }
            onSendUrl={(id, url) => void transportRef.current?.sendUrl(id, url)}
            onConnectByIp={(host, port) =>
              void transportRef.current?.connectByIp(host, port)
            }
          />
        </div>

        {/* Right Main Stage */}
        <div className="flex flex-col gap-4 lg:col-span-8 xl:col-span-9">
          {(isAndroidHost || showAndroidOnboarding) && (
            <AndroidOnboardingCard
              status={androidPerms}
              onStartForegroundService={() => {
                if (isTauriRuntime() && isAndroidHost) {
                  void import("@tauri-apps/api/core").then(({ invoke }) =>
                    invoke("start_android_foreground_service")
                      .then(() => refreshAndroidStatus())
                      .catch((e) => setStatusLine(String(e)))
                  );
                } else {
                  setAndroidPerms((p) => ({ ...p, foregroundServiceRunning: true }));
                  setStatusLine("Android foreground sync service started.");
                }
              }}
              onGrantPermission={(perm) => {
                if (isTauriRuntime() && isAndroidHost) {
                  void import("@tauri-apps/api/core").then(({ invoke }) =>
                    invoke("open_android_permission_settings", { permission: perm })
                      .then(() => {
                        setTimeout(() => void refreshAndroidStatus(), 800);
                      })
                      .catch((e) => setStatusLine(String(e)))
                  );
                } else {
                  setAndroidPerms((p) => ({
                    ...p,
                    notificationListenerEnabled:
                      perm === "notification_listener" ? true : p.notificationListenerEnabled,
                    accessibilityEnabled:
                      perm === "accessibility" ? true : p.accessibilityEnabled,
                    dndOverrideGranted:
                      perm === "dnd_policy" ? true : p.dndOverrideGranted,
                    phoneStateGranted:
                      perm === "phone_state" ? true : p.phoneStateGranted,
                    postNotificationsGranted:
                      perm === "post_notifications" ? true : p.postNotificationsGranted,
                  }));
                  setStatusLine(`Granted Android permission: ${perm}`);
                }
              }}
              onDismiss={
                !isAndroidHost ? () => setShowAndroidOnboarding(false) : undefined
              }
            />
          )}

          <QuickShareZone
            pairedDevices={pairedDevices}
            selectedDeviceId={selectedDevice?.deviceId ?? null}
            transfers={transfers}
            onSendFiles={handleSendFiles}
            onRespondOffer={(transferId, accept) =>
              void transportRef.current?.respondFileOffer(transferId, accept)
            }
          />

          <div
            className={`grid flex-1 grid-cols-1 gap-4 ${
              isAndroidHost ? "" : "xl:grid-cols-2"
            }`}
          >
            <ClipboardNotificationPanel
              selectedDevice={selectedDevice}
              clipboardItems={clipboardItems}
              notifications={notifications}
              onPushClipboard={handlePushClipboard}
              onBroadcastClipboard={(text) => {
                void transportRef.current?.broadcastClipboard(text);
                setClipboardItems((prev) => [
                  {
                    id: `local-${Date.now()}`,
                    originDeviceId: "local-host",
                    originDeviceName: "This Device",
                    contentType: "text/plain",
                    text,
                    timestampMs: Date.now(),
                  },
                  ...prev,
                ]);
              }}
              onSendUrl={(id, url) => void transportRef.current?.sendUrl(id, url)}
              onDismissNotification={(id, notifId) =>
                void transportRef.current?.dismissNotification(id, notifId)
              }
              onReplyNotification={(id, notifId, text) =>
                void transportRef.current?.replyNotification(id, notifId, text)
              }
              onClearNotifications={() => setNotifications([])}
            />

            {!isAndroidHost && (
              <ScreenMirrorStage
                selectedDevice={selectedDevice}
                isWindowsHost={isWindowsHost}
                mockMode={mockMode}
                onStartMirror={(deviceId, codec) =>
                  transportRef.current!.startScreenMirror(deviceId, codec)
                }
                onSendInput={(evt) =>
                  transportRef.current!.sendMirrorInput(evt)
                }
              />
            )}
          </div>
        </div>
      </main>

      {/* Status Footer */}
      <footer className="flex items-center justify-between border-t border-slate-800/80 bg-slate-900/50 px-5 py-2 text-[11px] text-slate-400">
        <div className="flex items-center gap-2 truncate">
          <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span className="truncate">{statusLine}</span>
        </div>
        <span className="shrink-0 font-mono text-slate-500">
          {mockMode ? "MODE: LOOPBACK MOCK" : "MODE: TAURI NATIVE"}
        </span>
      </footer>

      {pendingPair && (
        <PinPairingModal
          deviceName={pendingPair.deviceName}
          deviceId={pendingPair.deviceId}
          sessionId={pendingPair.sessionId}
          mockPin={pendingPair.mockPin}
          error={pendingPair.error}
          onSubmit={(deviceId, sessionId, pin) =>
            void transportRef.current?.submitPin(deviceId, sessionId, pin)
          }
          onCancel={() => setPendingPair(null)}
        />
      )}

      {incomingPair && (
        <IncomingPairPinModal
          request={incomingPair}
          onAccept={(sessionId) => {
            void transportRef.current?.respondIncomingPair(sessionId, true);
            setIncomingPair(null);
          }}
          onDismiss={(sessionId) => {
            void transportRef.current?.respondIncomingPair(sessionId, false);
            setIncomingPair(null);
          }}
        />
      )}
    </div>
  );
}

export default App;
