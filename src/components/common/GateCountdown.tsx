import React, { useState } from 'react';
import { useData } from '../../context/DataContext';
import { callFreeAi } from '../../lib/summarizer';
import { differenceInCalendarDays, parseISO, format } from 'date-fns';
import { Flame, Clock, Calendar, ArrowRight, Target, Sparkles, RefreshCw, Trophy, Loader2, AlarmClock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { WakeUpProtocolModal } from '../today/WakeUpProtocolModal';

const MOTIVATION_QUOTES = [
  'Discipline beats mood. Even 25 focused minutes today protects your momentum.',
  'Top rankers are built in ordinary mornings when nobody is watching.',
  'Every wrong PYQ you fix today is +2 free marks in the real exam.',
  'Small daily consistency compounds faster than once-a-week 12-hour marathons.',
  'Finish your hardest subject in the first 2 hours — win the morning, win the day.',
  'Clarity comes from solving, not just watching lectures. Do 10 problems now.',
  'Do not fear the whole syllabus. Master just today’s queue.',
];

function getStreakMilestone(streak: number): { label: string; nextTarget: number } {
  if (streak >= 50) return { label: '50-Day Legend', nextTarget: 100 };
  if (streak >= 21) return { label: '21-Day Unstoppable', nextTarget: 50 };
  if (streak >= 7) return { label: '7-Day Warrior', nextTarget: 21 };
  return { label: 'Building Momentum', nextTarget: 7 };
}

interface GateCountdownProps {
  compact?: boolean;
}

export const GateCountdown: React.FC<GateCountdownProps> = ({ compact = false }) => {
  const { settings, selectedDateStudyHours, activeStreak, mistakes } = useData();
  const [quoteIdx, setQuoteIdx] = useState(() => new Date().getDate() % MOTIVATION_QUOTES.length);
  const [aiPepTalk, setAiPepTalk] = useState<string | null>(null);
  const [loadingPep, setLoadingPep] = useState(false);
  const [showWakeModal, setShowWakeModal] = useState(false);

  const examDate = settings?.gate_exam_date || '2027-02-06';
  const goalHours = settings?.daily_study_goal_hours || 6.0;

  // Calculate days left
  let daysRemaining = 0;
  try {
    const today = new Date();
    const target = parseISO(examDate);
    daysRemaining = differenceInCalendarDays(target, today);
    if (daysRemaining < 0) daysRemaining = 0;
  } catch {
    daysRemaining = 0;
  }

  const studyPercent = Math.min(100, Math.round((selectedDateStudyHours / goalHours) * 100));
  const milestone = getStreakMilestone(activeStreak);
  const unresolvedMistakes = mistakes.filter((m) => !m.is_resolved).length;

  const handleGeneratePepTalk = async () => {
    setLoadingPep(true);
    try {
      const res = await callFreeAi(
        'You are a sharp, encouraging GATE mentor. Write 2 punchy, practical sentences of motivation based on the student stats. No fluff.',
        `Days left to GATE: ${daysRemaining}. Current streak: ${activeStreak} days. Today's study: ${selectedDateStudyHours}h / ${goalHours}h. Unresolved mistakes: ${unresolvedMistakes}.`,
        160
      );
      if (res?.text) setAiPepTalk(res.text.trim());
    } finally {
      setLoadingPep(false);
    }
  };

  if (compact) {
    return (
      <div className="p-3.5 rounded-xl bg-gradient-to-br from-indigo-950/60 to-slate-900/90 border border-indigo-500/30 text-white shadow-md">
        <div className="flex items-center justify-between text-xs text-indigo-300 font-medium mb-1.5">
          <span className="flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-indigo-400" />
            GATE Countdown
          </span>
          <span className="font-bold text-white tracking-wide">{daysRemaining} Days</span>
        </div>
        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px] text-slate-300">
            <span>Study Goal</span>
            <span className="font-semibold text-indigo-200">
              {selectedDateStudyHours}h / {goalHours}h ({studyPercent}%)
            </span>
          </div>
          <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-gradient-to-r from-indigo-500 to-emerald-400 h-full rounded-full transition-all duration-500"
              style={{ width: `${studyPercent}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-[#141927] to-[#1a120b] text-white p-5 sm:p-6 border border-orange-500/30 shadow-xl">
      {/* Decorative ambient background blur */}
      <div className="absolute -top-12 -right-12 w-48 h-48 bg-orange-500/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-8 -left-8 w-40 h-40 bg-emerald-500/15 rounded-full blur-2xl pointer-events-none" />

      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
        {/* Left: Days Remaining & Dynamic Motivation */}
        <div className="flex items-start gap-4 flex-1 min-w-0">
          <div className="p-3 rounded-2xl bg-orange-500/15 border border-orange-400/35 shrink-0 text-center min-w-[78px]">
            <span className="text-2xl sm:text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-orange-200 via-white to-amber-300 leading-none">
              {daysRemaining}
            </span>
            <span className="block text-[10px] font-semibold text-orange-300 uppercase tracking-wider mt-0.5">
              Days Left
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/10 text-slate-200 border border-white/15">
                <Calendar className="w-3 h-3 text-orange-300" /> {format(parseISO(examDate), 'MMM d, yyyy')}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-400/30">
                <Flame className="w-3 h-3 text-amber-400 fill-amber-400" /> {activeStreak}d Streak
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                <Trophy className="w-3 h-3" /> {milestone.label} ({activeStreak}/{milestone.nextTarget})
              </span>
            </div>

            <p className="text-sm sm:text-base font-bold text-slate-100 mt-2 leading-snug">
              {aiPepTalk || MOTIVATION_QUOTES[quoteIdx]}
            </p>

            <div className="flex flex-wrap items-center gap-2 mt-2">
              <button
                type="button"
                onClick={() => {
                  setAiPepTalk(null);
                  setQuoteIdx((i) => (i + 1) % MOTIVATION_QUOTES.length);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-slate-200 transition-colors"
              >
                <RefreshCw className="w-3 h-3" />
                Next Quote
              </button>
              <button
                type="button"
                disabled={loadingPep}
                onClick={handleGeneratePepTalk}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-500/20 hover:bg-orange-500/30 border border-orange-400/30 text-[11px] font-bold text-orange-200 transition-colors"
              >
                {loadingPep ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                {loadingPep ? 'Coaching...' : 'AI Pep Talk'}
              </button>
              <button
                type="button"
                onClick={() => setShowWakeModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-amber-200 transition-colors"
              >
                <AlarmClock className="w-3 h-3" />
                5 AM Sleep Protocol
              </button>
              {settings?.secondary_exam_title && settings?.secondary_exam_date && (
                <span className="text-[11px] text-slate-300 tabular-nums">
                  · {settings.secondary_exam_title}:{' '}
                  {Math.max(0, differenceInCalendarDays(parseISO(settings.secondary_exam_date), new Date()))}d left
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Today's Focus Hours vs Goal */}
        <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row items-stretch sm:items-center gap-3 bg-slate-900/70 backdrop-blur-md p-3.5 rounded-xl border border-slate-800 shrink-0">
          <div className="flex-1 min-w-[155px]">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-orange-400" /> Today&apos;s Focus
              </span>
              <span className="font-bold text-slate-200 tabular-nums">
                {selectedDateStudyHours}h <span className="text-slate-500 font-normal">/ {goalHours}h</span>
              </span>
            </div>
            <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  studyPercent >= 100
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                    : 'bg-gradient-to-r from-orange-500 to-amber-400'
                }`}
                style={{ width: `${studyPercent}%` }}
              />
            </div>
          </div>

          <Link
            to="/timer"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-extrabold transition-colors shrink-0 shadow-sm"
          >
            Start 25m Focus
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      <WakeUpProtocolModal
        isOpen={showWakeModal}
        onClose={() => setShowWakeModal(false)}
      />
    </div>
  );
};

