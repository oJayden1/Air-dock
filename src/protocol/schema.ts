export type DevicePlatform = "windows" | "android";

export type TransportKind = "wifi" | "usb" | "hotspot" | "loopback";

export type Capability =
  | "clipboard"
  | "notifications"
  | "ring"
  | "battery"
  | "url_open"
  | "media"
  | "file_transfer"
  | "screen_mirror";

export const MDNS_SERVICE_TYPE = "_localconnect._tcp.local";
export const DEFAULT_FILE_CHUNK_SIZE = 64 * 1024; // 64 KB

/**
 * mDNS discovery payload advertised over `_localconnect._tcp.local`.
 */
export interface DiscoveryAnnouncePayload {
  deviceId: string;
  name: string;
  platform: DevicePlatform;
  host: string;
  port: number;
  transport: TransportKind;
  certFingerprint: string;
  capabilities: Capability[];
  protocolVersion: number;
}

/**
 * 6-digit PIN pairing flow payloads (over self-signed TLS).
 */
export interface PairRequestPayload {
  fromDeviceId: string;
  fromName: string;
  fromPlatform: DevicePlatform;
  certFingerprint: string;
}

export interface PairChallengePayload {
  sessionId: string;
  targetDeviceId: string;
  /** In local-only dev/mock mode this can be surfaced on the receiving peer; in prod it's shown on peer screen */
  pinHintLength: 6;
  expiresAtMs: number;
}

export interface PairVerifyPayload {
  sessionId: string;
  fromDeviceId: string;
  pin: string; // 6-digit string
}

export interface PairResultPayload {
  sessionId: string;
  deviceId: string;
  accepted: boolean;
  reason?: string;
  pairedAtMs: number;
}

/**
 * Clipboard sync payload.
 */
export interface ClipboardSyncPayload {
  id: string;
  originDeviceId: string;
  originDeviceName: string;
  contentType: "text/plain";
  text: string;
  timestampMs: number;
}

/**
 * Mirrored notification payload.
 */
export interface NotificationPushPayload {
  id: string;
  originDeviceId: string;
  appName: string;
  title: string;
  body: string;
  timestampMs: number;
  dismissible: boolean;
  canReply?: boolean;
}

export interface NotificationDismissPayload {
  id: string;
  originDeviceId: string;
}

export interface NotificationReplyPayload {
  notificationId: string;
  targetDeviceId: string;
  replyText: string;
  timestampMs: number;
}

export type CallPhase = "ringing" | "active" | "ended";

export interface CallStatePayload {
  deviceId: string;
  callerName: string;
  callerNumber?: string;
  phase: CallPhase;
  timestampMs: number;
}

export type VideoCodec = "h264" | "h265";

export type MirrorInputEvent =
  | {
      kind: "touch";
      action: 0 | 1 | 2; // 0 = down, 1 = up, 2 = move
      x: number;
      y: number;
      screen_width: number;
      screen_height: number;
    }
  | {
      kind: "key";
      action: 0 | 1;
      keycode: number;
      metastate: number;
    }
  | {
      kind: "text";
      text: string;
    }
  | {
      kind: "system_action";
      action: "back" | "home" | "recents";
    };

/**
 * Ring alert ("Find My Device").
 */
export interface RingAlertPayload {
  targetDeviceId: string;
  active: boolean;
  durationMs: number;
  reason?: string;
}

/**
 * Battery telemetry.
 */
export interface BatteryTelemetryPayload {
  deviceId: string;
  level: number; // 0..100
  isCharging: boolean;
  updatedAtMs: number;
}

/**
 * Open URL on peer's local browser.
 */
export interface UrlOpenPayload {
  id: string;
  originDeviceId: string;
  url: string;
  openInBackground: boolean;
  timestampMs: number;
}

/**
 * Media control & now-playing state.
 */
export type MediaAction =
  | "play_pause"
  | "next"
  | "prev"
  | "volume_up"
  | "volume_down";

export interface MediaControlPayload {
  targetDeviceId: string;
  action: MediaAction;
}

export interface MediaStatePayload {
  deviceId: string;
  title: string;
  artist: string;
  isPlaying: boolean;
  volumePercent: number;
  updatedAtMs: number;
}

/**
 * Chunked binary file transfer control messages.
 * Binary chunks themselves travel as WebSocket binary frames or chunk payloads
 * keyed by `transferId` + `chunkIndex`.
 */
export interface FileOfferPayload {
  transferId: string;
  fromDeviceId: string;
  toDeviceId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  chunkSize: number;
  totalChunks: number;
  sha256?: string;
}

export interface FileAcceptPayload {
  transferId: string;
  accepted: boolean;
  reason?: string;
}

export interface FileChunkMetaPayload {
  transferId: string;
  chunkIndex: number;
  totalChunks: number;
  bytesInChunk: number;
}

export interface FileCompletePayload {
  transferId: string;
  sha256: string;
  verified: boolean;
}

/**
 * Tagged union matching Rust `#[serde(tag = "type", content = "payload", rename_all = "snake_case")]`.
 */
export type ProtocolMessage =
  | { type: "discovery_announce"; payload: DiscoveryAnnouncePayload }
  | { type: "pair_request"; payload: PairRequestPayload }
  | { type: "pair_challenge"; payload: PairChallengePayload }
  | { type: "pair_verify"; payload: PairVerifyPayload }
  | { type: "pair_result"; payload: PairResultPayload }
  | { type: "clipboard_sync"; payload: ClipboardSyncPayload }
  | { type: "notification_push"; payload: NotificationPushPayload }
  | { type: "notification_dismiss"; payload: NotificationDismissPayload }
  | { type: "notification_reply"; payload: NotificationReplyPayload }
  | { type: "call_state"; payload: CallStatePayload }
  | { type: "ring_alert"; payload: RingAlertPayload }
  | { type: "battery_telemetry"; payload: BatteryTelemetryPayload }
  | { type: "url_open"; payload: UrlOpenPayload }
  | { type: "media_control"; payload: MediaControlPayload }
  | { type: "media_state"; payload: MediaStatePayload }
  | { type: "file_offer"; payload: FileOfferPayload }
  | { type: "file_accept"; payload: FileAcceptPayload }
  | { type: "file_chunk_meta"; payload: FileChunkMetaPayload }
  | { type: "file_complete"; payload: FileCompletePayload };

export function isValidLocalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
