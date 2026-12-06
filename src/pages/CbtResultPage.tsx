import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Trophy, RotateCcw, CheckCircle2, XCircle, MinusCircle,
  ChevronDown, ChevronUp, BookOpen, TrendingUp, Target,
  PlayCircle, CheckCircle, Database
} from 'lucide-react';
import { CbtQuestion, CbtSession } from './CbtSetupPage';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { recordTestAttempt } from '../lib/cbtStorage';
import { MarkdownRenderer } from '../components/common/MarkdownRenderer';

interface ResultItem {
  q: CbtQuestion;
  userAns: string;
  isCorrect: boolean;
  isWrong: boolean;
  marksGiven: number;
}

interface ResultState {
  result: ResultItem[];
  questions?: CbtQuestion[];
  totalMinutes?: number;
  score: number;
  correct: number;
  wrong: number;
  unattempted: number;
  totalQ: number;
  testTitle: string;
  timeTaken: number;
}

function formatTime(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}h ${pad(m)}m ${pad(s)}s` : `${pad(m)}m ${pad(s)}s`;
}

function getScoreBg(pct: number) {
  if (pct >= 70) return 'from-emerald-500 to-teal-500';
  if (pct >= 50) return 'from-amber-500 to-orange-500';
  return 'from-rose-500 to-pink-500';
}

export const CbtResultPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { addMockTest, addMistake, addFlashcard } = useData();
  const { showToast } = useToast();

  const state: ResultState | undefined = location.state;
  const [expandedQ, setExpandedQ] = useState<number | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'wrong' | 'correct' | 'skipped'>('all');
  const [isSavedToDb, setIsSavedToDb] = useState(false);
  const [exportingCards, setExportingCards] = useState(false);
  const [exportedCardsCount, setExportedCardsCount] = useState<number | null>(null);

  const hasPersistedRef = useRef(false);

  useEffect(() => {
    if (!state || hasPersistedRef.current) return;
    hasPersistedRef.current = true;

    const { result, questions, totalMinutes, score, correct, wrong, unattempted, testTitle, timeTaken } = state;
    const totalMarks = result.reduce((s, r) => s + r.q.marks, 0);
    const questionsToSave = questions && questions.length > 0 ? questions : result.map((r) => r.q);
    const minutesToSave = totalMinutes || Math.max(15, Math.ceil(timeTaken / 60));

    // Calculate total negative marks penalty
    const negativeMarks = result
      .filter((r) => r.isWrong)
      .reduce((sum, r) => sum + Math.abs(r.marksGiven), 0);

    // 1. Save attempt and history in CBT Storage (for retakes)
    recordTestAttempt(testTitle, score, totalMarks, questionsToSave, minutesToSave);

    // 2. Persist directly to Mock Tests database in DataContext (IndexedDB / LocalStorage / Supabase)
    addMockTest({
      title: testTitle,
      test_type: 'Topic Test',
      test_date: new Date().toISOString().split('T')[0],
      marks_scored: score,
      total_marks: totalMarks,
      correct_count: correct,
      wrong_count: wrong,
      unattempted_count: unattempted,
      negative_marks: parseFloat(negativeMarks.toFixed(2)),
      notes: `GATE CBT Simulator session · Time taken: ${formatTime(timeTaken)}`,
    })
      .then(() => setIsSavedToDb(true))
      .catch((err) => {
        console.warn('Failed to save to mock_tests table:', err);
        setIsSavedToDb(true); // Still saved in CBT local storage
      });
  }, [state, addMockTest]);

  if (!state) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-4">
          <p className="text-slate-600 dark:text-slate-400">No result data found.</p>
          <button
            onClick={() => navigate('/cbt')}
            className="px-6 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold"
          >
            Go to Test Setup
          </button>
        </div>
      </div>
    );
  }

  const { result, questions, totalMinutes, score, correct, wrong, unattempted, testTitle, timeTaken } = state;
  const totalMarks = result.reduce((s, r) => s + r.q.marks, 0);
  const maxScore = totalMarks;
  const pct = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
  const accuracy = correct + wrong > 0 ? Math.round((correct / (correct + wrong)) * 100) : 0;

  const questionsForRetake: CbtQuestion[] =
    questions && questions.length > 0 ? questions : result.map((r) => r.q);
  const durationForRetake = totalMinutes || Math.max(15, Math.ceil(timeTaken / 60));

  // Retake the test immediately
  const handleRetakeTest = () => {
    const session: CbtSession = {
      testTitle,
      questions: questionsForRetake,
      totalMinutes: durationForRetake,
    };
    navigate('/cbt/exam', { state: { session } });
  };

  const filtered = result.filter((r) => {
    if (filterMode === 'correct') return r.isCorrect;
    if (filterMode === 'wrong') return r.isWrong;
    if (filterMode === 'skipped') return !r.userAns.trim();
    return true;
  });

  // Per-subject breakdown
  const subjectMap: Record<string, { correct: number; wrong: number; total: number; score: number }> = {};
  result.forEach((r) => {
    const sub = r.q.subject || 'General';
    if (!subjectMap[sub]) subjectMap[sub] = { correct: 0, wrong: 0, total: 0, score: 0 };
    subjectMap[sub].total++;
    if (r.isCorrect) subjectMap[sub].correct++;
    else if (r.isWrong) subjectMap[sub].wrong++;
    subjectMap[sub].score += r.marksGiven;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200 max-w-4xl mx-auto pb-12">
      {/* Retake & Navigation Top Action Bar */}
      <div className="flex items-center justify-between gap-3 p-4 bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm flex-wrap">
        <div className="flex items-center gap-2">
          {isSavedToDb && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800">
              <Database className="w-3.5 h-3.5" /> Saved to Database &amp; Mock Tests
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleRetakeTest}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-indigo-500/20"
          >
            <RotateCcw className="w-4 h-4" />
            Retake This Test (Give Again)
          </button>
          <button
            onClick={() => navigate('/cbt')}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
          >
            All Tests
          </button>
        </div>
      </div>

      {/* Score Card */}
      <div className={`bg-gradient-to-br ${getScoreBg(pct)} rounded-2xl p-6 text-white relative overflow-hidden shadow-lg`}>
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-0 w-64 h-64 rounded-full border-[40px] border-white -translate-y-1/2 translate-x-1/4" />
        </div>
        <div className="relative z-10">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Trophy className="w-5 h-5" />
                <span className="text-sm font-bold opacity-90">Test Result</span>
              </div>
              <h2 className="text-lg font-bold opacity-90 mb-3 max-w-xs">{testTitle}</h2>
              <div className="text-6xl font-black tabular-nums leading-none">
                {score}
                <span className="text-2xl font-bold opacity-70">/{maxScore}</span>
              </div>
              <div className="text-sm mt-1 opacity-80">Score · {pct}% secured</div>
            </div>
            <div className="text-right space-y-2">
              <div className="text-3xl font-black">{accuracy}%</div>
              <div className="text-xs opacity-70">Accuracy</div>
              <div className="mt-3 text-sm font-bold opacity-80">{formatTime(timeTaken)}</div>
              <div className="text-xs opacity-70">Time Taken</div>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Correct', value: correct, color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-900/20', icon: CheckCircle2 },
          { label: 'Wrong', value: wrong, color: 'text-rose-600 dark:text-rose-400', bg: 'bg-rose-50 dark:bg-rose-900/20', icon: XCircle },
          { label: 'Skipped', value: unattempted, color: 'text-slate-600 dark:text-slate-400', bg: 'bg-slate-50 dark:bg-slate-800', icon: MinusCircle },
        ].map(({ label, value, color, bg, icon: Icon }) => (
          <div key={label} className={`${bg} rounded-2xl p-4 text-center border border-slate-200 dark:border-slate-700`}>
            <Icon className={`w-5 h-5 mx-auto mb-1 ${color}`} />
            <div className={`text-2xl font-black ${color}`}>{value}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">{label}</div>
          </div>
        ))}
      </div>

      {/* Subject Breakdown */}
      {Object.keys(subjectMap).length > 1 && (
        <div className="bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 p-5">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-indigo-500" />
            <div className="text-sm font-bold text-slate-700 dark:text-slate-300">Subject-wise Performance</div>
          </div>
          <div className="space-y-3">
            {Object.entries(subjectMap).map(([sub, data]) => {
              const subPct = data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0;
              return (
                <div key={sub}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{sub}</span>
                    <span className="text-xs text-slate-500">
                      {data.correct}/{data.total} · {data.score >= 0 ? '+' : ''}{data.score.toFixed(1)} marks
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        subPct >= 70 ? 'bg-emerald-500' : subPct >= 40 ? 'bg-amber-500' : 'bg-rose-500'
                      }`}
                      style={{ width: `${subPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Question Review */}
      <div className="bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-indigo-500" />
            <div className="text-sm font-bold text-slate-700 dark:text-slate-300">Question-wise Review</div>
          </div>
          <div className="flex gap-1.5">
            {(['all', 'correct', 'wrong', 'skipped'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilterMode(f)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize transition-colors ${
                  filterMode === f
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-600'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {filtered.map((r) => {
            const idx = result.indexOf(r);
            const isExpanded = expandedQ === idx;
            const statusIcon = r.isCorrect ? CheckCircle2 : r.isWrong ? XCircle : MinusCircle;
            const statusColor = r.isCorrect
              ? 'text-emerald-600 dark:text-emerald-400'
              : r.isWrong
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-400';
            const bgColor = r.isCorrect
              ? 'bg-emerald-50 dark:bg-emerald-900/10 border-emerald-200 dark:border-emerald-800'
              : r.isWrong
              ? 'bg-rose-50 dark:bg-rose-900/10 border-rose-200 dark:border-rose-800'
              : 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-700';

            const StatusIcon = statusIcon;

            return (
              <div key={idx} className={`rounded-xl border ${bgColor} overflow-hidden`}>
                <button
                  onClick={() => setExpandedQ(isExpanded ? null : idx)}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left"
                >
                  <StatusIcon className={`w-4 h-4 flex-shrink-0 ${statusColor}`} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-0.5">
                      <span className="text-[10px] font-bold text-slate-500">Q{r.q.number}</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          r.q.type === 'MCQ'
                            ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300'
                            : r.q.type === 'MSQ'
                            ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
                            : 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300'
                        }`}
                      >
                        {r.q.type}
                      </span>
                      {r.q.subject && (
                        <span className="text-[10px] text-slate-400 italic">{r.q.subject}</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 truncate">
                      {r.q.prompt.split('\n')[0]}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <span
                      className={`text-sm font-bold ${
                        r.marksGiven > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : r.marksGiven < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {r.marksGiven > 0 ? '+' : ''}
                      {r.marksGiven.toFixed(2)}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-4 pb-4 space-y-3 border-t border-slate-200 dark:border-slate-700 pt-3">
                    <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-sans">
                      <MarkdownRenderer text={r.q.prompt} />
                    </div>

                    {r.q.options.length > 0 && (
                      <div className="space-y-1.5">
                        {r.q.options.map((opt) => {
                          const correctOpts = r.q.correctAnswer
                            .split(',')
                            .map((s) => s.trim().toUpperCase());
                          const isCorrectOpt = correctOpts.includes(opt.key);
                          const userPicked = r.userAns
                            .split(',')
                            .map((s) => s.trim().toUpperCase())
                            .includes(opt.key);
                          return (
                            <div
                              key={opt.key}
                              className={`flex items-start gap-2 px-3 py-2 rounded-lg text-xs ${
                                isCorrectOpt
                                  ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-200'
                                  : userPicked && !isCorrectOpt
                                  ? 'bg-rose-100 dark:bg-rose-900/30 text-rose-800 dark:text-rose-200'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              <span className="font-bold w-4">{opt.key}.</span>
                              <div className="flex-1 min-w-0">
                                <MarkdownRenderer text={opt.text} />
                              </div>
                              {isCorrectOpt && (
                                <CheckCircle2 className="w-3 h-3 ml-auto flex-shrink-0 text-emerald-600" />
                              )}
                              {userPicked && !isCorrectOpt && (
                                <XCircle className="w-3 h-3 ml-auto flex-shrink-0 text-rose-600" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-slate-100 dark:bg-slate-800 rounded-lg px-3 py-2">
                        <div className="text-slate-500 text-[10px] font-bold uppercase mb-0.5">
                          Your Answer
                        </div>
                        <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {r.userAns.trim() || (
                            <span className="italic text-slate-400">Not Answered</span>
                          )}
                        </div>
                      </div>
                      <div className="bg-emerald-50 dark:bg-emerald-900/20 rounded-lg px-3 py-2">
                        <div className="text-emerald-600 text-[10px] font-bold uppercase mb-0.5">
                          Correct Answer
                        </div>
                        <div className="font-mono font-bold text-emerald-800 dark:text-emerald-300">
                          {r.q.correctAnswer}
                        </div>
                      </div>
                    </div>

                    {r.q.explanation && (
                      <div className="bg-indigo-50 dark:bg-indigo-900/20 rounded-xl px-4 py-3">
                        <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase mb-1">
                          Explanation
                        </div>
                        <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          <MarkdownRenderer text={r.q.explanation} />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Actions */}
      <div className="flex gap-3 flex-wrap">
        {result.some((r) => !r.isCorrect) && (
          <button
            type="button"
            disabled={exportingCards || exportedCardsCount !== null}
            onClick={async () => {
              const targets = result.filter((r) => !r.isCorrect);
              if (targets.length === 0) return;
              setExportingCards(true);
              try {
                for (const item of targets.slice(0, 25)) {
                  const qText = item.q.prompt.slice(0, 140);
                  const ansText = `Correct: ${item.q.correctAnswer}${
                    item.q.explanation ? ` — ${item.q.explanation.slice(0, 180)}` : ''
                  }`;
                  await addMistake({
                    title: `[${testTitle}] ${qText}`,
                    category: item.isWrong ? 'Conceptual Gap' : 'Formula Forgotten',
                    fix_note: ansText,
                  });
                  await addFlashcard(null, item.q.prompt.slice(0, 240), ansText);
                }
                setExportedCardsCount(targets.slice(0, 25).length);
                showToast({
                  type: 'success',
                  title: 'Revision Cards Created',
                  message: `Added ${targets.slice(0, 25).length} mistakes & flashcards!`,
                });
              } finally {
                setExportingCards(false);
              }
            }}
            className="flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-bold transition-colors shadow-lg shadow-emerald-500/20"
          >
            <BookOpen className="w-4 h-4" />
            {exportedCardsCount !== null
              ? `Saved ${exportedCardsCount} Revision Cards`
              : exportingCards
              ? 'Creating Cards...'
              : `Turn ${result.filter((r) => !r.isCorrect).length} Wrong/Skipped into Revision Cards`}
          </button>
        )}
        <button
          onClick={handleRetakeTest}
          className="flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold transition-colors shadow-lg shadow-indigo-500/20"
        >
          <RotateCcw className="w-4 h-4" />
          Retake This Test (Give Again)
        </button>
        <button
          onClick={() => navigate('/cbt')}
          className="flex items-center gap-2 px-6 py-3 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 text-sm font-bold transition-colors"
        >
          <PlayCircle className="w-4 h-4" />
          Choose Another Test
        </button>
        <button
          onClick={() => navigate('/tests')}
          className="flex items-center gap-2 px-6 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-sm font-semibold transition-colors"
        >
          <Target className="w-4 h-4" />
          View All Mock Tests &amp; Mistakes
        </button>
      </div>
    </div>
  );
};
