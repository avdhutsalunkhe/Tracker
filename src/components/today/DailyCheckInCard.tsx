import React, { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { Smile, BatteryCharging, Moon, Sparkles, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';

export interface DailyCheckInEntry {
  date: string;
  mood: number;
  energy: number;
  sleepHours: number;
  win: string;
}

const CHECKINS_STORAGE_KEY = 'avdhut_daily_checkins_v1';

export function loadDailyCheckIns(): Record<string, DailyCheckInEntry> {
  try {
    const raw = localStorage.getItem(CHECKINS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export const DailyCheckInCard: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const [allCheckIns, setAllCheckIns] = useState<Record<string, DailyCheckInEntry>>(loadDailyCheckIns);
  const existing = allCheckIns[todayStr];

  const [mood, setMood] = useState<number>(existing?.mood ?? 4);
  const [energy, setEnergy] = useState<number>(existing?.energy ?? 4);
  const [sleepHours, setSleepHours] = useState<number>(existing?.sleepHours ?? 6.5);
  const [win, setWin] = useState<string>(existing?.win ?? '');
  const [savedToday, setSavedToday] = useState<boolean>(Boolean(existing));

  useEffect(() => {
    if (existing) {
      setMood(existing.mood);
      setEnergy(existing.energy);
      setSleepHours(existing.sleepHours);
      setWin(existing.win);
      setSavedToday(true);
    }
  }, [todayStr, existing]);

  const handleSave = async () => {
    const entry: DailyCheckInEntry = {
      date: todayStr,
      mood,
      energy,
      sleepHours,
      win: win.trim(),
    };
    const next = { ...allCheckIns, [todayStr]: entry };
    setAllCheckIns(next);
    setSavedToday(true);
    try {
      localStorage.setItem(CHECKINS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }

    if (user?.id && isSupabaseConfigured && supabase) {
      try {
        await supabase.from('daily_checkins').upsert(
          {
            user_id: user.id,
            checkin_date: todayStr,
            mood,
            energy,
            sleep_hours: sleepHours,
            daily_win: win.trim(),
          },
          { onConflict: 'user_id,checkin_date' }
        );
      } catch {
        // ignore
      }
    }

    showToast({ type: 'success', title: 'Check-In Logged', message: 'Daily Check-In saved!' });
  };

  return (
    <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder shadow-sm space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-indigo-500" />
          <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
            15-Second Daily Check-In ({todayStr})
          </h3>
        </div>
        {savedToday && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Logged
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1.5">
            <Smile className="w-3.5 h-3.5 text-amber-500" />
            Mood ({mood}/5)
          </div>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setMood(n)}
                className={`flex-1 py-1 rounded-lg font-bold ${
                  mood === n
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1.5">
            <BatteryCharging className="w-3.5 h-3.5 text-emerald-500" />
            Energy ({energy}/5)
          </div>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setEnergy(n)}
                className={`flex-1 py-1 rounded-lg font-bold ${
                  energy === n
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1.5">
            <Moon className="w-3.5 h-3.5 text-indigo-400" />
            Sleep Hours
          </div>
          <input
            type="number"
            min={2}
            max={14}
            step={0.5}
            value={sleepHours}
            onChange={(e) => setSleepHours(Number(e.target.value))}
            className="w-full px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
          />
        </div>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={win}
          onChange={(e) => setWin(e.target.value)}
          placeholder="1 Win Today (e.g. Solved 3 Graph mediums + revised OS paging)..."
          className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
        />
        <button
          type="button"
          onClick={handleSave}
          className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0"
        >
          Save
        </button>
      </div>
    </div>
  );
};
