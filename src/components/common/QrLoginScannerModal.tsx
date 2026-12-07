import React, { useEffect, useRef, useState } from 'react';
import { QrCode, X, Camera, CheckCircle2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../context/ToastContext';

interface QrLoginScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const QrLoginScannerModal: React.FC<QrLoginScannerModalProps> = ({ isOpen, onClose }) => {
  const { showToast } = useToast();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [approving, setApproving] = useState(false);
  const [approved, setApproved] = useState(false);

  const approvePairId = async (rawValue: string) => {
    let pairId = rawValue.trim();
    try {
      if (pairId.includes('pair=')) {
        const u = new URL(pairId);
        pairId = u.searchParams.get('pair') || pairId;
      }
    } catch {
      const m = pairId.match(/pair=([^&\s]+)/);
      if (m) pairId = decodeURIComponent(m[1]);
    }
    if (!pairId || !supabase || approving) return;

    setApproving(true);
    try {
      const { data } = await supabase.auth.getSession();
      const sess = data?.session;
      if (!sess) {
        setCameraError('Please sign in first on this phone.');
        return;
      }
      const ch = supabase.channel(`qr-login:${pairId}`);
      ch.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await ch.send({
            type: 'broadcast',
            event: 'session',
            payload: {
              access_token: sess.access_token,
              refresh_token: sess.refresh_token,
            },
          });
          setApproved(true);
          showToast({
            type: 'success',
            title: 'PC Logged In!',
            message: 'Session transferred via QR scanner.',
          });
          setTimeout(() => {
            supabase?.removeChannel(ch);
            onClose();
          }, 1200);
        }
      });
    } finally {
      setApproving(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setApproved(false);
    setCameraError('');
    let stopped = false;
    let rafId = 0;

    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const BarcodeDet = (window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => {
            detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
          };
        }).BarcodeDetector;

        if (!BarcodeDet) {
          setCameraError('Auto-scan unavailable in this browser — enter Pair ID below.');
          return;
        }

        const detector = new BarcodeDet({ formats: ['qr_code'] });
        const scanLoop = async () => {
          if (stopped || !videoRef.current) return;
          try {
            if (videoRef.current.readyState >= 2) {
              const codes = await detector.detect(videoRef.current);
              const val = codes[0]?.rawValue;
              if (val && val.includes('pair')) {
                await approvePairId(val);
                return;
              }
            }
          } catch {
            // ignore frame decode error
          }
          rafId = window.requestAnimationFrame(scanLoop);
        };
        rafId = window.requestAnimationFrame(scanLoop);
      } catch {
        setCameraError('Camera permission denied or unavailable — enter Pair ID below.');
      }
    };

    startCamera();

    return () => {
      stopped = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[95] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 shadow-2xl space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-indigo-500" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Scan Login QR (Log In PC)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-black border border-slate-800 flex items-center justify-center">
          <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
          <div className="absolute inset-8 border-2 border-indigo-400/80 rounded-2xl pointer-events-none" />
          {approved && (
            <div className="absolute inset-0 bg-emerald-600/85 flex flex-col items-center justify-center text-white gap-2">
              <CheckCircle2 className="w-10 h-10" />
              <span className="text-sm font-extrabold">Device Logged In!</span>
            </div>
          )}
        </div>

        {cameraError && (
          <p className="text-[11px] text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5 shrink-0" />
            {cameraError}
          </p>
        )}

        <div className="flex gap-2">
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Or paste Pair ID (pair-...)..."
            className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
          />
          <button
            type="button"
            disabled={approving || !manualCode.trim()}
            onClick={() => approvePairId(manualCode)}
            className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold disabled:opacity-50"
          >
            Approve
          </button>
        </div>
      </div>
    </div>
  );
};
