import { Check, FileDown, X } from "lucide-react";
import type { FileTransferItem } from "@/services/transport";

interface FileOfferModalProps {
  offer: FileTransferItem;
  onAccept: (transferId: string) => void;
  onDecline: (transferId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function FileOfferModal({ offer, onAccept, onDecline }: FileOfferModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="file-offer-modal-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <FileDown className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="file-offer-modal-title"
                className="text-sm font-semibold text-slate-100"
              >
                Incoming File Offer
              </h3>
              <p className="text-xs text-slate-400">
                From <span className="font-medium text-slate-200">{offer.peerName}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDecline(offer.transferId)}
            aria-label="Decline file offer"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <p className="truncate text-sm font-medium text-slate-100" title={offer.fileName}>
            {offer.fileName}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-slate-900/90 px-2.5 py-1.5">
              <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                Size
              </span>
              <span className="font-medium text-slate-200">
                {formatBytes(offer.fileSize)}
              </span>
            </div>
            <div className="rounded-lg bg-slate-900/90 px-2.5 py-1.5">
              <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                Chunks
              </span>
              <span className="font-medium text-slate-200">
                {offer.totalChunks} {offer.totalChunks === 1 ? "chunk" : "chunks"}
              </span>
            </div>
          </div>
          {offer.mimeType && (
            <p className="mt-2 truncate text-[11px] text-slate-500">
              Type: {offer.mimeType}
            </p>
          )}
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => onDecline(offer.transferId)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-700"
          >
            <X className="h-3.5 w-3.5" />
            Decline
          </button>
          <button
            type="button"
            onClick={() => onAccept(offer.transferId)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <Check className="h-3.5 w-3.5" />
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
