import { useEffect, useRef, useState } from "react";
import {
  MonitorSmartphone,
  MousePointerClick,
  Play,
  Square,
  Wifi,
} from "lucide-react";
import type { MirrorInputEvent, VideoCodec } from "@/protocol/schema";
import type { MirrorSessionInfo, PeerDevice } from "@/services/transport";

interface ScreenMirrorStageProps {
  selectedDevice: PeerDevice | null;
  isWindowsHost: boolean;
  mockMode: boolean;
  onAdbPair: (address: string, pairingCode: string) => Promise<string>;
  onAdbConnect: (address: string) => Promise<string>;
  onStartMirror: (adbSerial: string, codec: VideoCodec) => Promise<MirrorSessionInfo>;
  onSendInput: (event: MirrorInputEvent) => Promise<void>;
}

export function ScreenMirrorStage({
  selectedDevice,
  isWindowsHost,
  mockMode,
  onAdbPair,
  onAdbConnect,
  onStartMirror,
  onSendInput,
}: ScreenMirrorStageProps) {
  const [mirrorActive, setMirrorActive] = useState(false);
  const [inputControl, setInputControl] = useState(true);
  const [codec, setCodec] = useState<VideoCodec>("h264");
  const [adbAddress, setAdbAddress] = useState("192.168.1.42:5555");
  const [pairingCode, setPairingCode] = useState("");
  const [session, setSession] = useState<MirrorSessionInfo | null>(null);
  const [pointerDown, setPointerDown] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);

  const stageEnabled = isWindowsHost || mockMode;
  const canStream = stageEnabled && Boolean(selectedDevice?.paired);

  // WebCodecs VideoDecoder loop when connected to a live scrcpy WebSocket
  useEffect(() => {
    if (!mirrorActive || !session?.wsUrl) return;
    if (typeof VideoDecoder === "undefined") return;

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const decoder = new VideoDecoder({
      output: (frame) => {
        if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) {
          canvas.width = frame.displayWidth;
          canvas.height = frame.displayHeight;
        }
        ctx.drawImage(frame, 0, 0);
        frame.close();
      },
      error: () => {
        // Ignore transient decode errors during stream startup
      },
    });

    decoder.configure({
      codec: session.codec === "h265" ? "hev1.1.6.L93.B0" : "avc1.42E01E",
      optimizeForLatency: true,
    });

    const ws = new WebSocket(session.wsUrl);
    ws.binaryType = "arraybuffer";
    ws.onmessage = (evt) => {
      if (!(evt.data instanceof ArrayBuffer) || evt.data.byteLength <= 12) return;
      const view = new DataView(evt.data);
      const hi = view.getUint32(0, false);
      const isKeyframe = (hi & 0x40000000) !== 0;
      const payload = new Uint8Array(evt.data, 12);
      const chunk = new EncodedVideoChunk({
        type: isKeyframe ? "key" : "delta",
        timestamp: performance.now() * 1000,
        data: payload,
      });
      if (decoder.state === "configured") {
        decoder.decode(chunk);
      }
    };

    return () => {
      ws.close();
      if (decoder.state !== "closed") {
        decoder.close();
      }
    };
  }, [mirrorActive, session]);

  const handleToggleMirror = async () => {
    if (mirrorActive) {
      setMirrorActive(false);
      setSession(null);
      return;
    }
    const serial = selectedDevice?.deviceId ?? adbAddress;
    const info = await onStartMirror(serial, codec);
    setSession(info);
    setMirrorActive(true);
  };

  const emitTouch = (
    action: 0 | 1 | 2,
    clientX: number,
    clientY: number,
    rect: DOMRect
  ) => {
    if (!inputControl || !mirrorActive) return;
    const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    void onSendInput({
      kind: "touch",
      action,
      x,
      y,
      screen_width: 1080,
      screen_height: 2400,
    });
  };

  return (
    <section className="flex h-full flex-col gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MonitorSmartphone className="h-4 w-4 text-sky-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Screen Mirror Stage
            </h2>
            <p className="text-[11px] text-slate-400">
              Windows-only • WebCodecs {codec.toUpperCase()} over local ADB/scrcpy
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Video codec"
            value={codec}
            onChange={(e) => setCodec(e.target.value as VideoCodec)}
            disabled={mirrorActive}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200 outline-none"
          >
            <option value="h264">H.264</option>
            <option value="h265">H.265</option>
          </select>

          <button
            type="button"
            disabled={!canStream}
            onClick={() => setInputControl((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium ring-1 transition disabled:opacity-40 ${
              inputControl
                ? "bg-sky-500/15 text-sky-300 ring-sky-500/30"
                : "bg-slate-800 text-slate-400 ring-slate-700"
            }`}
          >
            <MousePointerClick className="h-3.5 w-3.5" />
            Input {inputControl ? "On" : "Off"}
          </button>

          <button
            type="button"
            disabled={!canStream}
            onClick={() => void handleToggleMirror()}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              mirrorActive
                ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/30"
                : "bg-sky-500 text-slate-950 hover:bg-sky-400"
            }`}
          >
            {mirrorActive ? (
              <>
                <Square className="h-3.5 w-3.5" /> Stop Mirror
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" /> Start Mirror
              </>
            )}
          </button>
        </div>
      </div>

      {/* Wireless ADB Pair / Connect Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-2.5 py-2">
        <Wifi className="h-3.5 w-3.5 shrink-0 text-sky-400" />
        <input
          type="text"
          value={adbAddress}
          onChange={(e) => setAdbAddress(e.target.value)}
          placeholder="IP:Port (192.168.1.42:5555)"
          className="min-w-[140px] flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-200 outline-none focus:border-sky-500"
        />
        <input
          type="text"
          value={pairingCode}
          onChange={(e) => setPairingCode(e.target.value)}
          placeholder="Pair code"
          className="w-24 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-200 outline-none focus:border-sky-500"
        />
        <button
          type="button"
          disabled={!adbAddress.trim() || !pairingCode.trim()}
          onClick={() => void onAdbPair(adbAddress, pairingCode)}
          className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
        >
          ADB Pair
        </button>
        <button
          type="button"
          disabled={!adbAddress.trim()}
          onClick={() => void onAdbConnect(adbAddress)}
          className="rounded-lg bg-sky-500/20 px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/30 disabled:opacity-40"
        >
          ADB Connect
        </button>
      </div>

      {/* Stage Canvas */}
      <div
        tabIndex={0}
        onKeyDown={(e) => {
          if (!inputControl || !mirrorActive) return;
          const keycode = e.key === "Enter" ? 66 : e.key === "Backspace" ? 67 : e.keyCode;
          void onSendInput({ kind: "key", action: 0, keycode, metastate: 0 });
        }}
        className="relative flex flex-1 min-h-[220px] items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-slate-950 outline-none focus:border-sky-500/50"
      >
        {!stageEnabled ? (
          <div className="max-w-xs p-4 text-center">
            <p className="text-xs font-semibold text-amber-300">
              Windows Host Only
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Screen mirroring is active on Windows desktop hosts. Enable Local
              Loopback / Mock Peer to preview the stage.
            </p>
          </div>
        ) : !selectedDevice?.paired ? (
          <p className="text-xs text-slate-500">
            Select and pair a device to launch the screen mirror stage.
          </p>
        ) : mirrorActive ? (
          session?.wsUrl ? (
            <canvas
              ref={canvasRef}
              onMouseDown={(e) => {
                setPointerDown(true);
                emitTouch(0, e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
              }}
              onMouseUp={(e) => {
                setPointerDown(false);
                emitTouch(1, e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
              }}
              onMouseMove={(e) => {
                if (pointerDown) {
                  emitTouch(2, e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
                }
              }}
              className="h-full w-full cursor-crosshair object-contain"
            />
          ) : (
            <div
              onMouseDown={(e) => {
                setPointerDown(true);
                emitTouch(0, e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
              }}
              onMouseUp={(e) => {
                setPointerDown(false);
                emitTouch(1, e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
              }}
              className="flex h-full w-full cursor-crosshair flex-col items-center justify-between bg-gradient-to-br from-slate-900 via-slate-950 to-sky-950/30 p-4"
            >
              <div className="flex w-full items-center justify-between text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-mono text-emerald-400">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                  LIVE • 1080×2400 @ 60fps ({codec.toUpperCase()})
                </span>
                <span className="font-mono">
                  {selectedDevice.transport.toUpperCase()} • 0.8ms RTT
                </span>
              </div>

              <div className="flex flex-col items-center gap-2 text-center">
                <div className="flex h-36 w-24 flex-col items-center justify-between rounded-2xl border-2 border-slate-700 bg-slate-900/90 p-2 shadow-xl">
                  <div className="h-1 w-8 rounded-full bg-slate-700" />
                  <div className="text-[10px] font-medium text-sky-300">
                    {selectedDevice.name}
                  </div>
                  <div className="h-1 w-6 rounded-full bg-slate-700" />
                </div>
                <p className="text-xs text-slate-400">
                  WebCodecs stage ({inputControl ? "Click/Keyboard forwarded" : "View only"})
                </p>
              </div>

              <div className="text-[11px] text-slate-500">
                Direct local socket • Zero cloud relay
              </div>
            </div>
          )
        ) : (
          <div className="p-4 text-center">
            <p className="text-xs font-medium text-slate-300">
              Ready to mirror {selectedDevice.name}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Click Start Mirror to stream {codec.toUpperCase()} over{" "}
              {selectedDevice.transport.toUpperCase()} / ADB
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
