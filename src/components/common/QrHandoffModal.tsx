import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { X, Copy, Check, Smartphone } from 'lucide-react';

interface QrHandoffModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  handoffUrl: string;
  subtitle?: string;
  warningNote?: string;
}

export const QrHandoffModal: React.FC<QrHandoffModalProps> = ({
  isOpen,
  onClose,
  title,
  handoffUrl,
  subtitle,
  warningNote,
}) => {
  const [copied, setCopied] = useState(false);
  const [targetAppMode, setTargetAppMode] = useState<'app' | 'web'>('app');

  if (!isOpen) return null;

  const finalUrl = (() => {
    if (targetAppMode === 'web') return handoffUrl;
    try {
      const u = new URL(handoffUrl);
      const cleanPath = u.pathname.replace(/^\/+/, '');
      return `avdhuttracker://${cleanPath}${u.search}${u.hash}`;
    } catch {
      return handoffUrl;
    }
  })();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(finalUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-indigo-500" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              PC ↔ Phone QR Handoff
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

        <div className="text-center space-y-1">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
            {title}
          </div>
          {subtitle && <div className="text-[11px] text-slate-500">{subtitle}</div>}
        </div>

        <div className="inline-flex w-full rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setTargetAppMode('app')}
            className={`flex-1 py-1.5 rounded-lg transition-colors ${
              targetAppMode === 'app' ? 'bg-indigo-600 text-white' : 'text-slate-500'
            }`}
          >
            Open Mobile App
          </button>
          <button
            type="button"
            onClick={() => setTargetAppMode('web')}
            className={`flex-1 py-1.5 rounded-lg transition-colors ${
              targetAppMode === 'web' ? 'bg-indigo-600 text-white' : 'text-slate-500'
            }`}
          >
            Open Web Browser
          </button>
        </div>

        <div className="flex justify-center p-4 rounded-2xl bg-white border border-slate-200">
          <QRCodeSVG value={finalUrl} size={184} includeMargin />
        </div>

        {warningNote && (
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-700 dark:text-amber-300">
            {warningNote}
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={finalUrl}
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-600 dark:text-slate-300"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
    </div>
  );
};
