import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Calendar as CalendarIcon,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  Fingerprint,
  LogIn,
  LogOut,
  Coffee,
  PlusCircle,
  Sparkles,
  Sun,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Trash2,
} from 'lucide-react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, addMonths, subMonths } from 'date-fns';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { pullCloudState, pushCloudState, subscribeCloudState } from '../lib/cloudSync';
import { EasyTimeField, type EasyTimePreset, format12Hour } from '../components/common/EasyTimeField';
import { TimetableSection } from '../components/attendance/TimetableSection';
import { ConsistencyHeatmap } from '../components/calendar/ConsistencyHeatmap';
import { MonthlyCalendar } from '../components/calendar/MonthlyCalendar';

type VisibleAttendanceStatus = 'present' | 'holiday' | 'late' | 'extra_work';
export type AttendanceStatus = VisibleAttendanceStatus | 'half_day';

export interface AttendanceDayRecord {
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  punch1: string; // Morning In (HH:mm)
  punch2: string; // Lunch Out (HH:mm)
  punch3: string; // Lunch In (HH:mm)
  punch4: string; // Evening Out (HH:mm)
  holidayStart?: string; // HH:mm
  holidayEnd?: string; // HH:mm
  extraStart?: string; // HH:mm
  extraEnd?: string; // HH:mm
  extraMinutes: number; // Manually logged or auto-computed extra work mins
  compOffUsedMinutes: number; // Extra work minutes used to cover this holiday/leave
  note?: string;
}

const ATTENDANCE_KEY = 'avdhut_attendance_records_v1';
const SHIFT_START_MINS = 9 * 60 + 30; // 09:30 AM default
const FULL_DAY_MINS = 8 * 60; // 8h standard day

function toMins(hhmm?: string): number | null {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function fmtMins(total: number): string {
  const sign = total < 0 ? '-' : '';
  const abs = Math.abs(Math.round(total));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sign}${h}h ${String(m).padStart(2, '0')}m`;
}

function calcWorkedMinutes(rec: AttendanceDayRecord): number {
  const p1 = toMins(rec.punch1);
  const p2 = toMins(rec.punch2);
  const p3 = toMins(rec.punch3);
  const p4 = toMins(rec.punch4);
  if (p1 !== null && p2 !== null && p3 !== null && p4 !== null) {
    return Math.max(0, p2 - p1) + Math.max(0, p4 - p3);
  }
  if (p1 !== null && p4 !== null) {
    return Math.max(0, p4 - p1);
  }
  if (p1 !== null && p2 !== null) {
    return Math.max(0, p2 - p1);
  }
  return 0;
}

const STATUS_META: Record<
  VisibleAttendanceStatus,
  { label: string; sub: string; badge: string; dot: string; cardActive: string; Icon: React.ElementType }
> = {
  present: {
    label: 'Full Day',
    sub: 'Present',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    dot: 'bg-emerald-500',
    cardActive: 'bg-emerald-600 text-white border-emerald-600 shadow-md',
    Icon: CheckCircle2,
  },
  holiday: {
    label: 'Holiday / Half Day',
    sub: 'Full or Half Off',
    badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    dot: 'bg-rose-500',
    cardActive: 'bg-rose-600 text-white border-rose-600 shadow-md',
    Icon: Sun,
  },
  late: {
    label: 'Late Entry',
    sub: 'Came Late',
    badge: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
    dot: 'bg-orange-500',
    cardActive: 'bg-orange-600 text-white border-orange-600 shadow-md',
    Icon: AlertTriangle,
  },
  extra_work: {
    label: 'Extra Work',
    sub: 'Overtime / Comp',
    badge: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
    dot: 'bg-purple-500',
    cardActive: 'bg-purple-600 text-white border-purple-600 shadow-md',
    Icon: Sparkles,
  },
};

function getStatusMeta(status: AttendanceStatus) {
  return status === 'half_day' ? STATUS_META.holiday : STATUS_META[status];
}

const SELECTABLE_STATUSES: VisibleAttendanceStatus[] = ['holiday', 'late', 'extra_work'];

function makeEmptyRecord(date: string): AttendanceDayRecord {
  return {
    date,
    status: 'present',
    punch1: '',
    punch2: '',
    punch3: '',
    punch4: '',
    holidayStart: '09:30',
    holidayEnd: '18:00',
    extraMinutes: 0,
    compOffUsedMinutes: 0,
    note: '',
  };
}

export const AttendancePage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: 'attendance' | 'timetable' | 'calendar' =
    rawTab === 'timetable' || rawTab === 'calendar' ? rawTab : 'attendance';
  const setActiveTab = (tab: 'attendance' | 'timetable' | 'calendar') => {
    if (tab === 'attendance') {
      setSearchParams({});
    } else {
      setSearchParams({ tab });
    }
  };

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [monthCursor, setMonthCursor] = useState(() => new Date());

  const [records, setRecords] = useState<Record<string, AttendanceDayRecord>>(() => {
    try {
      const raw = localStorage.getItem(ATTENDANCE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Sync with Supabase
  useEffect(() => {
    if (!user?.id) return;
    pullCloudState<Record<string, AttendanceDayRecord>>(user.id, 'attendance_records_v1').then(
      (cloud) => {
        if (cloud && typeof cloud === 'object') {
          setRecords((prev) => {
            const merged = { ...prev, ...cloud };
            try {
              localStorage.setItem(ATTENDANCE_KEY, JSON.stringify(merged));
            } catch {
              // ignore
            }
            return merged;
          });
        }
      }
    );
    const unsub = subscribeCloudState<Record<string, AttendanceDayRecord>>(
      user.id,
      'attendance_records_v1',
      (cloud) => {
        if (cloud && typeof cloud === 'object') {
          setRecords(cloud);
          try {
            localStorage.setItem(ATTENDANCE_KEY, JSON.stringify(cloud));
          } catch {
            // ignore
          }
        }
      }
    );
    return unsub;
  }, [user?.id]);

  const saveRecord = (nextRec: AttendanceDayRecord) => {
    setRecords((prev) => {
      const next = { ...prev, [nextRec.date]: nextRec };
      try {
        localStorage.setItem(ATTENDANCE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (user?.id) {
        pushCloudState(user.id, 'attendance_records_v1', next, 300);
      }
      return next;
    });
  };

  const currentRec = records[selectedDate] || makeEmptyRecord(selectedDate);

  // 1-Tap "PUNCH NOW" fills the next empty punch (1 -> 2 -> 3 -> 4)
  const handlePunchNow = () => {
    const nowTime = format(new Date(), 'HH:mm');
    const nowMins = toMins(nowTime) ?? 0;
    const next = { ...currentRec };

    if (!next.punch1) {
      next.punch1 = nowTime;
      if (nowMins > SHIFT_START_MINS + 10) {
        next.status = 'late';
      } else {
        next.status = 'present';
      }
      showToast({ type: 'success', title: 'Punch 1 Saved (Morning In)', message: `Time: ${nowTime}` });
    } else if (!next.punch2) {
      next.punch2 = nowTime;
      showToast({ type: 'success', title: 'Punch 2 Saved (Lunch Out)', message: `Time: ${nowTime}` });
    } else if (!next.punch3) {
      next.punch3 = nowTime;
      showToast({ type: 'success', title: 'Punch 3 Saved (Lunch In)', message: `Time: ${nowTime}` });
    } else if (!next.punch4) {
      next.punch4 = nowTime;
      const worked = calcWorkedMinutes(next);
      if (worked > FULL_DAY_MINS) {
        next.extraMinutes = Math.max(next.extraMinutes, worked - FULL_DAY_MINS);
      }
      showToast({ type: 'success', title: 'Punch 4 Saved (Evening Out)', message: `Time: ${nowTime} · Worked ${fmtMins(worked)}` });
    } else {
      showToast({ type: 'info', title: 'All 4 Punches Done', message: 'Edit any punch box directly if you need to adjust a time.' });
      return;
    }
    saveRecord(next);
  };

  // Extra Work & Comp-Off Bank totals across all days
  const bankStats = useMemo(() => {
    let earnedMins = 0;
    let usedMins = 0;
    let presentDays = 0;
    let halfDays = 0;
    let holidays = 0;
    let lateDays = 0;

    for (const rec of Object.values(records)) {
      earnedMins += rec.extraMinutes || 0;
      usedMins += rec.compOffUsedMinutes || 0;
      if (rec.status === 'present') presentDays += 1;
      if (rec.status === 'holiday' || rec.status === 'half_day') holidays += 1;
      if (rec.status === 'late') lateDays += 1;
    }

    return {
      earnedMins,
      usedMins,
      balanceMins: earnedMins - usedMins,
      presentDays,
      holidays,
      lateDays,
    };
  }, [records]);

  const workedTodayMins = calcWorkedMinutes(currentRec);
  const punch1Mins = toMins(currentRec.punch1);
  const lateByMins = punch1Mins !== null && punch1Mins > SHIFT_START_MINS ? punch1Mins - SHIFT_START_MINS : 0;

  const holidayStartMins = toMins(currentRec.holidayStart);
  const holidayEndMins = toMins(currentRec.holidayEnd);
  const holidaySpanMins =
    holidayStartMins !== null && holidayEndMins !== null && holidayEndMins > holidayStartMins
      ? holidayEndMins - holidayStartMins
      : FULL_DAY_MINS;

  const monthDays = useMemo(() => {
    const start = startOfMonth(monthCursor);
    const end = endOfMonth(monthCursor);
    return eachDayOfInterval({ start, end });
  }, [monthCursor]);

  const leadingEmptyDays = startOfMonth(monthCursor).getDay();

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Top Bar with 3 Merged Tabs */}
      <div className="rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-3.5 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Fingerprint className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            Daily Attendance, 4-Punch &amp; Schedule
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tap 1 button to punch in/out, mark Holiday or Half Day with timing, and manage your timetable &amp; calendar.
          </p>
        </div>

        <div className="w-full lg:w-auto grid grid-cols-3 sm:flex items-center gap-1 bg-slate-100 dark:bg-slate-900/70 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('attendance')}
            className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all ${
              activeTab === 'attendance'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            <Fingerprint className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Attendance</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('timetable')}
            className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all ${
              activeTab === 'timetable'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Timetable</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calendar')}
            className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all ${
              activeTab === 'calendar'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Calendar</span>
          </button>
        </div>
      </div>

      {activeTab === 'timetable' ? (
        <TimetableSection />
      ) : activeTab === 'calendar' ? (
        <div className="space-y-5 animate-in fade-in duration-200">
          <ConsistencyHeatmap />
          <MonthlyCalendar />
        </div>
      ) : (
      <>

      {/* Simple Visual Summary Cards (Easy to read at a glance) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25">
          <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">Extra Work Earned</div>
          <div className="text-lg sm:text-xl font-black text-emerald-700 dark:text-emerald-200 tabular-nums mt-0.5">
            +{fmtMins(bankStats.earnedMins)}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25">
          <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300">Used on Holidays</div>
          <div className="text-lg sm:text-xl font-black text-rose-700 dark:text-rose-200 tabular-nums mt-0.5">
            -{fmtMins(bankStats.usedMins)}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/25">
          <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">Extra Balance Left</div>
          <div className="text-lg sm:text-xl font-black text-indigo-700 dark:text-indigo-200 tabular-nums mt-0.5">
            {fmtMins(bankStats.balanceMins)}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder">
          <div className="text-[11px] font-bold text-slate-500">Attendance Count</div>
          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 mt-1 flex flex-wrap gap-2">
            <span className="text-emerald-600">{bankStats.presentDays} Full</span>
            <span className="text-rose-600">{bankStats.holidays} Off / Half</span>
            <span className="text-orange-600">{bankStats.lateDays} Late</span>
          </div>
        </div>
      </div>

      {/* Main Split: Selected Day Editor + Monthly Visual Calendar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Super Easy 1-Tap Day Panel */}
        <div className="lg:col-span-7 rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <CalendarIcon className="w-4 h-4 text-indigo-500 shrink-0" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="flex-1 sm:flex-none min-w-0 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100"
              />
              {selectedDate !== todayStr && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayStr)}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 text-xs font-bold shrink-0"
                >
                  Today
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handlePunchNow}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold shadow-sm active:scale-95 transition-all"
            >
              <Fingerprint className="w-4 h-4" />
              PUNCH NOW ({format(new Date(), 'h:mm a')})
            </button>
          </div>

          {/* Step 1: Big Visual Status Buttons (Only special tags; normal work day is default) */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              1. Optional Day Tag (Tap again to clear)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {SELECTABLE_STATUSES.map((stKey) => {
                const meta = STATUS_META[stKey];
                const Icon = meta.Icon;
                const active =
                  currentRec.status === stKey ||
                  (stKey === 'holiday' && currentRec.status === 'half_day');
                return (
                  <button
                    key={stKey}
                    type="button"
                    onClick={() =>
                      saveRecord({
                        ...currentRec,
                        status: active ? 'present' : stKey,
                      })
                    }
                    className={`p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                      active
                        ? meta.cardActive
                        : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <div>
                      <div className="text-xs font-extrabold leading-tight">{meta.label}</div>
                      <div className={`text-[10px] ${active ? 'opacity-90' : 'text-slate-400'}`}>
                        {meta.sub}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: 4-Punch Attendance Boxes */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                2. 4-Punch Timings
              </span>
              <div className="flex items-center gap-3 text-xs font-bold">
                {lateByMins > 0 && (
                  <span className="text-orange-600 dark:text-orange-400">
                    Late by {fmtMins(lateByMins)}
                  </span>
                )}
                <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                  Worked: {fmtMins(workedTodayMins)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  {
                    key: 'punch1',
                    label: '1. Morning In',
                    Icon: LogIn,
                    presets: [
                      { label: '9:00 AM', value: '09:00' },
                      { label: '9:30 AM', value: '09:30' },
                      { label: '10:00 AM', value: '10:00' },
                      { label: '10:30 AM', value: '10:30' },
                    ],
                  },
                  {
                    key: 'punch2',
                    label: '2. Lunch Out',
                    Icon: Coffee,
                    presets: [
                      { label: '1:00 PM', value: '13:00' },
                      { label: '1:15 PM', value: '13:15' },
                      { label: '1:30 PM', value: '13:30' },
                      { label: '2:00 PM', value: '14:00' },
                    ],
                  },
                  {
                    key: 'punch3',
                    label: '3. Lunch In',
                    Icon: LogIn,
                    presets: [
                      { label: '1:30 PM', value: '13:30' },
                      { label: '1:45 PM', value: '13:45' },
                      { label: '2:00 PM', value: '14:00' },
                      { label: '2:30 PM', value: '14:30' },
                    ],
                  },
                  {
                    key: 'punch4',
                    label: '4. Evening Out',
                    Icon: LogOut,
                    presets: [
                      { label: '6:00 PM', value: '18:00' },
                      { label: '6:30 PM', value: '18:30' },
                      { label: '7:00 PM', value: '19:00' },
                      { label: '8:00 PM', value: '20:00' },
                    ],
                  },
                ] as Array<{
                  key: 'punch1' | 'punch2' | 'punch3' | 'punch4';
                  label: string;
                  Icon: typeof LogIn;
                  presets: EasyTimePreset[];
                }>
              ).map(({ key, label, Icon, presets }) => (
                <div
                  key={key}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-1.5"
                >
                  <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    <Icon className="w-3.5 h-3.5 text-indigo-500" />
                    {label}
                  </label>
                  <EasyTimeField
                    value={currentRec[key]}
                    title={label}
                    presets={presets}
                    onChange={(nextVal) => {
                      const next = { ...currentRec, [key]: nextVal };
                      const worked = calcWorkedMinutes(next);
                      if (worked > FULL_DAY_MINS) {
                        next.extraMinutes = worked - FULL_DAY_MINS;
                      }
                      saveRecord(next);
                    }}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Step 3: Holiday Start–End Time + Extra Work Comp-Off */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-indigo-500" />
              3. Holiday Timing &amp; Extra Work Adjustment
            </div>

            {currentRec.status === 'extra_work' && (
              <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/25 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-purple-700 dark:text-purple-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Extra Work Timing
                  </span>
                  <span className="text-[11px] font-bold text-purple-700 dark:text-purple-300">
                    Duration: +{fmtMins(currentRec.extraMinutes)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Extra Work Start Time
                    </label>
                    <EasyTimeField
                      value={currentRec.extraStart || ''}
                      title="Extra Work Start Time"
                      presets={[
                        { label: '6:00 PM', value: '18:00' },
                        { label: '6:30 PM', value: '18:30' },
                        { label: '9:30 AM', value: '09:30' },
                        { label: '10:00 AM', value: '10:00' },
                      ]}
                      onChange={(val) => {
                        const s = toMins(val);
                        const e = toMins(currentRec.extraEnd);
                        const computed = s !== null && e !== null && e > s ? e - s : currentRec.extraMinutes;
                        saveRecord({
                          ...currentRec,
                          status: 'extra_work',
                          extraStart: val,
                          extraMinutes: computed,
                        });
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Extra Work End Time
                    </label>
                    <EasyTimeField
                      value={currentRec.extraEnd || ''}
                      title="Extra Work End Time"
                      presets={[
                        { label: '7:00 PM', value: '19:00' },
                        { label: '8:00 PM', value: '20:00' },
                        { label: '9:00 PM', value: '21:00' },
                        { label: '6:00 PM', value: '18:00' },
                      ]}
                      onChange={(val) => {
                        const s = toMins(currentRec.extraStart);
                        const e = toMins(val);
                        const computed = s !== null && e !== null && e > s ? e - s : currentRec.extraMinutes;
                        saveRecord({
                          ...currentRec,
                          status: 'extra_work',
                          extraEnd: val,
                          extraMinutes: computed,
                        });
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            {currentRec.status === 'late' && (
              <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/25 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-orange-700 dark:text-orange-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Late Entry Time (2 Entry Slots)
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-700 dark:text-orange-300">
                    Total Late Days: {bankStats.lateDays}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      1. Morning Late Time
                    </label>
                    <EasyTimeField
                      value={currentRec.punch1}
                      title="Morning Late Time"
                      presets={[
                        { label: '9:45 AM', value: '09:45' },
                        { label: '10:00 AM', value: '10:00' },
                        { label: '10:15 AM', value: '10:15' },
                        { label: '10:30 AM', value: '10:30' },
                      ]}
                      onChange={(val) => {
                        const next = { ...currentRec, status: 'late' as const, punch1: val };
                        const worked = calcWorkedMinutes(next);
                        if (worked > FULL_DAY_MINS) {
                          next.extraMinutes = worked - FULL_DAY_MINS;
                        }
                        saveRecord(next);
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      2. Lunch Late Time
                    </label>
                    <EasyTimeField
                      value={currentRec.punch3}
                      title="Lunch Late Time"
                      presets={[
                        { label: '2:00 PM', value: '14:00' },
                        { label: '2:15 PM', value: '14:15' },
                        { label: '2:30 PM', value: '14:30' },
                        { label: '3:00 PM', value: '15:00' },
                      ]}
                      onChange={(val) => {
                        const next = { ...currentRec, status: 'late' as const, punch3: val };
                        const worked = calcWorkedMinutes(next);
                        if (worked > FULL_DAY_MINS) {
                          next.extraMinutes = worked - FULL_DAY_MINS;
                        }
                        saveRecord(next);
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            {(currentRec.status === 'holiday' || currentRec.status === 'half_day') && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Full Day Off (9:30 AM - 6:00 PM)', start: '09:30', end: '18:00' },
                    { label: '1st Half Off (9:30 AM - 1:30 PM)', start: '09:30', end: '13:30' },
                    { label: '2nd Half Off (1:30 PM - 6:00 PM)', start: '13:30', end: '18:00' },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        saveRecord({
                          ...currentRec,
                          status: 'holiday',
                          holidayStart: preset.start,
                          holidayEnd: preset.end,
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-[11px] font-bold text-rose-700 dark:text-rose-300"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    Holiday Start Time
                  </label>
                  <EasyTimeField
                    value={currentRec.holidayStart || '09:30'}
                    title="Holiday Start Time"
                    allowClear={false}
                    presets={[
                      { label: '9:00 AM', value: '09:00' },
                      { label: '9:30 AM', value: '09:30' },
                      { label: '10:00 AM', value: '10:00' },
                      { label: '1:30 PM', value: '13:30' },
                    ]}
                    onChange={(val) =>
                      saveRecord({ ...currentRec, holidayStart: val })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    Holiday End Time
                  </label>
                  <EasyTimeField
                    value={currentRec.holidayEnd || '18:00'}
                    title="Holiday End Time"
                    allowClear={false}
                    presets={[
                      { label: '1:30 PM', value: '13:30' },
                      { label: '5:00 PM', value: '17:00' },
                      { label: '6:00 PM', value: '18:00' },
                      { label: '6:30 PM', value: '18:30' },
                    ]}
                    onChange={(val) =>
                      saveRecord({ ...currentRec, holidayEnd: val })
                    }
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    saveRecord({
                      ...currentRec,
                      compOffUsedMinutes: holidaySpanMins,
                    });
                    showToast({
                      type: 'success',
                      title: 'Extra Work Applied to Holiday',
                      message: `Covered ${fmtMins(holidaySpanMins)} (${format12Hour(currentRec.holidayStart || '09:30')} - ${format12Hour(currentRec.holidayEnd || '18:00')}) from your Extra Work bank.`,
                    });
                  }}
                  className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                >
                  Use Extra Work ({fmtMins(holidaySpanMins)})
                </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-slate-600 dark:text-slate-300">
                  Extra Work Today:
                </span>
                <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                  +{fmtMins(currentRec.extraMinutes)}
                </strong>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[30, 60, 120, 240].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() =>
                      saveRecord({
                        ...currentRec,
                        status:
                          currentRec.status === 'holiday' || currentRec.status === 'half_day'
                            ? 'holiday'
                            : 'extra_work',
                        extraMinutes: (currentRec.extraMinutes || 0) + mins,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 text-purple-700 dark:text-purple-300 text-[11px] font-bold"
                  >
                    <PlusCircle className="w-3 h-3" />
                    +{mins >= 60 ? `${mins / 60}h` : `${mins}m`} Extra
                  </button>
                ))}
                {currentRec.extraMinutes > 0 && (
                  <button
                    type="button"
                    onClick={() => saveRecord({ ...currentRec, extraMinutes: 0 })}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    title="Reset extra minutes for this day"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <input
              type="text"
              value={currentRec.note || ''}
              onChange={(e) => saveRecord({ ...currentRec, note: e.target.value })}
              placeholder="Optional note (e.g., Came 20 min late due to rain / Extra work for Saturday holiday)..."
              className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs"
            />
          </div>
        </div>

        {/* Right: Color-Coded Monthly Calendar */}
        <div className="lg:col-span-5 rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              {format(monthCursor, 'MMMM yyyy')}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMonthCursor((d) => subMonths(d, 1))}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setMonthCursor((d) => addMonths(d, 1))}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: leadingEmptyDays }).map((_, i) => (
              <div key={`empty-${i}`} />
            ))}
            {monthDays.map((day) => {
              const dStr = format(day, 'yyyy-MM-dd');
              const rec = records[dStr];
              const isSelected = dStr === selectedDate;
              const isToday = dStr === todayStr;
              const meta = rec ? getStatusMeta(rec.status) : null;
              return (
                <button
                  key={dStr}
                  type="button"
                  onClick={() => setSelectedDate(dStr)}
                  className={`h-10 rounded-xl border text-xs font-bold flex flex-col items-center justify-center relative transition-all ${
                    isSelected
                      ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                      : isToday
                      ? 'border-indigo-400 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200/80 dark:border-slate-800 hover:border-indigo-400 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <span>{format(day, 'd')}</span>
                  {meta && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                        isSelected ? 'bg-white' : meta.dot
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Color Legend */}
          <div className="flex flex-wrap gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
            {(Object.keys(STATUS_META) as VisibleAttendanceStatus[]).map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className={`w-2.5 h-2.5 rounded-full ${STATUS_META[k].dot}`} />
                {STATUS_META[k].label}
              </span>
            ))}
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
};
