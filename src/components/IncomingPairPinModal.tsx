import { CheckCircle2, Laptop, ShieldAlert, Smartphone, X } from "lucide-react";
import type { IncomingPairRequest } from "@/services/transport";

interface IncomingPairPinModalProps {
  request: IncomingPairRequest;
  onAccept: (sessionId: string) => void;
  onDismiss: (sessionId: string) => void;
}

function formatPinGrouped(pin: string): string {
  const digits = pin.replace(/\D/g, "").slice(0, 6);
  if (digits.length === 6) {
    return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  }
  return digits;
}

export function IncomingPairPinModal({
  request,
  onAccept,
  onDismiss,
}: IncomingPairPinModalProps) {
  const PeerIcon = request.fromPlatform === "android" ? Smartphone : Laptop;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border border-sky-500/40 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <PeerIcon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Incoming Pairing Request
              </h3>
              <p className="text-xs text-slate-400">
                {request.fromName} • <span className="font-mono">{request.fromHost}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss pairing request"
            onClick={() => onDismiss(request.sessionId)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/90 px-4 py-5 text-center">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Enter this 6-digit PIN on {request.fromName}
          </p>
          <p
            data-testid="incoming-pair-pin"
            className="mt-2 font-mono text-4xl font-bold tracking-widest text-sky-300"
          >
            {formatPinGrouped(request.pin)}
          </p>
        </div>

        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          Verify the device name & IP before sharing this PIN over your LAN.
        </p>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => onDismiss(request.sessionId)}
            className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-700"
          >
            Dismiss
          </button>
          <button
            type="button"
            onClick={() => onAccept(request.sessionId)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
          >
            <CheckCircle2 className="h-4 w-4" />
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
