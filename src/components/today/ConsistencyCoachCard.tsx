import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Flame,
  Lock,
  RotateCcw,
  Volume2,
  AlertTriangle,
  Sun,
  AlarmClock,
  Play,
  Square,
  Save,
  Moon,
  CheckCircle2,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { pullCloudState, pushCloudState } from '../../lib/cloudSync';
import { loadLastReadingSession } from '../../lib/bookLibrary';
import { useWakeLock } from '../../hooks/useWakeLock';

export interface MorningAlarmPrefs {
  enabled: boolean;
  wakeTime: string; // HH:MM
  sleepTime: string; // HH:MM
  youtubeUrl: string;
}

const ALARM_STORAGE_KEY = 'avdhut_morning_alarm_prefs_v1';

function extractYoutubeId(url: string): string | null {
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([a-zA-Z0-9_-]{6,})/);
  return m ? m[1] : null;
}

function calcSleepHours(sleepTime: string, wakeTime: string): number {
  const [sh, sm] = sleepTime.split(':').map(Number);
  const [wh, wm] = wakeTime.split(':').map(Number);
  if (Number.isNaN(sh) || Number.isNaN(wh)) return 6.5;
  const sMins = sh * 60 + (sm || 0);
  let wMins = wh * 60 + (wm || 0);
  if (wMins <= sMins) wMins += 24 * 60;
  return Math.round(((wMins - sMins) / 60) * 10) / 10;
}

export const ConsistencyCoachCard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { selectedDateStudyHours, topics, mistakes, allottedSlots, selectedDate } = useData();

  const [alarm, setAlarm] = useState<MorningAlarmPrefs>(() => {
    try {
      const raw = localStorage.getItem(ALARM_STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        return {
          enabled: Boolean(p.enabled ?? true),
          wakeTime: p.wakeTime || '06:00',
          sleepTime: p.sleepTime || '23:00',
          youtubeUrl: p.youtubeUrl || '',
        };
      }
    } catch {
      // ignore
    }
    return {
      enabled: true,
      wakeTime: '06:00',
      sleepTime: '23:00',
      youtubeUrl: '',
    };
  });

  const [alarmRinging, setAlarmRinging] = useState(false);
  const [lastTriggeredDate, setLastTriggeredDate] = useState('');
  const [savingAlarm, setSavingAlarm] = useState(false);
  useWakeLock(alarmRinging);

  // Sync morning alarm prefs from Supabase
  useEffect(() => {
    if (!user?.id) return;
    pullCloudState<MorningAlarmPrefs>(user.id, 'morning_alarm_prefs').then((remote) => {
      if (remote && remote.wakeTime) {
        setAlarm(remote);
        try {
          localStorage.setItem(ALARM_STORAGE_KEY, JSON.stringify(remote));
        } catch {
          // ignore
        }
      }
    });
  }, [user?.id]);

  // Live alarm checker every 15 seconds while app is open
  useEffect(() => {
    if (!alarm.enabled) return;
    const id = window.setInterval(() => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const todayKey = now.toISOString().slice(0, 10);
      if (hhmm === alarm.wakeTime && lastTriggeredDate !== todayKey) {
        setLastTriggeredDate(todayKey);
        setAlarmRinging(true);
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          navigator.serviceWorker?.ready
            .then((reg) =>
              reg.showNotification('Morning GATE Alarm!', {
                body: `Time to wake up (${alarm.wakeTime}) and start your 2h study block!`,
                requireInteraction: true,
                tag: 'morning-alarm',
              })
            )
            .catch(() => {});
        }
      }
    }, 15000);
    return () => window.clearInterval(id);
  }, [alarm.enabled, alarm.wakeTime, lastTriggeredDate]);

  const persistAlarm = (next: MorningAlarmPrefs) => {
    setAlarm(next);
    try {
      localStorage.setItem(ALARM_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (user?.id) {
      setSavingAlarm(true);
      pushCloudState(user.id, 'morning_alarm_prefs', next, 300);
      window.setTimeout(() => setSavingAlarm(false), 600);
    }
  };

  const todayMins = Math.round(selectedDateStudyHours * 60);
  const minGoalHit = todayMins >= 25;
  const unresolvedMistakes = mistakes.filter((m) => !m.is_resolved).length;
  const dueRevisions = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    return topics.filter((t) => t.next_revision_date && t.next_revision_date <= todayStr).length;
  }, [topics]);
  const morningSlot = useMemo(
    () =>
      allottedSlots
        .filter((s) => s.slot_date === selectedDate)
        .sort((a, b) => a.start_time.localeCompare(b.start_time))[0],
    [allottedSlots, selectedDate]
  );
  const isSunday = new Date().getDay() === 0;
  const sleepHours = calcSleepHours(alarm.sleepTime, alarm.wakeTime);
  const ytId = extractYoutubeId(alarm.youtubeUrl);

  return (
    <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-500" />
            GATE Consistency &amp; Morning Routine System
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Protect your daily streak even on tired days — zero two-day breaks.
          </p>
        </div>
        {isSunday && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
            <Sun className="w-3 h-3" />
            Sunday Light Recovery Mode
          </span>
        )}
      </div>

      {/* 6 Consistency Pillars Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
        {/* 1. 25-Min Non-Negotiable Minimum */}
        <div
          className={`p-3 rounded-xl border space-y-1.5 ${
            minGoalHit
              ? 'border-emerald-500/40 bg-emerald-500/5'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40'
          }`}
        >
          <div className="flex items-center justify-between font-bold">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className={`w-3.5 h-3.5 ${minGoalHit ? 'text-emerald-500' : 'text-slate-400'}`} />
              1. 25-Min Streak Saver
            </span>
            <span className="text-[10px] tabular-nums text-slate-500">{todayMins}/25m</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Busy day? Just 1 Pomodoro (25m) or 5 quick PYQs keeps momentum alive.
          </p>
          <div className="flex gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => navigate('/timer')}
              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold"
            >
              25m Timer
            </button>
            <button
              type="button"
              onClick={() => navigate('/cbt')}
              className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[10px] font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              5 Quick PYQs
            </button>
          </div>
        </div>

        {/* 2. Lock First 2 Hours */}
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 space-y-1.5">
          <div className="flex items-center justify-between font-bold">
            <span className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-indigo-500" />
              2. Lock First 2 Hours
            </span>
            <button
              type="button"
              onClick={() => navigate('/attendance?tab=timetable')}
              className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Timetable →
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {morningSlot
              ? `Next: ${morningSlot.start_time} · ${morningSlot.title}`
              : 'Put your hardest GATE topic in your first morning block.'}
          </p>
        </div>

        {/* 3. 1-Day-at-a-Time Revision Loop */}
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 space-y-1.5">
          <div className="flex items-center justify-between font-bold">
            <span className="flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5 text-emerald-500" />
              3. Daily Revision Loop
            </span>
            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              {dueRevisions} due
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Click Revise in Book Reader to auto-add topics to tomorrow&apos;s timetable.
          </p>
          <button
            type="button"
            onClick={() => navigate('/revisions')}
            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[10px] font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Open Revisions
          </button>
        </div>

        {/* 4. Low-Energy Day Mode */}
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 space-y-1.5">
          <div className="font-bold flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-purple-500" />
            4. Low-Energy Cloze &amp; Audio
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Tired? Use Cloze Blur or Commute Audio on your last notes.
          </p>
          <button
            type="button"
            onClick={() => {
              const last = loadLastReadingSession();
              if (last) {
                navigate('/reader', {
                  state: {
                    title: last.title,
                    subtitle: last.subtitle,
                    storagePath: last.storagePath,
                    topicId: last.topicId,
                    bookId: last.bookId,
                    markdown: last.markdownPreview,
                  },
                });
              } else {
                navigate('/md-reader');
              }
            }}
            className="px-2.5 py-1 rounded-lg border border-purple-300 dark:border-purple-800 text-purple-700 dark:text-purple-300 text-[10px] font-bold"
          >
            Resume Notes (Audio / Cloze)
          </button>
        </div>

        {/* 5. Mistake Trap Drill */}
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 space-y-1.5">
          <div className="flex items-center justify-between font-bold">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
              5. Mistake Trap Drill
            </span>
            <span className="text-[10px] text-rose-500 font-bold">{unresolvedMistakes} open</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Turn logged mistakes into 5-question AI drills every 3–4 days.
          </p>
          <button
            type="button"
            onClick={() => navigate('/notes')}
            className="px-2.5 py-1 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-[10px] font-bold"
          >
            Review Mistakes
          </button>
        </div>

        {/* 6. Sunday Recovery */}
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 space-y-1.5">
          <div className="font-bold flex items-center gap-1.5">
            <Sun className="w-3.5 h-3.5 text-amber-500" />
            6. Sunday Light Recovery
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            1 Mock + Weekly Review + guilt-free rest so you never burn out.
          </p>
        </div>
      </div>

      {/* Morning Wake-Up Alarm & Sleep Cycle Fix (DB Synced) */}
      <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/20 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlarmClock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
              Morning Wake-Up YouTube Alarm (Saved in DB)
            </span>
            {savingAlarm && <span className="text-[10px] text-indigo-500 font-semibold">Saving...</span>}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
                  void Notification.requestPermission();
                }
                setAlarmRinging(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold"
            >
              <Play className="w-3 h-3" />
              Test Alarm
            </button>
            <button
              type="button"
              onClick={() => {
                const [hh, mm] = alarm.wakeTime.split(':');
                const nowD = new Date();
                const dt = `${nowD.getFullYear()}${String(nowD.getMonth() + 1).padStart(2, '0')}${String(nowD.getDate()).padStart(2, '0')}T${hh || '06'}${mm || '00'}00`;
                const ics = [
                  'BEGIN:VCALENDAR',
                  'VERSION:2.0',
                  'BEGIN:VEVENT',
                  `DTSTART:${dt}`,
                  'RRULE:FREQ=DAILY',
                  'SUMMARY:GATE Morning Study Alarm',
                  `DESCRIPTION:Open Tracker Alarm: ${alarm.youtubeUrl || 'https://avdhutsalunkhegatetracker.vercel.app'}`,
                  'BEGIN:VALARM',
                  'TRIGGER:-PT0M',
                  'ACTION:DISPLAY',
                  'DESCRIPTION:Wake Up for GATE 2h Morning Block!',
                  'END:VALARM',
                  'END:VEVENT',
                  'END:VCALENDAR',
                ].join('\r\n');
                const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `gate_morning_alarm_${alarm.wakeTime.replace(':', '')}.ics`;
                a.click();
                URL.revokeObjectURL(url);
                showToast({
                  type: 'success',
                  title: 'Daily Alarm Exported (.ics)',
                  message: 'Import into Phone Calendar so your phone rings even when all apps are closed.',
                });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold"
              title="Rings even when PWA/browser is closed"
            >
              Phone Alarm (.ics)
            </button>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={alarm.enabled}
                onChange={(e) => persistAlarm({ ...alarm, enabled: e.target.checked })}
                className="accent-indigo-600"
              />
              <span>{alarm.enabled ? 'On' : 'Off'}</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
          <label className="sm:col-span-3 space-y-1">
            <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
              <Moon className="w-3 h-3" /> Sleep Time
            </span>
            <input
              type="time"
              value={alarm.sleepTime}
              onChange={(e) => persistAlarm({ ...alarm, sleepTime: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            />
          </label>
          <label className="sm:col-span-3 space-y-1">
            <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
              <AlarmClock className="w-3 h-3" /> Wake Alarm
            </span>
            <input
              type="time"
              value={alarm.wakeTime}
              onChange={(e) => persistAlarm({ ...alarm, wakeTime: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            />
          </label>
          <label className="sm:col-span-6 space-y-1">
            <span className="text-[10px] font-bold text-slate-500">Alarm YouTube URL (Editable)</span>
            <div className="flex gap-1.5">
              <input
                type="url"
                value={alarm.youtubeUrl}
                onChange={(e) => setAlarm((prev) => ({ ...prev, youtubeUrl: e.target.value }))}
                placeholder="https://youtu.be/..."
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  persistAlarm(alarm);
                  showToast({ type: 'success', title: 'Alarm Saved to DB', message: `Wake alarm set for ${alarm.wakeTime}` });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shrink-0"
              >
                <Save className="w-3 h-3" />
                Save
              </button>
            </div>
          </label>
        </div>

        <div
          className={`text-[11px] px-3 py-2 rounded-lg border ${
            sleepHours < 6
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <strong>Sleep Check ({sleepHours}h):</strong>{' '}
          {sleepHours < 6
            ? 'Sleeping at 12:01 AM & waking at 5:00 AM gives under 5 hrs—your brain forces snooze. Shift bedtime 15 min earlier every 2 days (target 11:00 PM → 6:00 AM) or sleep 12:00 AM → 6:30 AM for a full 6.5h cycle.'
            : 'Great 6.5–7.5h sleep window! Put your phone across the room before bed so you must stand up to stop the alarm.'}
        </div>
      </div>

      {/* Ringing YouTube Alarm Modal */}
      {alarmRinging && (
        <div className="fixed inset-0 z-[80] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 text-white border border-indigo-500/40 shadow-2xl overflow-hidden space-y-3 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400 font-extrabold text-sm">
                <AlarmClock className="w-5 h-5 animate-bounce" />
                Good Morning! Time for Your 2h GATE Block
              </div>
              <button
                type="button"
                onClick={() => setAlarmRinging(false)}
                className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-bold inline-flex items-center gap-1"
              >
                <Square className="w-3 h-3" /> Stop
              </button>
            </div>
            {ytId ? (
              <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                <iframe
                  title="Morning Wake-Up Alarm"
                  src={`https://www.youtube.com/embed/${ytId}?autoplay=1&loop=1&playlist=${ytId}&rel=0`}
                  allow="autoplay; encrypted-media"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-800 text-xs text-slate-300 text-center">
                No YouTube alarm URL saved in Supabase yet. Paste your alarm link and click <strong>Save</strong>.
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setAlarmRinging(false);
                navigate('/timer');
              }}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 font-bold text-xs"
            >
              I&apos;m Awake! Start 25m Minimum / Morning Block
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
