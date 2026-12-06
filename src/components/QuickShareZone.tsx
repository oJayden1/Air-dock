import { useEffect, useRef, useState } from "react";
import { Check, CheckCircle2, FileUp, ShieldCheck, UploadCloud, X } from "lucide-react";
import type { FileTransferItem, PeerDevice } from "@/services/transport";
import { FileOfferModal } from "./FileOfferModal";

interface QuickShareZoneProps {
  pairedDevices: PeerDevice[];
  selectedDeviceId: string | null;
  transfers: FileTransferItem[];
  onSendFiles: (targetDeviceId: string, files: File[]) => void;
  onRespondOffer: (transferId: string, accept: boolean) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return "0 B/s";
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function QuickShareZone({
  pairedDevices,
  selectedDeviceId,
  transfers,
  onSendFiles,
  onRespondOffer,
}: QuickShareZoneProps) {
  const [dragging, setDragging] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const finalSpeedRef = useRef<Map<string, number>>(new Map());
  const inputRef = useRef<HTMLInputElement>(null);

  const hasActiveTransfer = transfers.some((t) => t.status === "transferring");

  useEffect(() => {
    if (!hasActiveTransfer) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [hasActiveTransfer]);

  useEffect(() => {
    const now = Date.now();
    for (const xfer of transfers) {
      if (xfer.status === "completed" && !finalSpeedRef.current.has(xfer.transferId)) {
        const elapsedSec = Math.max(0.1, (now - xfer.startedAtMs) / 1000);
        finalSpeedRef.current.set(xfer.transferId, xfer.bytesTransferred / elapsedSec);
      }
    }
  }, [transfers]);

  const targetId = selectedDeviceId ?? pairedDevices[0]?.deviceId ?? null;
  const targetDevice = pairedDevices.find((d) => d.deviceId === targetId);
  const pendingOffer =
    transfers.find((t) => t.status === "pending_accept" && t.direction === "inbound") ??
    transfers.find((t) => t.status === "pending_accept");

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !targetId) return;
    onSendFiles(targetId, Array.from(fileList));
  };

  const getTransferSpeed = (xfer: FileTransferItem): number | null => {
    if (xfer.status === "completed") {
      const cached = finalSpeedRef.current.get(xfer.transferId);
      if (cached !== undefined) return cached;
      const elapsedSec = Math.max(0.1, (nowMs - xfer.startedAtMs) / 1000);
      return xfer.bytesTransferred / elapsedSec;
    }
    if (xfer.status === "transferring") {
      const elapsedSec = Math.max(0.1, (nowMs - xfer.startedAtMs) / 1000);
      return xfer.bytesTransferred / elapsedSec;
    }
    return null;
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4">
      {pendingOffer && (
        <FileOfferModal
          offer={pendingOffer}
          onAccept={(id) => onRespondOffer(id, true)}
          onDecline={(id) => onRespondOffer(id, false)}
        />
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Quick Share</h2>
          <p className="text-xs text-slate-400">
            Chunked 64 KB binary transfer over local TLS WebSocket
          </p>
        </div>
        {targetDevice ? (
          <span className="rounded-full bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300 ring-1 ring-sky-500/30">
            Target: {targetDevice.name}
          </span>
        ) : (
          <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-400">
            No paired target
          </span>
        )}
      </div>

      {/* Drag & Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
          dragging
            ? "border-sky-400 bg-sky-500/10"
            : "border-slate-700/80 bg-slate-950/40 hover:border-slate-600 hover:bg-slate-950/70"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <UploadCloud className="h-7 w-7 text-sky-400" />
        <div>
          <p className="text-sm font-medium text-slate-200">
            Drop files here or click to browse
          </p>
          <p className="text-xs text-slate-500">
            Zero cloud upload • Direct LAN / USB-C transfer
          </p>
        </div>
      </div>

      {/* Active & Recent Transfers */}
      {transfers.length > 0 && (
        <div className="flex max-h-48 flex-col gap-2 overflow-y-auto pr-1">
          {transfers.map((xfer) => {
            const pct =
              xfer.fileSize > 0
                ? Math.min(100, Math.round((xfer.bytesTransferred / xfer.fileSize) * 100))
                : 100;
            const speed = getTransferSpeed(xfer);

            return (
              <div
                key={xfer.transferId}
                className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {xfer.status === "completed" ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <FileUp className="h-4 w-4 shrink-0 text-sky-400" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-xs font-medium text-slate-200">
                          {xfer.fileName}
                        </p>
                        {xfer.status === "completed" && xfer.sha256 && (
                          <span
                            title={`Verified SHA-256: ${xfer.sha256}`}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300 ring-1 ring-emerald-500/30"
                          >
                            <ShieldCheck className="h-3 w-3 text-emerald-400" />
                            SHA-256 {xfer.sha256.slice(0, 12)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {xfer.direction === "outbound" ? "To" : "From"} {xfer.peerName} •{" "}
                        {formatBytes(xfer.bytesTransferred)} / {formatBytes(xfer.fileSize)} (
                        {xfer.completedChunks}/{xfer.totalChunks} chunks)
                      </p>
                    </div>
                  </div>

                  {xfer.status === "pending_accept" ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onRespondOffer(xfer.transferId, true)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                      >
                        <Check className="h-3 w-3" /> Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => onRespondOffer(xfer.transferId, false)}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-300 hover:bg-slate-700"
                      >
                        <X className="h-3 w-3" /> Decline
                      </button>
                    </div>
                  ) : (
                    <div className="flex shrink-0 items-center gap-2 text-xs font-medium">
                      {speed !== null && (
                        <span className="font-mono text-[11px] text-sky-300">
                          {formatSpeed(speed)}
                        </span>
                      )}
                      <span
                        className={
                          xfer.status === "rejected"
                            ? "text-slate-400"
                            : xfer.status === "failed"
                              ? "text-rose-400"
                              : xfer.status === "completed"
                                ? "text-emerald-300"
                                : "text-slate-300"
                        }
                      >
                        {xfer.status === "rejected"
                          ? "Declined"
                          : xfer.status === "failed"
                            ? "Failed"
                            : `${pct}%`}
                      </span>
                    </div>
                  )}
                </div>

                {xfer.status !== "rejected" && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full transition-all duration-150 ${
                        xfer.status === "completed"
                          ? "bg-emerald-400"
                          : xfer.status === "failed"
                            ? "bg-rose-500"
                            : "bg-sky-400"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
