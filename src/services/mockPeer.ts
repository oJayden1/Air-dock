import {
  DEFAULT_FILE_CHUNK_SIZE,
  isValidLocalUrl,
  type MediaAction,
  type MirrorInputEvent,
  type VideoCodec,
} from "@/protocol/schema";
import type {
  FileTransferItem,
  MirrorSessionInfo,
  PeerDevice,
  TransportAdapter,
  TransportEvent,
  TransportEventHandler,
} from "@/services/transport";

function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return "mock-sha256-unavailable";
}

const TRACKS = [
  { title: "Local Frequency", artist: "Air-dock Synth" },
  { title: "Zero Cloud Dub", artist: "Subnet 192" },
  { title: "USB-C Overdrive", artist: "Packet Loss Zero" },
];

/**
 * Local Loopback / Mock Peer transport for testing pairing, clipboard sync,
 * chunked file transfers, notifications, battery telemetry, media controls,
 * URL open, and ring alerts live in the browser preview without native builds.
 */
export class LoopbackMockTransport implements TransportAdapter {
  readonly mode = "mock" as const;
  private listeners = new Set<TransportEventHandler>();
  private devices = new Map<string, PeerDevice>();
  private pendingPins = new Map<string, { deviceId: string; pin: string }>();
  private transfers = new Map<string, FileTransferItem>();
  private trackIndex = 0;
  private batteryTimer: number | null = null;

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
    const now = Date.now();
    const mockAndroid: PeerDevice = {
      deviceId: "mock-pixel-9",
      name: "Pixel 9 Pro (Mock Peer)",
      platform: "android",
      host: "127.0.0.1",
      port: 47821,
      transport: "loopback",
      certFingerprint: "SHA256:9F:4A:1C:88:E2:0B:7D:51",
      capabilities: [
        "clipboard",
        "notifications",
        "ring",
        "battery",
        "url_open",
        "media",
        "file_transfer",
      ],
      paired: false,
      connected: false,
      battery: {
        deviceId: "mock-pixel-9",
        level: 84,
        isCharging: true,
        updatedAtMs: now,
      },
      media: {
        deviceId: "mock-pixel-9",
        title: TRACKS[0].title,
        artist: TRACKS[0].artist,
        isPlaying: false,
        volumePercent: 72,
        updatedAtMs: now,
      },
      ringing: false,
      clipboardSyncPaused: false,
    };

    const mockWindows: PeerDevice = {
      deviceId: "mock-win-workstation",
      name: "Workstation-Win11 (Mock)",
      platform: "windows",
      host: "127.0.0.1",
      port: 47822,
      transport: "wifi",
      certFingerprint: "SHA256:3B:71:D0:44:A9:19:C3:8E",
      capabilities: [
        "clipboard",
        "ring",
        "battery",
        "url_open",
        "media",
        "file_transfer",
        "screen_mirror",
      ],
      paired: true,
      connected: true,
      battery: {
        deviceId: "mock-win-workstation",
        level: 100,
        isCharging: true,
        updatedAtMs: now,
      },
      media: {
        deviceId: "mock-win-workstation",
        title: "Offline Ambient",
        artist: "LAN Studio",
        isPlaying: true,
        volumePercent: 60,
        updatedAtMs: now,
      },
      ringing: false,
      clipboardSyncPaused: false,
    };

    this.devices.set(mockAndroid.deviceId, mockAndroid);
    this.devices.set(mockWindows.deviceId, mockWindows);

    this.emit({ kind: "device_discovered", device: { ...mockAndroid } });
    this.emit({ kind: "device_discovered", device: { ...mockWindows } });
    this.emit({
      kind: "log",
      level: "info",
      message: "Loopback Mock Peer engine active on _localconnect._tcp.local",
    });

    // Periodically tick battery telemetry for realism
    this.batteryTimer = window.setInterval(() => {
      const pixel = this.devices.get("mock-pixel-9");
      if (!pixel || !pixel.paired || !pixel.battery) return;
      const nextLevel = pixel.battery.isCharging
        ? Math.min(100, pixel.battery.level + 1)
        : Math.max(15, pixel.battery.level - 1);
      const nextCharging = nextLevel === 100 ? false : nextLevel <= 20 ? true : pixel.battery.isCharging;
      pixel.battery = {
        deviceId: pixel.deviceId,
        level: nextLevel,
        isCharging: nextCharging,
        updatedAtMs: Date.now(),
      };
      this.emit({ kind: "battery_updated", telemetry: { ...pixel.battery } });
      this.emit({ kind: "device_updated", device: { ...pixel } });
    }, 12000);
  }

  async stop(): Promise<void> {
    if (this.batteryTimer !== null) {
      window.clearInterval(this.batteryTimer);
      this.batteryTimer = null;
    }
    this.devices.clear();
    this.pendingPins.clear();
    this.transfers.clear();
  }

  async requestPair(deviceId: string): Promise<void> {
    const dev = this.devices.get(deviceId);
    if (!dev) return;
    const sessionId = makeId("pair");
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    this.pendingPins.set(sessionId, { deviceId, pin });

    this.emit({
      kind: "pair_challenge",
      challenge: {
        sessionId,
        targetDeviceId: deviceId,
        pinHintLength: 6,
        expiresAtMs: Date.now() + 120_000,
      },
      mockPin: pin,
    });
    this.emit({
      kind: "log",
      level: "info",
      message: `TLS handshake initiated with ${dev.name}. Enter 6-digit PIN (${pin}) to pair.`,
    });
  }

  async submitPin(deviceId: string, sessionId: string, pin: string): Promise<void> {
    const pending = this.pendingPins.get(sessionId);
    const dev = this.devices.get(deviceId);
    if (!pending || !dev || pending.deviceId !== deviceId) {
      this.emit({
        kind: "pair_result",
        result: {
          sessionId,
          deviceId,
          accepted: false,
          reason: "Pairing session expired or invalid.",
          pairedAtMs: Date.now(),
        },
      });
      return;
    }

    const accepted = pending.pin === pin.trim();
    if (accepted) {
      this.pendingPins.delete(sessionId);
      dev.paired = true;
      dev.connected = true;
      this.emit({ kind: "device_updated", device: { ...dev } });
      this.emit({
        kind: "log",
        level: "info",
        message: `Paired with ${dev.name} over self-signed TLS (${dev.certFingerprint}).`,
      });
    } else {
      this.emit({
        kind: "log",
        level: "warn",
        message: `PIN mismatch for ${dev.name}.`,
      });
    }

    this.emit({
      kind: "pair_result",
      result: {
        sessionId,
        deviceId,
        accepted,
        reason: accepted ? undefined : "Incorrect 6-digit PIN.",
        pairedAtMs: Date.now(),
      },
    });
  }

  async respondIncomingPair(sessionId: string, accept: boolean): Promise<void> {
    const pending = this.pendingPins.get(sessionId);
    if (!pending) {
      this.emit({
        kind: "log",
        level: "info",
        message: accept ? "Incoming pair request accepted." : "Incoming pair request dismissed.",
      });
      return;
    }

    if (!accept) {
      this.pendingPins.delete(sessionId);
      this.emit({
        kind: "log",
        level: "info",
        message: `Dismissed incoming pairing request (${sessionId}).`,
      });
      return;
    }

    const dev = this.devices.get(pending.deviceId);
    if (dev) {
      dev.paired = true;
      dev.connected = true;
      this.emit({ kind: "device_updated", device: { ...dev } });
      this.emit({
        kind: "pair_result",
        result: {
          sessionId,
          deviceId: dev.deviceId,
          accepted: true,
          pairedAtMs: Date.now(),
        },
      });
      this.emit({
        kind: "log",
        level: "info",
        message: `Paired with ${dev.name} (${dev.host}) using PIN ${pending.pin}.`,
      });
    }
    this.pendingPins.delete(sessionId);
  }

  async unpair(deviceId: string): Promise<void> {
    const dev = this.devices.get(deviceId);
    if (!dev) return;
    dev.paired = false;
    dev.connected = false;
    this.emit({ kind: "device_updated", device: { ...dev } });
    this.emit({ kind: "log", level: "info", message: `Unpaired ${dev.name}.` });
  }

  async sendClipboard(targetDeviceId: string, text: string): Promise<void> {
    const dev = this.devices.get(targetDeviceId);
    if (!dev || !dev.paired) return;
    if (dev.clipboardSyncPaused) {
      this.emit({
        kind: "log",
        level: "info",
        message: `Skipped clipboard push to ${dev.name} (clipboard sync paused).`,
      });
      return;
    }
    this.emit({
      kind: "log",
      level: "info",
      message: `Pushed clipboard (${text.length} chars) to ${dev.name}.`,
    });
  }

  async broadcastClipboard(text: string): Promise<void> {
    const activePeers = Array.from(this.devices.values()).filter(
      (d) => d.paired && d.connected
    );
    if (activePeers.length === 0) {
      this.emit({
        kind: "log",
        level: "warn",
        message: "Clipboard mesh broadcast skipped: no paired & connected peers.",
      });
      return;
    }

    const delivered = activePeers.filter((d) => !d.clipboardSyncPaused);
    const skipped = activePeers.filter((d) => d.clipboardSyncPaused);

    const summary: string[] = [];
    if (delivered.length > 0) {
      summary.push(`delivered to ${delivered.map((d) => d.name).join(", ")}`);
    }
    if (skipped.length > 0) {
      summary.push(`skipped (paused): ${skipped.map((d) => d.name).join(", ")}`);
    }

    this.emit({
      kind: "log",
      level: delivered.length > 0 ? "info" : "warn",
      message: `Broadcast clipboard (${text.length} chars) — ${summary.join("; ")}.`,
    });
  }

  async toggleClipboardPause(deviceId: string): Promise<void> {
    const dev = this.devices.get(deviceId);
    if (!dev) return;
    dev.clipboardSyncPaused = !dev.clipboardSyncPaused;
    this.emit({ kind: "device_updated", device: { ...dev } });
    this.emit({
      kind: "log",
      level: "info",
      message: dev.clipboardSyncPaused
        ? `Clipboard sync paused for ${dev.name}.`
        : `Clipboard sync resumed for ${dev.name}.`,
    });
  }

  async dismissNotification(targetDeviceId: string, notificationId: string): Promise<void> {
    const dev = this.devices.get(targetDeviceId);
    this.emit({ kind: "notification_dismissed", id: notificationId });
    if (dev) {
      this.emit({
        kind: "log",
        level: "info",
        message: `Dismissed notification ${notificationId} on ${dev.name}.`,
      });
    }
  }

  async triggerRing(targetDeviceId: string, active: boolean): Promise<void> {
    const dev = this.devices.get(targetDeviceId);
    if (!dev || !dev.paired) return;
    dev.ringing = active;
    this.emit({ kind: "ring_state", deviceId: targetDeviceId, active });
    this.emit({ kind: "device_updated", device: { ...dev } });
    this.emit({
      kind: "log",
      level: "info",
      message: active
        ? `Ring alert started on ${dev.name} (local audio chime).`
        : `Ring alert stopped on ${dev.name}.`,
    });
  }

  async sendUrl(targetDeviceId: string, url: string): Promise<void> {
    const dev = this.devices.get(targetDeviceId);
    if (!dev || !dev.paired) return;
    if (!isValidLocalUrl(url)) {
      this.emit({ kind: "log", level: "error", message: `Invalid URL: ${url}` });
      return;
    }
    this.emit({
      kind: "log",
      level: "info",
      message: `Opened ${url} on ${dev.name}'s local browser.`,
    });
  }

  async sendMediaControl(targetDeviceId: string, action: MediaAction): Promise<void> {
    const dev = this.devices.get(targetDeviceId);
    if (!dev || !dev.paired || !dev.media) return;

    const next = { ...dev.media, updatedAtMs: Date.now() };
    if (action === "play_pause") {
      next.isPlaying = !next.isPlaying;
    } else if (action === "next") {
      this.trackIndex = (this.trackIndex + 1) % TRACKS.length;
      next.title = TRACKS[this.trackIndex].title;
      next.artist = TRACKS[this.trackIndex].artist;
      next.isPlaying = true;
    } else if (action === "prev") {
      this.trackIndex = (this.trackIndex - 1 + TRACKS.length) % TRACKS.length;
      next.title = TRACKS[this.trackIndex].title;
      next.artist = TRACKS[this.trackIndex].artist;
      next.isPlaying = true;
    } else if (action === "volume_up") {
      next.volumePercent = Math.min(100, next.volumePercent + 10);
    } else if (action === "volume_down") {
      next.volumePercent = Math.max(0, next.volumePercent - 10);
    }

    dev.media = next;
    this.emit({ kind: "media_updated", state: next });
    this.emit({ kind: "device_updated", device: { ...dev } });
  }

  async sendFile(targetDeviceId: string, file: File): Promise<void> {
    const dev = this.devices.get(targetDeviceId);
    if (!dev || !dev.paired) {
      this.emit({
        kind: "log",
        level: "warn",
        message: "Select and pair a device before sending files.",
      });
      return;
    }

    const transferId = makeId("xfer");
    const chunkSize = DEFAULT_FILE_CHUNK_SIZE;
    const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));

    const item: FileTransferItem = {
      transferId,
      direction: "outbound",
      peerDeviceId: dev.deviceId,
      peerName: dev.name,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || "application/octet-stream",
      chunkSize,
      totalChunks,
      completedChunks: 0,
      bytesTransferred: 0,
      status: "transferring",
      startedAtMs: Date.now(),
    };

    this.transfers.set(transferId, item);
    this.emit({ kind: "transfer_updated", transfer: { ...item } });

    const buffer = await file.arrayBuffer();
    const sha256 = await computeSha256Hex(buffer);

    for (let i = 0; i < totalChunks; i++) {
      await new Promise((r) => setTimeout(r, totalChunks > 8 ? 65 : 160));
      const end = Math.min(file.size, (i + 1) * chunkSize);
      item.completedChunks = i + 1;
      item.bytesTransferred = end;
      this.emit({ kind: "transfer_updated", transfer: { ...item } });
    }

    item.status = "completed";
    item.sha256 = sha256;
    this.emit({ kind: "transfer_updated", transfer: { ...item } });
    this.emit({
      kind: "log",
      level: "info",
      message: `Sent ${file.name} (${totalChunks} chunks, SHA-256 ${sha256.slice(0, 12)}…) to ${dev.name}.`,
    });
  }

  async respondFileOffer(transferId: string, accept: boolean): Promise<void> {
    const item = this.transfers.get(transferId);
    if (!item) return;

    if (!accept) {
      item.status = "rejected";
      this.emit({ kind: "transfer_updated", transfer: { ...item } });
      return;
    }

    item.status = "transferring";
    this.emit({ kind: "transfer_updated", transfer: { ...item } });

    for (let i = 0; i < item.totalChunks; i++) {
      await new Promise((r) => setTimeout(r, 110));
      item.completedChunks = i + 1;
      item.bytesTransferred = Math.min(item.fileSize, (i + 1) * item.chunkSize);
      this.emit({ kind: "transfer_updated", transfer: { ...item } });
    }

    item.status = "completed";
    item.sha256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    this.emit({ kind: "transfer_updated", transfer: { ...item } });
    this.emit({
      kind: "log",
      level: "info",
      message: `Received ${item.fileName} from ${item.peerName} (verified).`,
    });
  }

  async replyNotification(
    targetDeviceId: string,
    notificationId: string,
    replyText: string
  ): Promise<void> {
    const dev = this.devices.get(targetDeviceId);
    this.emit({
      kind: "log",
      level: "info",
      message: `Sent quick reply "${replyText}" to ${dev?.name ?? targetDeviceId} (${notificationId}).`,
    });
  }

  async getLocalEndpoint(): Promise<{ host: string; port: number }> {
    return { host: "192.168.1.15", port: 47821 };
  }

  async connectByIp(host: string, port: number): Promise<void> {
    const trimmed = host.trim();
    if (!trimmed) return;
    const id = `ip-${trimmed}-${port}`;
    const peer: PeerDevice = {
      deviceId: id,
      name: `Android (${trimmed})`,
      platform: "android",
      host: trimmed,
      port,
      transport: "wifi",
      certFingerprint: "SHA256:4D:82:AA:10:C7:5E:91:04",
      capabilities: [
        "clipboard",
        "notifications",
        "ring",
        "battery",
        "url_open",
        "media",
        "file_transfer",
        "screen_mirror",
      ],
      paired: false,
      connected: false,
    };
    this.devices.set(id, peer);
    this.emit({ kind: "device_discovered", device: { ...peer } });
    this.emit({
      kind: "log",
      level: "info",
      message: `Added peer ${trimmed}:${port} via direct LAN IP.`,
    });
  }

  async startScreenMirror(
    deviceId: string,
    codec: VideoCodec
  ): Promise<MirrorSessionInfo> {
    const dev = this.devices.get(deviceId);
    this.emit({
      kind: "log",
      level: "info",
      message: `MediaProjection ${codec.toUpperCase()} stream started for ${dev?.name ?? deviceId} (zero ADB).`,
    });
    return {
      wsUrl: "",
      codec,
      deviceId,
    };
  }

  async sendMirrorInput(event: MirrorInputEvent): Promise<void> {
    if (event.kind === "touch" && event.action === 0) {
      this.emit({
        kind: "log",
        level: "info",
        message: `Dispatched touch (${(event.x * 100).toFixed(0)}%, ${(event.y * 100).toFixed(0)}%) via AccessibilityService.`,
      });
    } else if (event.kind === "system_action") {
      this.emit({
        kind: "log",
        level: "info",
        message: `Executed Android ${event.action.toUpperCase()} via AccessibilityService.`,
      });
    } else if (event.kind === "key" && event.action === 0) {
      this.emit({
        kind: "log",
        level: "info",
        message: `Forwarded keycode ${event.keycode} to Android.`,
      });
    }
  }

  // --- Helpers for live browser preview testing ---

  simulateIncomingPairRequest(peerId = "mock-pixel-9"): void {
    const dev = this.devices.get(peerId);
    const sessionId = makeId("inpair");
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    this.pendingPins.set(sessionId, { deviceId: peerId, pin });

    this.emit({
      kind: "incoming_pair_request",
      request: {
        sessionId,
        fromDeviceId: peerId,
        fromName: dev?.name ?? "Pixel 9 Pro (Mock Peer)",
        fromHost: dev?.host ?? "192.168.1.42",
        fromPlatform: dev?.platform ?? "android",
        pin,
        expiresAtMs: Date.now() + 120_000,
      },
    });
    this.emit({
      kind: "log",
      level: "info",
      message: `Incoming pair request from ${dev?.name ?? "Pixel 9 Pro"} (${dev?.host ?? "192.168.1.42"}). PIN: ${pin}`,
    });
  }

  simulateIncomingNotification(peerId = "mock-pixel-9"): void {
    const samples = [
      {
        appName: "Messages",
        title: "Alex Rivera",
        body: "Are we still testing Air-dock over local Wi-Fi?",
        canReply: true,
      },
      {
        appName: "Calendar",
        title: "Hardware Sync",
        body: "In 10 minutes • Local Desk",
        canReply: false,
      },
      {
        appName: "System",
        title: "USB Debugging",
        body: "Connected as MTP / ADB bridge",
        canReply: false,
      },
    ];
    const pick = samples[Math.floor(Math.random() * samples.length)];
    this.emit({
      kind: "notification_received",
      item: {
        id: makeId("notif"),
        originDeviceId: peerId,
        appName: pick.appName,
        title: pick.title,
        body: pick.body,
        timestampMs: Date.now(),
        dismissible: true,
        canReply: pick.canReply,
      },
    });
  }

  simulateIncomingCall(peerId = "mock-pixel-9"): void {
    const win = this.devices.get("mock-win-workstation");
    if (win?.media?.isPlaying) {
      win.media = { ...win.media, isPlaying: false, updatedAtMs: Date.now() };
      this.emit({ kind: "media_updated", state: { ...win.media } });
      this.emit({ kind: "device_updated", device: { ...win } });
    }
    this.emit({
      kind: "call_received",
      call: {
        deviceId: peerId,
        callerName: "Alex Rivera",
        callerNumber: "+1 (555) 014-8820",
        phase: "ringing",
        timestampMs: Date.now(),
      },
    });
    this.emit({
      kind: "log",
      level: "info",
      message: "Incoming Android call (Alex Rivera) → Windows SMTC auto-paused local media.",
    });
  }

  simulateIncomingClipboard(peerId = "mock-pixel-9"): void {
    const dev = this.devices.get(peerId);
    const snippets = [
      "https://192.168.1.42:8443/local-status",
      "adb reverse tcp:47821 tcp:47821",
      "SHA256:9F:4A:1C:88:E2:0B:7D:51",
    ];
    const text = snippets[Math.floor(Math.random() * snippets.length)];
    this.emit({
      kind: "clipboard_received",
      item: {
        id: makeId("clip"),
        originDeviceId: peerId,
        originDeviceName: dev?.name ?? "Mock Peer",
        contentType: "text/plain",
        text,
        timestampMs: Date.now(),
      },
    });
  }

  simulateIncomingFileOffer(peerId = "mock-pixel-9"): void {
    const dev = this.devices.get(peerId);
    const transferId = makeId("xfer");
    const fileSize = 512 * 1024;
    const chunkSize = DEFAULT_FILE_CHUNK_SIZE;
    const item: FileTransferItem = {
      transferId,
      direction: "inbound",
      peerDeviceId: peerId,
      peerName: dev?.name ?? "Mock Peer",
      fileName: `IMG_${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.jpg`,
      fileSize,
      mimeType: "image/jpeg",
      chunkSize,
      totalChunks: Math.ceil(fileSize / chunkSize),
      completedChunks: 0,
      bytesTransferred: 0,
      status: "pending_accept",
      startedAtMs: Date.now(),
    };
    this.transfers.set(transferId, item);
    this.emit({ kind: "transfer_updated", transfer: { ...item } });
  }
}
