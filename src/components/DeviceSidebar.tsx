import { useState } from "react";
import {
  BatteryCharging,
  BatteryMedium,
  BellRing,
  ClipboardCheck,
  ClipboardX,
  ExternalLink,
  Laptop,
  Pause,
  Play,
  Radio,
  Send,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Smartphone,
  Unlink,
  Usb,
  Wifi,
  X,
} from "lucide-react";
import { isValidLocalUrl, type MediaAction } from "@/protocol/schema";
import type { LocalEndpoint, PeerDevice } from "@/services/transport";

interface DeviceSidebarProps {
  devices: PeerDevice[];
  selectedDeviceId: string | null;
  localEndpoint?: LocalEndpoint | null;
  onSelectDevice: (deviceId: string) => void;
  onRequestPair: (deviceId: string) => void;
  onUnpair: (deviceId: string) => void;
  onTriggerRing: (deviceId: string, active: boolean) => void;
  onMediaControl: (deviceId: string, action: MediaAction) => void;
  onToggleClipboardPause?: (deviceId: string) => void;
  onSendUrl?: (deviceId: string, url: string) => void;
  onConnectByIp?: (host: string, port: number) => void;
}

function TransportBadge({ transport }: { transport: PeerDevice["transport"] }) {
  const Icon = transport === "usb" ? Usb : transport === "loopback" ? Radio : Wifi;
  const label =
    transport === "usb"
      ? "USB"
      : transport === "hotspot"
        ? "Hotspot"
        : transport === "loopback"
          ? "Loopback"
          : "Wi-Fi";

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-800/90 px-2 py-0.5 text-[11px] font-medium text-slate-300 ring-1 ring-slate-700/70">
      <Icon className="h-3 w-3 text-sky-400" />
      {label}
    </span>
  );
}

export function DeviceSidebar({
  devices,
  selectedDeviceId,
  localEndpoint,
  onSelectDevice,
  onRequestPair,
  onUnpair,
  onTriggerRing,
  onMediaControl,
  onToggleClipboardPause,
  onSendUrl,
  onConnectByIp,
}: DeviceSidebarProps) {
  const [openUrlDeviceId, setOpenUrlDeviceId] = useState<string | null>(null);
  const [urlDrafts, setUrlDrafts] = useState<Record<string, string>>({});
  const [ipDraft, setIpDraft] = useState("");

  const paired = devices.filter((d) => d.paired);
  const discovered = devices.filter((d) => !d.paired);

  return (
    <aside className="flex h-full flex-col gap-4 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Paired Devices
          </h2>
          <p className="text-[11px] text-slate-500">
            {localEndpoint
              ? `This device: ${localEndpoint.host}:${localEndpoint.port}`
              : "_localconnect._tcp.local"}
          </p>
        </div>
        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-300">
          {paired.length}
        </span>
      </div>

      {onConnectByIp && (
        <form
          className="flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            const raw = ipDraft.trim();
            if (!raw) return;
            const [host, portStr] = raw.split(":");
            const port = portStr ? parseInt(portStr, 10) || 47821 : 47821;
            onConnectByIp(host, port);
            setIpDraft("");
          }}
        >
          <input
            type="text"
            value={ipDraft}
            onChange={(e) => setIpDraft(e.target.value)}
            placeholder="Connect by IP (e.g. 192.168.1.42)"
            className="min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 placeholder:text-slate-500 outline-none focus:border-sky-500"
          />
          <button
            type="submit"
            disabled={!ipDraft.trim()}
            className="shrink-0 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
          >
            Add IP
          </button>
        </form>
      )}

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto pr-1">
        {paired.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-4 text-center text-xs text-slate-400">
            No paired devices yet. Pair a discovered peer below using a 6-digit PIN.
          </div>
        ) : (
          paired.map((device) => {
            const isSelected = device.deviceId === selectedDeviceId;
            const DeviceIcon = device.platform === "android" ? Smartphone : Laptop;
            const BatteryIcon = device.battery?.isCharging ? BatteryCharging : BatteryMedium;
            const clipboardPaused = Boolean(
              (device as PeerDevice & { clipboardSyncPaused?: boolean }).clipboardSyncPaused
            );
            const isUrlOpen = openUrlDeviceId === device.deviceId;
            const urlDraft = urlDrafts[device.deviceId] ?? "";
            const isUrlValid = isValidLocalUrl(urlDraft);

            return (
              <div
                key={device.deviceId}
                onClick={() => onSelectDevice(device.deviceId)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") onSelectDevice(device.deviceId);
                }}
                className={`group cursor-pointer rounded-xl border p-3 transition ${
                  isSelected
                    ? "border-sky-500/60 bg-slate-800/70 shadow-sm shadow-sky-950/40"
                    : "border-slate-800 bg-slate-950/40 hover:border-slate-700"
                }`}
              >
                {/* Header: Device identity, transport & battery pill, unpair */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-sky-400">
                      <DeviceIcon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-slate-100">
                          {device.name}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <TransportBadge transport={device.transport} />
                        {device.battery && (
                          <span
                            title={`${device.battery.level}%${device.battery.isCharging ? " (Charging)" : ""}`}
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${
                              device.battery.isCharging
                                ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30"
                                : "bg-slate-800 text-slate-300 ring-slate-700"
                            }`}
                          >
                            <BatteryIcon className="h-3 w-3" />
                            {device.battery.level}%
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    title="Unpair device"
                    aria-label={`Unpair ${device.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUnpair(device.deviceId);
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="shrink-0 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-800 hover:text-rose-400"
                  >
                    <Unlink className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Compact Quick Actions: Ring Phone, Clipboard Sync Pause, Open Link */}
                <div
                  className="mt-2.5 flex flex-wrap items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    aria-pressed={Boolean(device.ringing)}
                    title={device.ringing ? "Stop ring alert" : "Ring device"}
                    onClick={() => onTriggerRing(device.deviceId, !device.ringing)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                      device.ringing
                        ? "animate-pulse bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50"
                        : "bg-slate-900/90 text-slate-300 ring-1 ring-slate-800 hover:bg-slate-800 hover:text-slate-100"
                    }`}
                  >
                    <BellRing className="h-3 w-3" />
                    {device.ringing ? "Ringing" : "Ring"}
                  </button>

                  <button
                    type="button"
                    aria-pressed={clipboardPaused}
                    title={
                      clipboardPaused
                        ? "Resume clipboard sync for this device"
                        : "Pause clipboard sync for this device"
                    }
                    onClick={() => onToggleClipboardPause?.(device.deviceId)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                      clipboardPaused
                        ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/25"
                        : "bg-slate-900/90 text-slate-300 ring-1 ring-slate-800 hover:bg-slate-800 hover:text-slate-100"
                    }`}
                  >
                    {clipboardPaused ? (
                      <ClipboardX className="h-3 w-3" />
                    ) : (
                      <ClipboardCheck className="h-3 w-3 text-sky-400" />
                    )}
                    {clipboardPaused ? "Sync Paused" : "Pause Sync"}
                  </button>

                  <button
                    type="button"
                    aria-expanded={isUrlOpen}
                    title="Send a link to open on this device"
                    onClick={() =>
                      setOpenUrlDeviceId((curr) =>
                        curr === device.deviceId ? null : device.deviceId
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                      isUrlOpen
                        ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/40"
                        : "bg-slate-900/90 text-slate-300 ring-1 ring-slate-800 hover:bg-slate-800 hover:text-slate-100"
                    }`}
                  >
                    <ExternalLink className="h-3 w-3" />
                    Open Link
                  </button>
                </div>

                {/* Inline Open Link Popover */}
                {isUrlOpen && (
                  <form
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!isUrlValid) return;
                      onSendUrl?.(device.deviceId, urlDraft.trim());
                      setUrlDrafts((prev) => ({ ...prev, [device.deviceId]: "" }));
                      setOpenUrlDeviceId(null);
                    }}
                    className="mt-2 rounded-lg border border-slate-800 bg-slate-900/95 p-2"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        autoFocus
                        value={urlDraft}
                        onChange={(e) =>
                          setUrlDrafts((prev) => ({
                            ...prev,
                            [device.deviceId]: e.target.value,
                          }))
                        }
                        placeholder="https:// or http://..."
                        aria-label={`URL to open on ${device.name}`}
                        className="min-w-0 flex-1 rounded-md border border-slate-700/80 bg-slate-950/80 px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
                      />
                      <button
                        type="submit"
                        disabled={!isUrlValid}
                        title="Open URL on device"
                        aria-label="Send URL"
                        className="inline-flex shrink-0 items-center justify-center rounded-md bg-sky-500 p-1.5 text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Send className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Close"
                        aria-label="Close Open Link"
                        onClick={() => setOpenUrlDeviceId(null)}
                        className="inline-flex shrink-0 items-center justify-center rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                    {urlDraft.trim().length > 0 && !isUrlValid && (
                      <p className="mt-1 text-[10px] text-rose-400">
                        Enter a valid http:// or https:// URL
                      </p>
                    )}
                  </form>
                )}

                {/* Compact Media Controls */}
                {device.media && (
                  <div
                    className="mt-2.5 flex items-center justify-between gap-2 rounded-lg bg-slate-900/90 px-2.5 py-2 ring-1 ring-slate-800"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-200">
                        {device.media.title}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">
                        {device.media.artist}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label="Previous track"
                        onClick={() => onMediaControl(device.deviceId, "prev")}
                        className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                      >
                        <SkipBack className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={device.media.isPlaying ? "Pause" : "Play"}
                        onClick={() => onMediaControl(device.deviceId, "play_pause")}
                        className="rounded-md bg-sky-500/20 p-1.5 text-sky-300 hover:bg-sky-500/30"
                      >
                        {device.media.isPlaying ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label="Next track"
                        onClick={() => onMediaControl(device.deviceId, "next")}
                        className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* Discovered Nearby Peers */}
        {discovered.length > 0 && (
          <div className="mt-2 border-t border-slate-800/80 pt-3">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Nearby Unpaired
            </h3>
            <div className="flex flex-col gap-2">
              {discovered.map((device) => {
                const DeviceIcon = device.platform === "android" ? Smartphone : Laptop;
                return (
                  <div
                    key={device.deviceId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/50 p-2.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <DeviceIcon className="h-4 w-4 shrink-0 text-slate-400" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-200">
                          {device.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {device.host}:{device.port}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRequestPair(device.deviceId)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Pair
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
