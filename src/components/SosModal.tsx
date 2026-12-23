import { useEffect, useRef, useState } from 'react';
import { PhoneCall, ShieldCheck, XCircle, AlertTriangle, MapPin } from 'lucide-react';
import type { SosAlertItem } from '../types.ts';
import { speakWarning } from '../lib/voice.ts';

interface SosModalProps {
  alert: SosAlertItem;
  voiceEnabled: boolean;
  voiceVolume: number;
  onCancel: () => Promise<void>;
  onConfirmSafe: () => Promise<void>;
  onFinalize: () => Promise<void>;
  onClose: () => void;
}

export function SosModal({
  alert,
  voiceEnabled,
  voiceVolume,
  onCancel,
  onConfirmSafe,
  onFinalize,
  onClose,
}: SosModalProps) {
  const [remaining, setRemaining] = useState<number>(() => {
    const end = new Date(alert.countdownEndsAt).getTime();
    return Math.max(0, Math.ceil((end - Date.now()) / 1000));
  });
  const [busy, setBusy] = useState(false);

  const announcedStartRef = useRef(false);
  const announcedTenRef = useRef(false);
  const announcedTriggerRef = useRef(false);
  const finalizedRef = useRef(false);

  useEffect(() => {
    if (alert.status === 'countdown' && !announcedStartRef.current) {
      announcedStartRef.current = true;
      speakWarning(
        'SOS activated. Emergency alert will be sent in 30 seconds. Press cancel if you are safe.',
        voiceEnabled,
        voiceVolume,
        true,
      );
    }
  }, [alert.status, voiceEnabled, voiceVolume]);

  useEffect(() => {
    if (alert.status !== 'countdown') return;

    const tick = () => {
      const end = new Date(alert.countdownEndsAt).getTime();
      const secs = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setRemaining(secs);

      if (secs === 10 && !announcedTenRef.current) {
        announcedTenRef.current = true;
        speakWarning('10 seconds remaining.', voiceEnabled, voiceVolume, true);
      }

      if (secs <= 0 && !finalizedRef.current) {
        finalizedRef.current = true;
        if (!announcedTriggerRef.current) {
          announcedTriggerRef.current = true;
          speakWarning('Emergency notification triggered.', voiceEnabled, voiceVolume, true);
        }
        void onFinalize();
      }
    };

    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [alert.status, alert.countdownEndsAt, voiceEnabled, voiceVolume, onFinalize]);

  const mapUrl = `https://www.google.com/maps?q=${alert.latitude},${alert.longitude}`;
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const progressOffset = circumference * (1 - Math.min(30, Math.max(0, remaining)) / 30);

  const handleAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div
          className={`px-6 py-5 text-white flex items-center justify-between gap-4 ${
            alert.status === 'cancelled' || alert.status === 'safe_confirmed'
              ? 'bg-emerald-700'
              : 'bg-red-700'
          }`}
        >
          <div>
            <p className="text-xs font-mono text-white/85">
              {alert.alertCode} {alert.isDemo ? '· DEMO MODE' : ''}
            </p>
            <h2 id="sos-modal-title" className="text-xl font-bold mt-0.5">
              {alert.status === 'countdown' && 'SOS countdown active'}
              {alert.status === 'active' && 'Emergency contact alert triggered'}
              {alert.status === 'cancelled' && 'SOS alert cancelled'}
              {alert.status === 'safe_confirmed' && 'Safe status confirmed'}
              {alert.status === 'resolved' && 'SOS alert resolved'}
            </h2>
          </div>
          <AlertTriangle className="h-7 w-7 shrink-0 text-white/90" />
        </div>

        <div className="p-6 space-y-5">
          {alert.status === 'countdown' && (
            <div className="flex flex-col items-center justify-center py-5 bg-red-50/70 rounded-xl border border-red-200/80">
              <div className="relative h-36 w-36 flex items-center justify-center">
                <svg className="h-36 w-36 -rotate-90" viewBox="0 0 132 132">
                  <circle
                    cx="66"
                    cy="66"
                    r={radius}
                    fill="none"
                    stroke="#FECACA"
                    strokeWidth="8"
                  />
                  <circle
                    cx="66"
                    cy="66"
                    r={radius}
                    fill="none"
                    stroke="#B91C1C"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={progressOffset}
                    className="transition-[stroke-dashoffset] duration-200 ease-linear"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-4xl font-bold text-red-700 tabular-nums">
                    {remaining}s
                  </span>
                  <span className="text-[11px] font-medium text-red-900/70">remaining</span>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-red-950 mt-3 px-6 text-center leading-relaxed">
                Tracked on the server. Cancel or confirm you are safe to stop notifications to your
                emergency contacts.
              </p>
            </div>
          )}

          {alert.status === 'active' && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-950">
              <p className="font-semibold">Emergency-contact notification workflow activated</p>
              <p className="mt-1 text-amber-900">{alert.notificationStatus}</p>
              <p className="mt-2 text-xs text-amber-800">
                Contact alerts are separate from official police or ambulance dispatch. Use the 112
                button below for immediate official emergency dispatch in India.
              </p>
            </div>
          )}

          {(alert.status === 'cancelled' || alert.status === 'safe_confirmed') && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-950">
              <p className="font-semibold">{alert.responseStatus}</p>
              <p className="mt-1 text-emerald-800">{alert.notificationStatus}</p>
            </div>
          )}

          <div className="space-y-2.5 text-sm text-slate-700 border-t border-b border-slate-200 py-4">
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">User</span>
              <span className="font-medium text-slate-900">{alert.userName}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Location</span>
              <span className="font-medium text-slate-900 text-right">{alert.address}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Coordinates</span>
              <span className="font-mono text-xs text-slate-900 tabular-nums">
                {alert.latitude.toFixed(5)}, {alert.longitude.toFixed(5)}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Activated</span>
              <span className="font-mono text-xs text-slate-900 tabular-nums">
                {new Date(alert.activatedAt).toLocaleString()}
              </span>
            </div>
            <div className="pt-1 flex justify-end">
              <a
                href={mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
              >
                <MapPin className="h-3.5 w-3.5" />
                Open location link in Google Maps
              </a>
            </div>
          </div>

          <a
            href="tel:112"
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-navy-950 px-5 py-3.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
          >
            <PhoneCall className="h-4 w-4 text-red-400" />
            Call 112 Immediately (Official India Emergency)
          </a>

          {alert.status === 'countdown' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAction(onCancel)}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                <XCircle className="h-4 w-4 text-slate-600" />
                Cancel SOS
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAction(onConfirmSafe)}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                I Am Safe
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-50 transition-colors"
            >
              Close Alert Window
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
