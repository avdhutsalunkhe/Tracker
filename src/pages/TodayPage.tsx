import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { QrCode, BookOpen, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  loadLastReadingSession,
  syncLastReadingFromCloud,
  syncBookLibraryFromCloud,
  loadBookLibrary,
  LastReadingSession,
} from '../lib/bookLibrary';
import { GateCountdown } from '../components/common/GateCountdown';
import { QrLoginScannerModal } from '../components/common/QrLoginScannerModal';
import { NextUpCard } from '../components/today/NextUpCard';
import { DateSwitcher } from '../components/today/DateSwitcher';
import { HabitList } from '../components/today/HabitList';
import { TaskList } from '../components/today/TaskList';
import { TodayScheduleWidget } from '../components/today/TodayScheduleWidget';
import { ConsistencyCoachCard } from '../components/today/ConsistencyCoachCard';
import { TodayGateTopicsWidget } from '../components/today/TodayGateTopicsWidget';
import { WeeklyReviewCard } from '../components/analytics/WeeklyReviewCard';
import { DailyCheckInCard } from '../components/today/DailyCheckInCard';
import { BossChallengeCard } from '../components/today/BossChallengeCard';

export const TodayPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [lastReading, setLastReading] = useState<LastReadingSession | null>(() => loadLastReadingSession());
  const now = new Date();

  useEffect(() => {
    if (!user?.id) return;
    syncLastReadingFromCloud(user.id).then((session) => {
      if (session) setLastReading(session);
    });
    syncBookLibraryFromCloud(user.id);
  }, [user?.id]);
  const isSunday = now.getDay() === 0;
  const isWindDown = now.getHours() >= 23 && now.getMinutes() >= 20;

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Mobile-only Quick QR Login Scanner */}
      <div className="md:hidden flex items-center justify-between gap-3 p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60">
        <div className="text-xs">
          <div className="font-extrabold text-indigo-700 dark:text-indigo-300">
            Log In PC via QR
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Scan QR shown on your PC login screen
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowQrScanner(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0 shadow-sm"
        >
          <QrCode className="w-4 h-4" />
          Scan QR
        </button>
      </div>

      <QrLoginScannerModal
        isOpen={showQrScanner}
        onClose={() => setShowQrScanner(false)}
      />
      {isWindDown && (
        <div className="p-3.5 rounded-2xl bg-indigo-950/90 border border-indigo-500/40 text-indigo-100 text-xs flex items-center justify-between gap-3">
          <span>
            <strong>23:20 Wind-Down Guard:</strong> Wrap up &amp; log your 15-second Daily Check-In below so you're fresh for your 05:30 wake-up routine.
          </span>
        </div>
      )}
      {/* 1. Motivating GATE Countdown & Daily Goal Header */}
      <GateCountdown />

      {/* 2. Sunday Weekly Review */}
      {isSunday && <WeeklyReviewCard />}

      {/* 3. Smart Recommendation Engine */}
      <NextUpCard />

      {/* Continue Reading Memory Card */}
      {lastReading && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Continue Reading · {lastReading.pct}%
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {lastReading.title}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const libBook = lastReading.bookId
                ? loadBookLibrary().find((b) => b.id === lastReading.bookId)
                : undefined;
              navigate('/reader', {
                state: {
                  title: lastReading.title,
                  subtitle: lastReading.subtitle,
                  storagePath: lastReading.storagePath,
                  topicId: lastReading.topicId,
                  sourceUrl: lastReading.sourceUrl,
                  bookId: lastReading.bookId,
                  markdown: libBook?.markdown ?? lastReading.markdownPreview,
                },
              });
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0 shadow-xs"
          >
            <span>Resume</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3. Today's Planned Study Schedule */}
      <TodayScheduleWidget />

      {/* Consistency System & Morning YouTube Alarm */}
      <ConsistencyCoachCard />

      {/* 4. GATE Topics & Subtopics Quick Access */}
      <TodayGateTopicsWidget />

      {/* 4. Date Switcher */}
      <DateSwitcher />

      {/* 5. Habit Checklist and Daily Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <HabitList />
        <TaskList />
      </div>

      {/* 6. 15-Second Daily Check-In & Weekly Boss Challenges */}
      <BossChallengeCard />
      <DailyCheckInCard />
    </div>
  );
};

