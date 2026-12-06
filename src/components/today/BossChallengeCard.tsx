import React, { useMemo, useState } from 'react';
import { format, subDays } from 'date-fns';
import { ShieldCheck, Snowflake, Trophy, Flame, CheckCircle2 } from 'lucide-react';
import { useData } from '../../context/DataContext';

const FREEZE_KEY = 'avdhut_streak_freeze_v1';

export const BossChallengeCard: React.FC = () => {
  const { activeStreak, sessions, topics, mockTests } = useData();
  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const [freezeUsedDates, setFreezeUsedDates] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FREEZE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const earnedFreezes = Math.min(3, Math.floor(activeStreak / 7) + 1);
  const availableFreezes = Math.max(0, earnedFreezes - freezeUsedDates.length);
  const protectedToday = freezeUsedDates.includes(todayStr);

  const handleUseFreeze = () => {
    if (protectedToday || availableFreezes <= 0) return;
    const next = [...freezeUsedDates, todayStr];
    setFreezeUsedDates(next);
    try {
      localStorage.setItem(FREEZE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const stats = useMemo(() => {
    const weekAgo = format(subDays(new Date(), 6), 'yyyy-MM-dd');
    const weekMins = sessions
      .filter((s) => s.session_date >= weekAgo)
      .reduce((sum, s) => sum + (s.duration_minutes || 0), 0);
    const weekHours = Number((weekMins / 60).toFixed(1));
    const weekMocks = mockTests.filter((m) => (m.test_date || '') >= weekAgo).length;
    const revisedTopics = topics.filter((t) => (t.revision_count || 0) > 0).length;
    const completedTopics = topics.filter((t) => t.status === 'Completed').length;

    let lcSolved = 0;
    try {
      const raw = localStorage.getItem('avdhut_ai_leetcode_solved_v1');
      if (raw) {
        lcSolved = Object.values(JSON.parse(raw) as Record<string, boolean>).filter(Boolean).length;
      }
    } catch {
      lcSolved = 0;
    }

    const totalXp =
      Math.round((sessions.reduce((s, x) => s + (x.duration_minutes || 0), 0) / 60) * 15) +
      completedTopics * 50 +
      mockTests.length * 100 +
      lcSolved * 25;

    const rank =
      totalXp >= 3000
        ? 'Grandmaster Architect'
        : totalXp >= 1500
        ? 'Gold AI Engineer'
        : totalXp >= 500
        ? 'Silver Builder'
        : 'Bronze Apprentice';

    return {
      weekHours,
      weekMocks,
      revisedTopics,
      lcSolved,
      totalXp,
      rank,
    };
  }, [sessions, topics, mockTests]);

  const bosses = [
    { id: 'b-hours', label: 'Log 10h Focus This Week', cur: stats.weekHours, target: 10, unit: 'h' },
    { id: 'b-dsa', label: 'Solve 5+ LeetCode DSA', cur: stats.lcSolved, target: 5, unit: '' },
    { id: 'b-mock', label: 'Complete 1 Mock Test This Week', cur: stats.weekMocks, target: 1, unit: '' },
    { id: 'b-rev', label: 'Revise 5 GATE Topics', cur: stats.revisedTopics, target: 5, unit: '' },
  ];

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-amber-500" />
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Weekly Boss Challenges &amp; Streak Freeze
            </h3>
            <p className="text-[11px] text-slate-500">
              Rank: <span className="font-bold text-indigo-600 dark:text-indigo-400">{stats.rank}</span> • {stats.totalXp} XP
            </p>
          </div>
        </div>

        {/* Streak Freeze Pill */}
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-600 dark:text-sky-300 text-xs font-bold">
            <Snowflake className="w-3.5 h-3.5" />
            <span>{availableFreezes} Freezes</span>
          </div>
          <button
            type="button"
            disabled={protectedToday || availableFreezes <= 0}
            onClick={handleUseFreeze}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              protectedToday
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30'
                : 'bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-40'
            }`}
          >
            {protectedToday ? <ShieldCheck className="w-3.5 h-3.5" /> : <Flame className="w-3.5 h-3.5" />}
            {protectedToday ? 'Streak Protected Today' : 'Use Freeze'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {bosses.map((b) => {
          const pct = Math.min(100, Math.round((b.cur / b.target) * 100));
          const done = b.cur >= b.target;
          return (
            <div
              key={b.id}
              className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                done
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-slate-50 dark:bg-slate-900/70 border-slate-200/70 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold truncate">{b.label}</span>
                {done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full ${done ? 'bg-emerald-500' : 'bg-indigo-500'}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="text-[10px] font-mono text-slate-500">
                {b.cur}{b.unit} / {b.target}{b.unit} ({pct}%)
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
