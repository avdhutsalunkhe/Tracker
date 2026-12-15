import React, { useEffect, useState } from 'react';
import { Clock, Minus, Plus, X } from 'lucide-react';

export interface EasyTimePreset {
  label: string;
  value: string; // HH:mm
}

interface EasyTimeFieldProps {
  value?: string; // HH:mm (24-hour)
  onChange: (nextValue: string) => void;
  title?: string;
  presets?: EasyTimePreset[];
  allowClear?: boolean;
}

const DEFAULT_PRESETS: EasyTimePreset[] = [
  { label: '9:00 AM', value: '09:00' },
  { label: '9:30 AM', value: '09:30' },
  { label: '10:00 AM', value: '10:00' },
  { label: '1:00 PM', value: '13:00' },
  { label: '1:30 PM', value: '13:30' },
  { label: '2:00 PM', value: '14:00' },
  { label: '6:00 PM', value: '18:00' },
  { label: '6:30 PM', value: '18:30' },
];

const HOURS_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MINUTE_STEPS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

export function format12Hour(hhmm?: string): string {
  if (!hhmm || !hhmm.includes(':')) return 'Tap to Set';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 'Tap to Set';
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function parseHHmm(hhmm?: string): { hour12: number; minute: number; period: 'AM' | 'PM' } {
  if (!hhmm || !hhmm.includes(':')) {
    const now = new Date();
    const h = now.getHours();
    return {
      hour12: h % 12 === 0 ? 12 : h % 12,
      minute: now.getMinutes(),
      period: h >= 12 ? 'PM' : 'AM',
    };
  }
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) {
    return { hour12: 9, minute: 30, period: 'AM' };
  }
  return {
    hour12: h % 12 === 0 ? 12 : h % 12,
    minute: m,
    period: h >= 12 ? 'PM' : 'AM',
  };
}

function to24HourString(hour12: number, minute: number, period: 'AM' | 'PM'): string {
  let h24 = hour12 % 12;
  if (period === 'PM') h24 += 12;
  return `${String(h24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function getNowHHmm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function shiftHHmm(hhmm: string | undefined, deltaMins: number): string {
  const base = hhmm && hhmm.includes(':') ? hhmm : getNowHHmm();
  const [hStr, mStr] = base.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return getNowHHmm();
  const total = ((h * 60 + m + deltaMins) % 1440 + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export const EasyTimeField: React.FC<EasyTimeFieldProps> = ({
  value,
  onChange,
  title = 'Pick Time',
  presets = DEFAULT_PRESETS,
  allowClear = true,
}) => {
  const [open, setOpen] = useState(false);
  const parsed = parseHHmm(value);
  const [draftHour, setDraftHour] = useState(parsed.hour12);
  const [draftMinute, setDraftMinute] = useState(parsed.minute);
  const [draftPeriod, setDraftPeriod] = useState<'AM' | 'PM'>(parsed.period);

  useEffect(() => {
    if (open) {
      const p = parseHHmm(value);
      setDraftHour(p.hour12);
      setDraftMinute(p.minute);
      setDraftPeriod(p.period);
    }
  }, [open, value]);

  const applyDraft = (h = draftHour, m = draftMinute, p = draftPeriod) => {
    onChange(to24HourString(h, m, p));
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-left transition-all active:scale-[0.98] ${
          value
            ? 'bg-white dark:bg-slate-950 border-indigo-200 dark:border-indigo-800/70 text-slate-900 dark:text-slate-100 shadow-xs'
            : 'bg-white/80 dark:bg-slate-950/70 border-slate-200 dark:border-slate-700 text-slate-400 hover:border-indigo-400'
        }`}
      >
        <span className="text-xs font-bold tabular-nums truncate">
          {value ? format12Hour(value) : '--:--'}
        </span>
        <Clock className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
      </button>

      {/* Large-Button Visual Time Picker Modal (No Scroll Wheels!) */}
      {open && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-4 sm:p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {title}
                </div>
                <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums mt-0.5">
                  {draftHour}:{String(draftMinute).padStart(2, '0')} {draftPeriod}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const shifted = shiftHHmm(to24HourString(draftHour, draftMinute, draftPeriod), -15);
                    const p = parseHHmm(shifted);
                    setDraftHour(p.hour12);
                    setDraftMinute(p.minute);
                    setDraftPeriod(p.period);
                    onChange(shifted);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  -15m
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const shifted = shiftHHmm(to24HourString(draftHour, draftMinute, draftPeriod), 15);
                    const p = parseHHmm(shifted);
                    setDraftHour(p.hour12);
                    setDraftMinute(p.minute);
                    setDraftPeriod(p.period);
                    onChange(shifted);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  +15m
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 1-Tap Common Times */}
            {presets.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-500">Quick 1-Tap Times</div>
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((preset) => {
                    const active = value === preset.value;
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => {
                          onChange(preset.value);
                          setOpen(false);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      onChange(getNowHHmm());
                      setOpen(false);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
                  >
                    Right Now
                  </button>
                </div>
              </div>
            )}

            {/* Big AM / PM Selector */}
            <div className="grid grid-cols-2 gap-2">
              {(['AM', 'PM'] as const).map((period) => (
                <button
                  key={period}
                  type="button"
                  onClick={() => {
                    setDraftPeriod(period);
                    applyDraft(draftHour, draftMinute, period);
                  }}
                  className={`py-2.5 rounded-xl text-sm font-black border transition-all ${
                    draftPeriod === period
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {period === 'AM' ? 'AM (Morning)' : 'PM (Afternoon / Eve)'}
                </button>
              ))}
            </div>

            {/* Big Hour Buttons (1 - 12) */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-500">Tap Hour</div>
              <div className="grid grid-cols-6 gap-1.5">
                {HOURS_12.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => {
                      setDraftHour(h);
                      applyDraft(h, draftMinute, draftPeriod);
                    }}
                    className={`py-2.5 rounded-xl text-sm font-extrabold border transition-all ${
                      draftHour === h
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                    }`}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>

            {/* Big Minute Buttons (00 - 55) + Fine Tune */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500">Tap Minutes</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const nextM = (draftMinute + 59) % 60;
                      setDraftMinute(nextM);
                      applyDraft(draftHour, nextM, draftPeriod);
                    }}
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300"
                  >
                    <Minus className="w-3 h-3" /> 1m
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextM = (draftMinute + 1) % 60;
                      setDraftMinute(nextM);
                      applyDraft(draftHour, nextM, draftPeriod);
                    }}
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300"
                  >
                    <Plus className="w-3 h-3" /> 1m
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {MINUTE_STEPS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setDraftMinute(m);
                      applyDraft(draftHour, m, draftPeriod);
                    }}
                    className={`py-2 rounded-xl text-xs font-extrabold border transition-all ${
                      draftMinute === m
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-400'
                    }`}
                  >
                    :{String(m).padStart(2, '0')}
                  </button>
                ))}
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex items-center justify-between gap-2 pt-1">
              {allowClear ? (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-bold hover:bg-rose-500/20"
                >
                  Clear Time
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => {
                  applyDraft(draftHour, draftMinute, draftPeriod);
                  setOpen(false);
                }}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold shadow-sm"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
