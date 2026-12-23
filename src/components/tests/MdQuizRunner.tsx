import React, { useEffect, useMemo, useState } from 'react';
import { ParsedMdQuestion, isQuestionCorrect } from '../../utils/mdQuizParser';
import { MarkdownRenderer } from '../common/MarkdownRenderer';
import { callFreeAi } from '../../lib/summarizer';
import { useData } from '../../context/DataContext';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  HelpCircle,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  XCircle,
} from 'lucide-react';

interface MdQuizRunnerProps {
  questions: ParsedMdQuestion[];
  onComplete?: (score: { correct: number; total: number }) => void;
}

export const MdQuizRunner: React.FC<MdQuizRunnerProps> = ({ questions, onComplete }) => {
  const { addMistake } = useData();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [savedMistakeIds, setSavedMistakeIds] = useState<Record<string, boolean>>({});
  const [aiAnswers, setAiAnswers] = useState<Record<string, string>>({});
  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [elapsedSecs, setElapsedSecs] = useState(0);

  useEffect(() => {
    if (submitted || questions.length === 0) return;
    const id = window.setInterval(() => setElapsedSecs((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [submitted, questions.length]);

  const fmtTime = (secs: number) =>
    `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;

  const stats = useMemo(() => {
    let correct = 0;
    let attempted = 0;
    for (const q of questions) {
      const ans = answers[q.id];
      if (ans && ans.trim()) {
        attempted += 1;
        if (isQuestionCorrect(q, ans)) correct += 1;
      }
    }
    return { correct, attempted, total: questions.length };
  }, [questions, answers]);

  const handleMcqSelect = (qId: string, key: string) => {
    if (submitted || checkedIds[qId]) return;
    setAnswers((prev) => ({ ...prev, [qId]: key }));
  };

  const handleMsqToggle = (qId: string, key: string) => {
    if (submitted || checkedIds[qId]) return;
    setAnswers((prev) => {
      const current = (prev[qId] || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const next = current.includes(key)
        ? current.filter((k) => k !== key)
        : [...current, key].sort();
      return { ...prev, [qId]: next.join(',') };
    });
  };

  const handleNatChange = (qId: string, val: string) => {
    if (submitted || checkedIds[qId]) return;
    setAnswers((prev) => ({ ...prev, [qId]: val }));
  };

  const handleCheckQuestion = (qId: string) => {
    setCheckedIds((prev) => ({ ...prev, [qId]: true }));
  };

  const handleViewAiAnswer = async (q: ParsedMdQuestion, userAns: string) => {
    setCheckedIds((prev) => ({ ...prev, [q.id]: true }));
    if (aiAnswers[q.id] || aiLoadingId === q.id) return;

    setAiLoadingId(q.id);
    try {
      const optionsText = q.options.length
        ? `\nOptions:\n${q.options.map((o) => `${o.key}) ${o.text}`).join('\n')}`
        : '';
      const res = await callFreeAi(
        'You are an expert GATE CS/DA tutor. Give a crisp, step-by-step solution with exact formulas/calculations, state the final correct answer clearly, and briefly warn about the common trap.',
        `Question (${q.type}):\n${q.prompt}${optionsText}\n\nOfficial Answer: ${q.correctAnswer || 'Not provided — derive carefully'}\nStudent Attempt: ${userAns.trim() || 'Not attempted'}\nExisting Note: ${q.explanation || 'None'}`,
        700
      );
      if (res?.text) {
        setAiAnswers((prev) => ({
          ...prev,
          [q.id]: res.text,
        }));
      } else {
        setAiAnswers((prev) => ({
          ...prev,
          [q.id]: q.explanation || `Official Answer: **${q.correctAnswer || 'N/A'}** *(AI server was busy — tap View Answer (AI) again to retry)*`,
        }));
      }
    } catch {
      setAiAnswers((prev) => ({
        ...prev,
        [q.id]: q.explanation || `Correct Answer: **${q.correctAnswer || 'N/A'}**`,
      }));
    } finally {
      setAiLoadingId(null);
    }
  };

  const handleSubmit = () => {
    setSubmitted(true);
    onComplete?.({ correct: stats.correct, total: stats.total });
  };

  const handleReset = () => {
    setAnswers({});
    setCheckedIds({});
    setSavedMistakeIds({});
    setAiAnswers({});
    setAiLoadingId(null);
    setElapsedSecs(0);
    setSubmitted(false);
  };

  const handleLogMistake = async (q: ParsedMdQuestion, userAns: string) => {
    if (savedMistakeIds[q.id]) return;
    setSavedMistakeIds((prev) => ({ ...prev, [q.id]: true }));
    const cleanPrompt = q.prompt.replace(/[#*`>\n]+/g, ' ').trim().slice(0, 140);
    const fixNote =
      aiAnswers[q.id] ||
      q.explanation ||
      `Correct Answer: ${q.correctAnswer || 'N/A'}${userAns ? ` (Answered: ${userAns})` : ''}`;
    await addMistake({
      title: `[Q${q.number} · ${q.type}] ${cleanPrompt}`,
      category: 'Conceptual Gap',
      fix_note: fixNote.slice(0, 800),
    });
  };

  return (
    <div className="space-y-4">
      {/* Live Practice Stopwatch Bar */}
      {questions.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 text-xs">
          <div className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 tabular-nums">
            <Clock className="w-3.5 h-3.5 text-indigo-500" />
            <span>Elapsed: {fmtTime(elapsedSecs)}</span>
            {stats.attempted > 0 && (
              <span className="text-[11px] font-semibold text-slate-400">
                · ~{Math.round(elapsedSecs / stats.attempted)}s / Q
              </span>
            )}
          </div>
          <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
            {stats.attempted}/{stats.total} answered
          </span>
        </div>
      )}
      {/* Score Summary Banner after Submit */}
      {submitted && (
        <div className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
              Test Submitted
            </div>
            <div className="text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              Score: {stats.correct} / {stats.total} (
              {stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0}%)
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              Attempted: {stats.attempted}/{stats.total}
            </div>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retake</span>
          </button>
        </div>
      )}

      {/* Question Cards */}
      {questions.map((q) => {
        const userAns = answers[q.id] || '';
        const isQChecked = submitted || Boolean(checkedIds[q.id]);
        const isCorrect = isQChecked && isQuestionCorrect(q, userAns);
        const isAttempted = Boolean(userAns.trim());

        return (
          <div
            key={q.id}
            className={`p-4 rounded-xl border space-y-3 ${
              isQChecked
                ? isCorrect
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/20'
                  : isAttempted
                    ? 'border-rose-300 dark:border-rose-800 bg-rose-50/30 dark:bg-rose-950/20'
                    : 'border-amber-300 dark:border-amber-800 bg-amber-50/20 dark:bg-amber-950/10'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60'
            }`}
          >
            {/* Question Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-[11px] font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                  Q{q.number}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                    q.type === 'NAT'
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : q.type === 'MSQ'
                        ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
                        : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                  }`}
                >
                  {q.type}
                </span>
              </div>

              {isQChecked && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-bold ${
                    isCorrect
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isAttempted
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {isCorrect ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Correct</span>
                    </>
                  ) : isAttempted ? (
                    <>
                      <XCircle className="w-4 h-4" />
                      <span>Incorrect</span>
                    </>
                  ) : (
                    <>
                      <HelpCircle className="w-4 h-4" />
                      <span>Unattempted</span>
                    </>
                  )}
                </span>
              )}
            </div>

            {/* Question Stem */}
            <div className="text-xs text-slate-900 dark:text-slate-100 overflow-x-auto">
              <MarkdownRenderer text={q.prompt} />
            </div>

            {/* Answer Input: NAT vs MCQ/MSQ */}
            {q.type === 'NAT' ? (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Enter Numerical Answer (NAT):
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={isQChecked}
                    value={userAns}
                    onChange={(e) => handleNatChange(q.id, e.target.value)}
                    placeholder="Type numeric value (e.g. 42 or 3.14)..."
                    className="w-full sm:w-64 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-semibold tabular-nums outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-80"
                  />
                  {!isQChecked && (
                    <button
                      type="button"
                      disabled={!isAttempted}
                      onClick={() => handleCheckQuestion(q.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Submit Q{q.number}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={aiLoadingId === q.id}
                    onClick={() => handleViewAiAnswer(q, userAns)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-bold transition-colors"
                  >
                    {aiLoadingId === q.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{aiLoadingId === q.id ? 'Solving...' : 'View Answer (AI)'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {q.type === 'MSQ' && (
                  <p className="text-[11px] text-purple-600 dark:text-purple-400 font-semibold">
                    Multiple Select (MSQ): Select all correct options
                  </p>
                )}
                {q.options.map((opt) => {
                  const selectedList = userAns
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  const isSelected = selectedList.includes(opt.key);
                  const correctList = q.correctAnswer
                    .split(',')
                    .map((s) => s.trim().toUpperCase())
                    .filter(Boolean);
                  const isOptCorrect = correctList.includes(opt.key);

                  let optStyle =
                    'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200';
                  if (isQChecked) {
                    if (isOptCorrect) {
                      optStyle =
                        'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-100';
                    } else if (isSelected && !isOptCorrect) {
                      optStyle =
                        'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-100';
                    }
                  } else if (isSelected) {
                    optStyle =
                      'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100';
                  }

                  return (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={isQChecked}
                      onClick={() =>
                        q.type === 'MSQ'
                          ? handleMsqToggle(q.id, opt.key)
                          : handleMcqSelect(q.id, opt.key)
                      }
                      className={`w-full flex items-start gap-2.5 p-3 rounded-xl border text-left text-xs transition-all ${optStyle}`}
                    >
                      <span
                        className={`w-5 h-5 ${
                          q.type === 'MSQ' ? 'rounded-md' : 'rounded-full'
                        } border flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5 ${
                          isSelected
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {opt.key}
                      </span>
                      <div className="min-w-0 flex-1 overflow-x-auto">
                        <MarkdownRenderer text={opt.text} />
                      </div>
                    </button>
                  );
                })}
                <div className="pt-1 flex flex-wrap items-center justify-end gap-2">
                  {!isQChecked && (
                    <button
                      type="button"
                      disabled={!isAttempted}
                      onClick={() => handleCheckQuestion(q.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Submit Q{q.number}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={aiLoadingId === q.id}
                    onClick={() => handleViewAiAnswer(q, userAns)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-bold transition-colors"
                  >
                    {aiLoadingId === q.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    <span>{aiLoadingId === q.id ? 'Solving...' : 'View Answer (AI)'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Revealed Answer & Explanation after Submit */}
            {isQChecked && (
              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-emerald-700 dark:text-emerald-300">
                      Correct Answer: <code className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60">{q.correctAnswer || 'N/A'}</code>
                    </span>
                    {isAttempted && (
                      <span className="text-slate-600 dark:text-slate-300">
                        Your Answer: <code className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">{userAns}</code>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(savedMistakeIds[q.id])}
                    onClick={() => handleLogMistake(q, userAns)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                      savedMistakeIds[q.id]
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3" />
                    <span>{savedMistakeIds[q.id] ? 'Saved to Mistakes ✓' : 'Log Mistake'}</span>
                  </button>
                </div>
                {q.explanation && (
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                      Explanation
                    </div>
                    <MarkdownRenderer text={q.explanation} />
                  </div>
                )}
                {aiAnswers[q.id] && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 overflow-x-auto">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300 mb-1 flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      AI Step-by-Step Answer
                    </div>
                    <MarkdownRenderer text={aiAnswers[q.id]} />
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Submit Button */}
      {!submitted && questions.length > 0 && (
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-slate-500 tabular-nums">
            {stats.attempted} of {stats.total} answered
          </span>
          <button
            type="button"
            onClick={handleSubmit}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm"
          >
            <Send className="w-4 h-4" />
            <span>Submit &amp; Show Answers</span>
          </button>
        </div>
      )}
    </div>
  );
};
