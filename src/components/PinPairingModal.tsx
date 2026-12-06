import { useState } from "react";
import { LockKeyhole, ShieldCheck, X } from "lucide-react";

interface PinPairingModalProps {
  deviceName: string;
  deviceId: string;
  sessionId: string;
  mockPin?: string;
  error?: string;
  onSubmit: (deviceId: string, sessionId: string, pin: string) => void;
  onCancel: () => void;
}

export function PinPairingModal({
  deviceName,
  deviceId,
  sessionId,
  mockPin,
  error,
  onSubmit,
  onCancel,
}: PinPairingModalProps) {
  const [pin, setPin] = useState("");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <LockKeyhole className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Pair with {deviceName}
              </h3>
              <p className="text-xs text-slate-400">
                Self-signed TLS • 6-digit PIN verification
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {mockPin && (
          <div className="mt-4 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
            Mock Peer PIN: <span className="font-mono font-bold tracking-widest">{mockPin}</span>
          </div>
        )}

        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(deviceId, sessionId, pin);
          }}
        >
          <label className="text-xs font-medium text-slate-300">
            Enter 6-digit PIN shown on peer device
          </label>
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="000000"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-center font-mono text-xl tracking-[0.4em] text-slate-100 outline-none focus:border-sky-400"
          />

          {error && <p className="text-xs text-rose-400">{error}</p>}

          <div className="mt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pin.length !== 6}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ShieldCheck className="h-4 w-4" />
              Verify & Pair
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
