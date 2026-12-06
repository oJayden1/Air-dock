import type {
  BatteryTelemetryPayload,
  CallStatePayload,
  Capability,
  ClipboardSyncPayload,
  DevicePlatform,
  MediaAction,
  MediaStatePayload,
  MirrorInputEvent,
  NotificationPushPayload,
  PairChallengePayload,
  PairResultPayload,
  TransportKind,
  UrlOpenPayload,
  VideoCodec,
} from "@/protocol/schema";

export interface MirrorSessionInfo {
  wsUrl: string;
  codec: VideoCodec;
  deviceId: string;
}

export interface LocalEndpoint {
  host: string;
  port: number;
}

export interface IncomingPairRequest {
  sessionId: string;
  fromDeviceId: string;
  fromName: string;
  fromHost: string;
  fromPlatform: DevicePlatform;
  pin: string;
  expiresAtMs: number;
}

export interface PeerDevice {
  deviceId: string;
  name: string;
  platform: DevicePlatform;
  host: string;
  port: number;
  transport: TransportKind;
  certFingerprint: string;
  capabilities: Capability[];
  paired: boolean;
  connected: boolean;
  battery?: BatteryTelemetryPayload;
  media?: MediaStatePayload;
  ringing?: boolean;
  clipboardSyncPaused?: boolean;
}

export type TransferDirection = "outbound" | "inbound";
export type TransferStatus =
  | "pending_accept"
  | "transferring"
  | "completed"
  | "rejected"
  | "failed";

export interface FileTransferItem {
  transferId: string;
  direction: TransferDirection;
  peerDeviceId: string;
  peerName: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  chunkSize: number;
  totalChunks: number;
  completedChunks: number;
  bytesTransferred: number;
  status: TransferStatus;
  sha256?: string;
  startedAtMs: number;
  error?: string;
}

export type TransportEvent =
  | { kind: "device_discovered"; device: PeerDevice }
  | { kind: "device_updated"; device: PeerDevice }
  | { kind: "pair_challenge"; challenge: PairChallengePayload; mockPin?: string }
  | { kind: "incoming_pair_request"; request: IncomingPairRequest }
  | { kind: "pair_result"; result: PairResultPayload }
  | { kind: "clipboard_received"; item: ClipboardSyncPayload }
  | { kind: "notification_received"; item: NotificationPushPayload }
  | { kind: "notification_dismissed"; id: string }
  | { kind: "call_received"; call: CallStatePayload }
  | { kind: "url_received"; item: UrlOpenPayload }
  | { kind: "battery_updated"; telemetry: BatteryTelemetryPayload }
  | { kind: "media_updated"; state: MediaStatePayload }
  | { kind: "ring_state"; deviceId: string; active: boolean }
  | { kind: "transfer_updated"; transfer: FileTransferItem }
  | { kind: "log"; level: "info" | "warn" | "error"; message: string };

export type TransportEventHandler = (event: TransportEvent) => void;

export interface TransportAdapter {
  readonly mode: "tauri" | "mock";
  start(): Promise<void>;
  stop(): Promise<void>;
  subscribe(handler: TransportEventHandler): () => void;
  requestPair(deviceId: string): Promise<void>;
  submitPin(deviceId: string, sessionId: string, pin: string): Promise<void>;
  respondIncomingPair(sessionId: string, accept: boolean): Promise<void>;
  unpair(deviceId: string): Promise<void>;
  sendClipboard(targetDeviceId: string, text: string): Promise<void>;
  broadcastClipboard(text: string): Promise<void>;
  toggleClipboardPause(deviceId: string): Promise<void>;
  dismissNotification(targetDeviceId: string, notificationId: string): Promise<void>;
  replyNotification(targetDeviceId: string, notificationId: string, replyText: string): Promise<void>;
  triggerRing(targetDeviceId: string, active: boolean): Promise<void>;
  sendUrl(targetDeviceId: string, url: string): Promise<void>;
  sendMediaControl(targetDeviceId: string, action: MediaAction): Promise<void>;
  sendFile(targetDeviceId: string, file: File): Promise<void>;
  respondFileOffer(transferId: string, accept: boolean): Promise<void>;
  getLocalEndpoint(): Promise<LocalEndpoint>;
  connectByIp(host: string, port: number): Promise<void>;
  startScreenMirror(deviceId: string, codec: VideoCodec): Promise<MirrorSessionInfo>;
  sendMirrorInput(event: MirrorInputEvent): Promise<void>;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * Tauri IPC transport backed by `src-tauri` Rust commands and events.
 * Used automatically when running inside the native Tauri v2 shell.
 */
export class TauriTransport implements TransportAdapter {
  readonly mode = "tauri" as const;
  private listeners = new Set<TransportEventHandler>();
  private unlistenFns: Array<() => void> = [];

  subscribe(handler: TransportEventHandler): () => void {
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }

  private emit(event: TransportEvent): void {
    for (const fn of this.listeners) {
      fn(event);
    }
  }

  async start(): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    const { listen } = await import("@tauri-apps/api/event");

    const unlistenDevice = await listen<PeerDevice>("airdock://device-discovered", (e) => {
      this.emit({ kind: "device_discovered", device: e.payload });
    });
    const unlistenIncomingPair = await listen<IncomingPairRequest>(
      "airdock://incoming-pair-request",
      (e) => {
        this.emit({ kind: "incoming_pair_request", request: e.payload });
      }
    );
    const unlistenPair = await listen<PairResultPayload>("airdock://pair-result", (e) => {
      this.emit({ kind: "pair_result", result: e.payload });
    });
    const unlistenClip = await listen<ClipboardSyncPayload>("airdock://clipboard", (e) => {
      this.emit({ kind: "clipboard_received", item: e.payload });
    });
    const unlistenNotif = await listen<NotificationPushPayload>("airdock://notification", (e) => {
      this.emit({ kind: "notification_received", item: e.payload });
    });
    const unlistenLog = await listen<{ level: "info" | "warn" | "error"; message: string }>(
      "airdock://log",
      (e) => {
        this.emit({ kind: "log", level: e.payload.level, message: e.payload.message });
      }
    );

    this.unlistenFns.push(
      unlistenDevice,
      unlistenIncomingPair,
      unlistenPair,
      unlistenClip,
      unlistenNotif,
      unlistenLog
    );

    const devices = await invoke<PeerDevice[]>("get_local_devices");
    for (const device of devices) {
      this.emit({ kind: "device_discovered", device });
    }
  }

  async stop(): Promise<void> {
    for (const fn of this.unlistenFns) {
      fn();
    }
    this.unlistenFns = [];
  }

  async requestPair(deviceId: string): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    try {
      const challenge = await invoke<PairChallengePayload>("start_pairing", { deviceId });
      this.emit({ kind: "pair_challenge", challenge });
    } catch (err) {
      this.emit({
        kind: "log",
        level: "error",
        message: `Pairing request failed: ${String(err)}`,
      });
    }
  }

  async submitPin(deviceId: string, sessionId: string, pin: string): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    const result = await invoke<PairResultPayload>("verify_pairing_pin", {
      deviceId,
      sessionId,
      pin,
    });
    this.emit({ kind: "pair_result", result });
  }

  async respondIncomingPair(sessionId: string, accept: boolean): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("respond_incoming_pair", { sessionId, accept });
  }

  async unpair(deviceId: string): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("unpair_device", { deviceId });
  }

  async sendClipboard(targetDeviceId: string, text: string): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("send_clipboard", { targetDeviceId, text });
  }

  async broadcastClipboard(text: string): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("broadcast_clipboard", { text });
  }

  async toggleClipboardPause(deviceId: string): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("toggle_clipboard_pause", { deviceId });
  }

  async dismissNotification(targetDeviceId: string, notificationId: string): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("dismiss_notification", { targetDeviceId, notificationId });
  }

  async triggerRing(targetDeviceId: string, active: boolean): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("trigger_ring_alert", { targetDeviceId, active });
  }

  async sendUrl(targetDeviceId: string, url: string): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("send_url_open", { targetDeviceId, url });
  }

  async sendMediaControl(targetDeviceId: string, action: MediaAction): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("send_media_control", { targetDeviceId, action });
  }

  async sendFile(targetDeviceId: string, file: File): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    const buffer = await file.arrayBuffer();
    await invoke("send_file_bytes", {
      targetDeviceId,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      bytes: Array.from(new Uint8Array(buffer)),
    });
  }

  async respondFileOffer(transferId: string, accept: boolean): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("respond_file_offer", { transferId, accept });
  }

  async replyNotification(
    targetDeviceId: string,
    notificationId: string,
    replyText: string
  ): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("send_notification_reply", {
      targetDeviceId,
      notificationId,
      replyText,
    });
  }

  async getLocalEndpoint(): Promise<LocalEndpoint> {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<LocalEndpoint>("get_local_endpoint");
  }

  async connectByIp(host: string, port: number): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    const peer = await invoke<PeerDevice>("connect_by_ip", { host, port });
    this.emit({ kind: "device_discovered", device: peer });
  }

  async startScreenMirror(
    deviceId: string,
    codec: VideoCodec
  ): Promise<MirrorSessionInfo> {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<MirrorSessionInfo>("start_screen_mirror", {
      deviceId,
      codec,
    });
  }

  async sendMirrorInput(event: MirrorInputEvent): Promise<void> {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("send_mirror_input", { event });
  }
}
