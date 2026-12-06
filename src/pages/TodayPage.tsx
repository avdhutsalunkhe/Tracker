import React from 'react';
import { GateCountdown } from '../components/common/GateCountdown';
import { NextUpCard } from '../components/today/NextUpCard';
import { DateSwitcher } from '../components/today/DateSwitcher';
import { HabitList } from '../components/today/HabitList';
import { TaskList } from '../components/today/TaskList';
import { TodayScheduleWidget } from '../components/today/TodayScheduleWidget';
import { TodayGateTopicsWidget } from '../components/today/TodayGateTopicsWidget';
import { WeeklyReviewCard } from '../components/analytics/WeeklyReviewCard';
import { DailyCheckInCard } from '../components/today/DailyCheckInCard';
import { BossChallengeCard } from '../components/today/BossChallengeCard';

export const TodayPage: React.FC = () => {
  const now = new Date();
  const isSunday = now.getDay() === 0;
  const isWindDown = now.getHours() >= 23 && now.getMinutes() >= 20;

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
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

      {/* 3. Today's Planned Study Schedule */}
      <TodayScheduleWidget />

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

