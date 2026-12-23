import React, { useEffect, useState } from 'react';
import { AlarmClock, CheckCircle2, Lightbulb, Moon, Sparkles, Sun, Droplets } from 'lucide-react';
import { Modal } from '../common/Modal';
import { useAuth } from '../../context/AuthContext';
import { pullCloudState, pushCloudState } from '../../lib/cloudSync';

interface WakeUpProtocolModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ProtocolState {
  wakeTime: string; // HH:mm
  bedTime: string; // HH:mm
  tonightChecks: Record<string, boolean>;
  shiftStep: number; // 0..4
}

const STORAGE_KEY = 'avdhut_wakeup_protocol_v1';

const DEFAULT_STATE: ProtocolState = {
  wakeTime: '05:00',
  bedTime: '23:55',
  tonightChecks: {},
  shiftStep: 0,
};

const TONIGHT_STEPS = [
  {
    id: 'across_room',
    title: 'Put alarm across the room',
    desc: 'Force yourself to stand up and walk a few steps. Never hit snooze (9 min restarts a sleep cycle).',
    Icon: AlarmClock,
  },
  {
    id: 'bright_light',
    title: 'Turn on brightest light immediately',
    desc: 'Bright light shuts down melatonin production the second your feet hit the floor.',
    Icon: Lightbulb,
  },
  {
    id: 'hydrate',
    title: 'Keep water next to your alarm',
    desc: 'Drink a full glass immediately upon waking — mild dehydration causes 5 AM sluggishness.',
    Icon: Droplets,
  },
  {
    id: 'first_action',
    title: 'Pick your low-friction first action',
    desc: 'Splash cold water on your face, brush teeth, or put on shoes — skip negotiating in bed.',
    Icon: Sun,
  },
];

const SHIFT_TARGETS = [
  { step: 0, label: 'Now: 11:55 PM', note: '5h 05m (~3.3 cycles · short burst)' },
  { step: 1, label: 'Days 1–2: 11:35 PM', note: '5h 25m (-20 min shift)' },
  { step: 2, label: 'Days 3–4: 11:15 PM', note: '5h 45m (-40 min shift)' },
  { step: 3, label: 'Days 5–6: 11:00 PM', note: '6h 00m (4 full 90m cycles!)' },
  { step: 4, label: 'Goal: 10:30 PM', note: '6h 30m (sustainable + sharp)' },
];

function toMins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function fmt12h(totalMins: number): string {
  const norm = ((totalMins % 1440) + 1440) % 1440;
  const h24 = Math.floor(norm / 60);
  const m = norm % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export const WakeUpProtocolModal: React.FC<WakeUpProtocolModalProps> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const [state, setState] = useState<ProtocolState>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? { ...DEFAULT_STATE, ...JSON.parse(raw) } : DEFAULT_STATE;
    } catch {
      return DEFAULT_STATE;
    }
  });

  useEffect(() => {
    if (!user?.id || !isOpen) return;
    pullCloudState<ProtocolState>(user.id, 'wakeup_protocol_v1').then((cloud) => {
      if (cloud && typeof cloud === 'object') {
        setState((prev) => ({ ...prev, ...cloud }));
      }
    });
  }, [user?.id, isOpen]);

  const updateState = (patch: Partial<ProtocolState>) => {
    setState((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (user?.id) {
        pushCloudState(user.id, 'wakeup_protocol_v1', next, 350);
      }
      return next;
    });
  };

  const wakeM = toMins(state.wakeTime);
  const bedM = toMins(state.bedTime);
  const sleepDurationMins = ((wakeM - bedM) % 1440 + 1440) % 1440;
  const sleepHours = Math.floor(sleepDurationMins / 60);
  const sleepRemMins = sleepDurationMins % 60;
  const cycles = (sleepDurationMins / 90).toFixed(1);
  const isMidCycleRisk = Math.abs((sleepDurationMins % 90) - 45) < 22;

  const recommendedBedtimes = [
    { cycles: 5, hrs: '7h 30m', mins: wakeM - 450, tag: 'Optimal' },
    { cycles: 4, hrs: '6h 00m', mins: wakeM - 360, tag: 'Sharp Minimum' },
    { cycles: 3, hrs: '4h 30m', mins: wakeM - 270, tag: 'Short Burst' },
  ];

  const completedTonight = TONIGHT_STEPS.filter((s) => state.tonightChecks[s.id]).length;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="5:00 AM Wake-Up & Sleep Cycle Protocol">
      <div className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
        {/* 1. Live 90-Minute Sleep Cycle Calculator */}
        <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-900 to-[#1a120b] text-white border border-orange-500/30 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs font-extrabold text-orange-300 uppercase tracking-wider">
              <Moon className="w-4 h-4" />
              90-Minute Sleep Cycle Align
            </div>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-white/10 tabular-nums">
              {sleepHours}h {String(sleepRemMins).padStart(2, '0')}m · ~{cycles} cycles
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Bedtime
              </label>
              <input
                type="time"
                value={state.bedTime}
                onChange={(e) => e.target.value && updateState({ bedTime: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Fixed Wake-Up
              </label>
              <input
                type="time"
                value={state.wakeTime}
                onChange={(e) => e.target.value && updateState({ wakeTime: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-white"
              />
            </div>
          </div>

          {isMidCycleRisk && (
            <div className="text-[11px] text-amber-200 bg-amber-500/15 border border-amber-500/30 rounded-xl px-3 py-2">
              Waking at ~{cycles} cycles may land in deep sleep. Shift bedtime to{' '}
              <strong>{fmt12h(wakeM - 360)}</strong> (4 cycles · 6h) or take a{' '}
              <strong>20-min afternoon power nap</strong>.
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 pt-1">
            {recommendedBedtimes.map((b) => (
              <button
                key={b.cycles}
                type="button"
                onClick={() => {
                  const norm = ((b.mins % 1440) + 1440) % 1440;
                  const hh = String(Math.floor(norm / 60)).padStart(2, '0');
                  const mm = String(norm % 60).padStart(2, '0');
                  updateState({ bedTime: `${hh}:${mm}` });
                }}
                className="p-2 rounded-xl bg-white/5 hover:bg-orange-500/20 border border-white/10 hover:border-orange-400/50 text-left transition-colors"
              >
                <div className="text-xs font-extrabold text-orange-300">{fmt12h(b.mins)}</div>
                <div className="text-[10px] text-slate-300">
                  {b.cycles} cycles ({b.hrs})
                </div>
                <div className="text-[9px] text-slate-400">{b.tag}</div>
              </button>
            ))}
          </div>
        </div>

        {/* 2. Tonight's Frictionless Setup Checklist */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              1. Tonight&apos;s Setup ({completedTonight}/{TONIGHT_STEPS.length})
            </h4>
            <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              {completedTonight === TONIGHT_STEPS.length ? 'Ready for 5:00 AM ✓' : 'Tap to check off'}
            </span>
          </div>

          <div className="space-y-2">
            {TONIGHT_STEPS.map(({ id, title, desc, Icon }) => {
              const checked = Boolean(state.tonightChecks[id]);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    updateState({
                      tonightChecks: { ...state.tonightChecks, [id]: !checked },
                    })
                  }
                  className={`w-full p-3 rounded-xl border text-left flex items-start gap-3 transition-all ${
                    checked
                      ? 'bg-emerald-500/10 border-emerald-500/35'
                      : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-orange-400'
                  }`}
                >
                  <div
                    className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                      checked ? 'bg-emerald-600 text-white' : 'bg-orange-500/15 text-orange-500'
                    }`}
                  >
                    {checked ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-bold ${
                        checked ? 'line-through text-emerald-700 dark:text-emerald-300' : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {title}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Gradual Bedtime Shift Plan */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200">
            <Sparkles className="w-3.5 h-3.5 text-orange-500" />
            2. Gradual Shift Plan (Keep 5:00 AM Fixed)
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Pull bedtime earlier by 15–20 min every couple of days &amp; cut screens 30–45 min before bed:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SHIFT_TARGETS.map((t) => {
              const active = state.shiftStep === t.step;
              return (
                <button
                  key={t.step}
                  type="button"
                  onClick={() => updateState({ shiftStep: t.step })}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-all ${
                    active
                      ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                  title={t.note}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
          <div className="text-[11px] font-semibold text-orange-600 dark:text-orange-400">
            Current Stage: {SHIFT_TARGETS[state.shiftStep]?.note}
          </div>
        </div>
      </div>
    </Modal>
  );
};
