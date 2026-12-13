import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { CbtQuestion, CbtSession, QuestionStatus } from './CbtSetupPage';
import { GateCalculatorModal } from '../components/common/GateCalculatorModal';
import { MarkdownRenderer } from '../components/common/MarkdownRenderer';
import { useData } from '../context/DataContext';
import {
  ChevronLeft, ChevronRight, Flag, RotateCcw, LogOut,
  Clock, AlertTriangle, CheckSquare, Hash, ZoomIn, ZoomOut,
  Maximize, Minimize, Calculator, CheckCircle2, XCircle, Eye, BookmarkPlus
} from 'lucide-react';

// ─── Scoring constants (GATE 2024 rules) ───────────────────────────────────
const MCQ_CORRECT_1 = 1;
const MCQ_WRONG_1 = -1 / 3;
const MCQ_CORRECT_2 = 2;
const MCQ_WRONG_2 = -2 / 3;
const MSQ_CORRECT_2 = 2;   // No negative for MSQ
const NAT_CORRECT_1 = 1;
const NAT_CORRECT_2 = 2;

function getMarks(q: CbtQuestion): { correct: number; negative: number } {
  if (q.type === 'MCQ') {
    return q.marks === 2
      ? { correct: MCQ_CORRECT_2, negative: MCQ_WRONG_2 }
      : { correct: MCQ_CORRECT_1, negative: MCQ_WRONG_1 };
  }
  if (q.type === 'MSQ') {
    return { correct: q.marks === 2 ? MSQ_CORRECT_2 : 1, negative: 0 };
  }
  // NAT
  return q.marks === 2
    ? { correct: NAT_CORRECT_2, negative: 0 }
    : { correct: NAT_CORRECT_1, negative: 0 };
}

function isNatCorrect(userAns: string, correct: string): boolean {
  const u = Number(userAns.trim());
  if (Number.isNaN(u)) return false;
  const rangeMatch = correct.match(/(-?\d+(?:\.\d+)?)\s*(?:to|-|–)\s*(-?\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    const mn = Math.min(Number(rangeMatch[1]), Number(rangeMatch[2]));
    const mx = Math.max(Number(rangeMatch[1]), Number(rangeMatch[2]));
    return u >= mn && u <= mx;
  }
  const c = Number(correct.trim());
  return !Number.isNaN(c) && Math.abs(u - c) <= 0.01;
}

function isMcqCorrect(userAns: string, correct: string): boolean {
  return userAns.trim().toUpperCase() === correct.trim().toUpperCase();
}

function isMsqCorrect(userAns: string, correct: string): boolean {
  const u = userAns.split(',').map(s => s.trim().toUpperCase()).filter(Boolean).sort().join(',');
  const c = correct.split(',').map(s => s.trim().toUpperCase()).filter(Boolean).sort().join(',');
  return u === c && u.length > 0;
}

// ─── Colour coding (matches GATE CBT) ──────────────────────────────────────
const STATUS_COLORS: Record<QuestionStatus, string> = {
  'not-visited':   'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200',
  'not-answered':  'bg-rose-500 text-white',
  'answered':      'bg-green-600 text-white',
  'marked':        'bg-purple-600 text-white',
  'answered-marked': 'bg-green-600 ring-2 ring-purple-400 text-white',
};

function padTime(n: number) { return String(n).padStart(2, '0'); }

function formatTime(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${padTime(h)}:${padTime(m)}:${padTime(s)}` : `${padTime(m)}:${padTime(s)}`;
}

function getEffectiveOptions(q: CbtQuestion): { key: string; text: string }[] {
  if (q.options && q.options.length > 0) return q.options;
  if (q.type === 'NAT') return [];
  // Runtime fallback: extract table-formatted options if saved before parser update
  const extracted: { key: string; text: string }[] = [];
  for (const line of (q.prompt || '').split('\n')) {
    if (line.trim().startsWith('|') && line.includes('|', 1)) {
      const cells = line
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((c) => c.trim());
      if (cells.length >= 2) {
        const m = cells[0].match(/^(?:\*\*|__)?\(?([A-Ea-e])\)?(?:\*\*|__)?\.?$/);
        if (m) {
          const key = m[1].toUpperCase();
          if (!extracted.some((o) => o.key === key)) {
            extracted.push({
              key,
              text: cells.slice(1).filter(Boolean).join('  |  ') || `Option ${key}`,
            });
          }
        }
      }
    }
  }
  if (extracted.length > 0) return extracted;
  return ['A', 'B', 'C', 'D'].map((k) => ({ key: k, text: `Option ${k}` }));
}

function renderPromptContent(text: string) {
  return (
    <div className="dark text-[15px] leading-relaxed text-slate-100 select-text">
      <MarkdownRenderer text={text} />
    </div>
  );
}

// ─── Component ─────────────────────────────────────────────────────────────
export const CbtExamPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { addMistake, subjects } = useData();
  const session: CbtSession | undefined = location.state?.session;

  // ── Guard ──
  if (!session || !session.questions.length) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1a2235] text-white">
        <div className="text-center space-y-4">
          <p className="text-lg font-semibold">No test session found.</p>
          <button onClick={() => navigate('/cbt')}
            className="px-6 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-bold">
            Back to Test Setup
          </button>
        </div>
      </div>
    );
  }

  const { questions, totalMinutes, testTitle } = session;

  // ── State ──
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});           // idx -> answer string
  const [statuses, setStatuses] = useState<Record<number, QuestionStatus>>({}); // idx -> status
  const [timeLeft, setTimeLeft] = useState(totalMinutes * 60);
  const [perQuestionLimit, setPerQuestionLimit] = useState<number>(120); // 120s default per question (0 = Off)
  const [qTimeLeft, setQTimeLeft] = useState<number>(120);
  const [checkedQuestions, setCheckedQuestions] = useState<Record<number, boolean>>({});
  const [timedOutQuestions, setTimedOutQuestions] = useState<Record<number, boolean>>({});
  const [loggedMistakeQs, setLoggedMistakeQs] = useState<Record<number, boolean>>({});
  const [showPalette, setShowPalette] = useState(true);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showQuitModal, setShowQuitModal] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const natInputRef = useRef<HTMLInputElement>(null);

  const q = questions[currentIdx];
  const totalQ = questions.length;
  const [showCalcModal, setShowCalcModal] = useState(false);

  const zoomIn = () => setZoom(z => Math.min(150, z + 10));
  const zoomOut = () => setZoom(z => Math.max(75, z - 10));
  const resetZoom = () => setZoom(100);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Keyboard shortcuts: Ctrl +/-/0 for zoom
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          zoomIn();
        } else if (e.key === '-') {
          e.preventDefault();
          zoomOut();
        } else if (e.key === '0') {
          e.preventDefault();
          resetZoom();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  // ── Timer ──
  useEffect(() => {
    if (submitted) return;
    if (timeLeft <= 0) { handleSubmit(); return; }
    const id = setInterval(() => setTimeLeft(t => {
      if (t <= 1) { clearInterval(id); return 0; }
      return t - 1;
    }), 1000);
    return () => clearInterval(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted]);

  // Auto-submit overall exam when combined timer hits 0
  useEffect(() => {
    if (!submitted && timeLeft === 0) handleSubmit();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft]);

  // Reset per-question timer whenever question changes or limit changes (if not already checked/locked)
  useEffect(() => {
    if (perQuestionLimit <= 0) {
      setQTimeLeft(0);
      return;
    }
    if (!checkedQuestions[currentIdx]) {
      setQTimeLeft(perQuestionLimit);
    }
  }, [currentIdx, perQuestionLimit, checkedQuestions]);

  // Per-question countdown running simultaneously with overall timer
  useEffect(() => {
    if (submitted || perQuestionLimit <= 0 || checkedQuestions[currentIdx]) return;
    const id = setInterval(() => {
      setQTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [submitted, perQuestionLimit, currentIdx, checkedQuestions]);

  // When per-question timer hits 0 -> auto-submit & lock that question + reveal answer
  useEffect(() => {
    if (submitted || perQuestionLimit <= 0) return;
    if (qTimeLeft === 0 && !checkedQuestions[currentIdx]) {
      setTimedOutQuestions((prev) => ({ ...prev, [currentIdx]: true }));
      setCheckedQuestions((prev) => ({ ...prev, [currentIdx]: true }));
    }
  }, [qTimeLeft, submitted, perQuestionLimit, currentIdx, checkedQuestions]);

  // Mark current as "not-answered" when first visited
  useEffect(() => {
    setStatuses(prev => {
      if (!prev[currentIdx]) return { ...prev, [currentIdx]: 'not-answered' };
      return prev;
    });
  }, [currentIdx]);

  // ── Answer helpers ──
  const getAnswer = () => answers[currentIdx] ?? '';

  const setMcqAnswer = (opt: string) => {
    if (checkedQuestions[currentIdx]) return;
    setAnswers(prev => ({ ...prev, [currentIdx]: opt }));
    setStatuses(prev => {
      const cur = prev[currentIdx];
      const isMarked = cur === 'marked' || cur === 'answered-marked';
      return { ...prev, [currentIdx]: isMarked ? 'answered-marked' : 'answered' };
    });
  };

  const toggleMsqOption = (opt: string) => {
    if (checkedQuestions[currentIdx]) return;
    setAnswers(prev => {
      const cur = prev[currentIdx] ?? '';
      const parts = cur ? cur.split(',').map(s => s.trim()).filter(Boolean) : [];
      const idx2 = parts.indexOf(opt);
      if (idx2 >= 0) parts.splice(idx2, 1); else parts.push(opt);
      parts.sort();
      const newVal = parts.join(',');
      return { ...prev, [currentIdx]: newVal };
    });
    setStatuses(prev => {
      const cur = prev[currentIdx];
      const isMarked = cur === 'marked' || cur === 'answered-marked';
      return { ...prev, [currentIdx]: isMarked ? 'answered-marked' : 'answered' };
    });
  };

  const setNatAnswer = (val: string) => {
    if (checkedQuestions[currentIdx]) return;
    // Allow digits, decimal point, minus sign
    const cleaned = val.replace(/[^0-9.\-]/g, '');
    setAnswers(prev => ({ ...prev, [currentIdx]: cleaned }));
    setStatuses(prev => {
      const cur = prev[currentIdx];
      const isMarked = cur === 'marked' || cur === 'answered-marked';
      const hasVal = cleaned.trim().length > 0;
      if (!hasVal) return { ...prev, [currentIdx]: isMarked ? 'marked' : 'not-answered' };
      return { ...prev, [currentIdx]: isMarked ? 'answered-marked' : 'answered' };
    });
  };

  const clearAnswer = () => {
    setAnswers(prev => { const n = { ...prev }; delete n[currentIdx]; return n; });
    setStatuses(prev => {
      const cur = prev[currentIdx];
      const isMarked = cur === 'marked' || cur === 'answered-marked';
      return { ...prev, [currentIdx]: isMarked ? 'marked' : 'not-answered' };
    });
  };

  const toggleMark = () => {
    setStatuses(prev => {
      const cur = prev[currentIdx] ?? 'not-visited';
      if (cur === 'answered') return { ...prev, [currentIdx]: 'answered-marked' };
      if (cur === 'answered-marked') return { ...prev, [currentIdx]: 'answered' };
      if (cur === 'marked') return { ...prev, [currentIdx]: 'not-answered' };
      return { ...prev, [currentIdx]: 'marked' };
    });
  };

  const goTo = useCallback((idx: number) => {
    if (idx < 0 || idx >= totalQ) return;
    setCurrentIdx(idx);
  }, [totalQ]);

  // ── Submit ──
  const handleSubmit = useCallback(() => {
    if (submitted) return;
    setSubmitted(true);
    setShowSubmitModal(false);

    // Calculate result
    let score = 0;
    let correct = 0;
    let wrong = 0;
    let unattempted = 0;

    const result = questions.map((q, i) => {
      const userAns = answers[i] ?? '';
      const { correct: cMark, negative } = getMarks(q);
      let isCorrect = false;
      let isWrong = false;

      if (!userAns.trim()) {
        unattempted++;
        return { q, userAns, isCorrect: false, isWrong: false, marksGiven: 0 };
      }

      if (q.type === 'MCQ') isCorrect = isMcqCorrect(userAns, q.correctAnswer);
      else if (q.type === 'MSQ') isCorrect = isMsqCorrect(userAns, q.correctAnswer);
      else isCorrect = isNatCorrect(userAns, q.correctAnswer);

      if (!isCorrect && q.type !== 'MSQ') isWrong = true;

      const marksGiven = isCorrect ? cMark : (isWrong ? negative : 0);
      score += marksGiven;
      if (isCorrect) correct++;
      else if (isWrong) wrong++;

      return { q, userAns, isCorrect, isWrong, marksGiven };
    });

    navigate('/cbt/result', {
      state: {
        result,
        questions,
        totalMinutes,
        score: parseFloat(score.toFixed(2)),
        correct,
        wrong,
        unattempted,
        totalQ,
        testTitle,
        timeTaken: totalMinutes * 60 - timeLeft,
      },
      replace: true,
    });
  }, [submitted, questions, answers, navigate, testTitle, totalMinutes, timeLeft, totalQ]);

  // ── Status counts ──
  const answered = Object.values(statuses).filter(s => s === 'answered' || s === 'answered-marked').length;
  const notAnswered = Object.values(statuses).filter(s => s === 'not-answered').length;
  const marked = Object.values(statuses).filter(s => s === 'marked' || s === 'answered-marked').length;
  const notVisited = totalQ - Object.keys(statuses).length;

  const timerColor = timeLeft < 300 ? 'text-rose-400' : timeLeft < 900 ? 'text-amber-400' : 'text-emerald-400';

  // ── MSQ selected options ──
  const msqSelected = q.type === 'MSQ'
    ? (getAnswer() ? getAnswer().split(',').map(s => s.trim()).filter(Boolean) : [])
    : [];

  return (
    <div className="h-[100dvh] overflow-hidden flex flex-col bg-[#1a2235] text-slate-100 select-none">

      {/* ── TOP BAR ── */}
      <header className="bg-[#0f1623] border-b border-slate-700 px-4 py-2.5 flex items-center justify-between gap-3 flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center">
            <span className="text-xs font-black text-white">G</span>
          </div>
          <div>
            <div className="text-xs font-bold text-slate-100 leading-tight truncate max-w-[150px] sm:max-w-xs">{testTitle}</div>
            <div className="text-[10px] text-slate-400">GATE CBT Simulator</div>
          </div>
        </div>

        {/* Center Controls: Dual Timers (Overall + Per-Question), Zoom, Fullscreen */}
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {/* 1. Overall Combined Timer */}
          <div
            className={`flex items-center gap-1.5 font-mono text-sm sm:text-base font-black tabular-nums px-2.5 py-1 rounded-xl bg-slate-800/80 border border-slate-700 ${timerColor}`}
            title="Overall Combined Exam Timer"
          >
            <Clock className="w-3.5 h-3.5" />
            <span className="text-[10px] font-sans font-bold uppercase opacity-70 hidden sm:inline">Total</span>
            {formatTime(timeLeft)}
          </div>

          {/* 2. Separate Per-Question Timer */}
          <div
            className={`flex items-center gap-1.5 font-mono text-sm sm:text-base font-black tabular-nums px-2.5 py-1 rounded-xl border ${
              perQuestionLimit <= 0
                ? 'bg-slate-800/60 border-slate-700 text-slate-400'
                : qTimeLeft <= 15
                ? 'bg-rose-950/60 border-rose-500/60 text-rose-400 animate-pulse'
                : qTimeLeft <= 30
                ? 'bg-amber-950/50 border-amber-500/50 text-amber-300'
                : 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
            }`}
            title="Per-Question Timer (resets on question change; auto-submits question at 00:00)"
          >
            <span className="text-[10px] font-sans font-bold uppercase opacity-80">Q{currentIdx + 1}</span>
            <span>{perQuestionLimit > 0 ? formatTime(qTimeLeft) : 'Off'}</span>
            <select
              value={perQuestionLimit}
              onChange={(e) => setPerQuestionLimit(Number(e.target.value))}
              className="ml-1 bg-slate-900/90 border border-slate-700 rounded text-[10px] font-sans font-bold text-slate-200 px-1 py-0.5 focus:outline-none"
              title="Set per-question time limit"
            >
              <option value={60}>1m</option>
              <option value={90}>1.5m</option>
              <option value={120}>2m</option>
              <option value={180}>3m</option>
              <option value={0}>Off</option>
            </select>
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center gap-1 bg-slate-800/90 px-2 py-1 rounded-xl border border-slate-700 text-xs">
            <span className="text-slate-400 text-[10px] font-bold mr-1 hidden md:inline">ZOOM</span>
            <button
              onClick={zoomOut}
              title="Zoom Out (Ctrl -)"
              className="w-6 h-6 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 font-bold flex items-center justify-center transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={resetZoom}
              title="Reset Zoom to 100% (Ctrl 0)"
              className="px-2 h-6 rounded-lg bg-slate-700 hover:bg-slate-600 text-[11px] font-mono font-bold text-slate-200 transition-colors"
            >
              {zoom}%
            </button>
            <button
              onClick={zoomIn}
              title="Zoom In (Ctrl +)"
              className="w-6 h-6 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 font-bold flex items-center justify-center transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* GATE Virtual Calculator */}
          <button
            type="button"
            onClick={() => setShowCalcModal(true)}
            title="GATE Virtual Scientific Calculator"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-indigo-300 transition-colors"
          >
            <Calculator className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Calc</span>
          </button>

          {/* Fullscreen Button */}
          <button
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen (F11)' : 'Enter Fullscreen (F11)'}
            className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-300 transition-colors"
          >
            {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
            <span className="text-[11px] font-bold">{isFullscreen ? 'Exit' : 'Full'}</span>
          </button>
        </div>

        <button
          onClick={() => setShowQuitModal(true)}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-xs font-bold transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Quit
        </button>
      </header>

      {/* ── MAIN ── */}
      <div className="flex flex-1 min-h-0 overflow-hidden">

        {/* ─ Question Area (Zoomable) ─ */}
        <div
          className="flex-1 flex flex-col min-w-0 min-h-0"
          style={{ fontSize: `${zoom}%` }}
        >

          {/* Question header */}
          <div className="px-4 sm:px-6 pt-4 pb-2.5 flex items-center justify-between gap-2 border-b border-slate-700/60 shrink-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full bg-indigo-700/50 text-indigo-200 text-xs font-bold">
                Q {currentIdx + 1} / {totalQ}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                q.type === 'MCQ' ? 'bg-blue-700/50 text-blue-200' :
                q.type === 'MSQ' ? 'bg-amber-700/50 text-amber-200' :
                'bg-purple-700/50 text-purple-200'
              }`}>
                {q.type}
              </span>
              <span className="text-xs text-slate-400">
                {q.marks === 2 ? '2 Marks' : '1 Mark'}
                {q.type === 'MCQ' && ` | –${(getMarks(q).negative * -1).toFixed(2)} negative`}
              </span>
              {q.subject && <span className="text-xs text-slate-500 italic">{q.subject}</span>}
            </div>
            <button
              onClick={toggleMark}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors border ${
                statuses[currentIdx] === 'marked' || statuses[currentIdx] === 'answered-marked'
                  ? 'bg-purple-600 border-purple-500 text-white'
                  : 'bg-slate-700 border-slate-600 text-slate-300 hover:bg-purple-700 hover:border-purple-500'
              }`}
            >
              <Flag className="w-3 h-3" />
              {statuses[currentIdx] === 'marked' || statuses[currentIdx] === 'answered-marked'
                ? 'Marked' : 'Mark for Review'}
            </button>
          </div>

          {/* Scrollable Question & Options Body */}
          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
            {/* Question text with formatted code blocks */}
            <div>
              {renderPromptContent(q.prompt)}
            </div>

          {/* Options / NAT Input */}
          <div className="px-1 sm:px-2 pb-4 flex-1">
            {/* MCQ */}
            {q.type === 'MCQ' && (
              <div className="space-y-2 mt-2">
                {getEffectiveOptions(q).map(opt => {
                  const selected = getAnswer() === opt.key;
                  return (
                    <button
                      key={opt.key}
                      onClick={() => setMcqAnswer(opt.key)}
                      className={`w-full text-left flex items-start gap-3 px-4 py-3 rounded-xl border transition-all ${
                        selected
                          ? 'bg-indigo-600/30 border-indigo-500 text-indigo-100'
                          : 'bg-slate-800/60 border-slate-600/60 hover:border-slate-500 text-slate-200'
                      }`}
                    >
                      <span className={`flex-shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center text-xs font-black mt-0.5 ${
                        selected ? 'border-indigo-400 bg-indigo-500 text-white' : 'border-slate-500 text-slate-400'
                      }`}>
                        {opt.key}
                      </span>
                      <div className="dark text-sm leading-relaxed flex-1 min-w-0">
                        <MarkdownRenderer text={opt.text} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* MSQ */}
            {q.type === 'MSQ' && (
              <div className="space-y-2 mt-2">
                <p className="text-[11px] text-amber-400 font-semibold mb-3">
                  ⚠ MSQ — Select ALL correct options. No negative marking.
                </p>
                {getEffectiveOptions(q).map(opt => {
                  const selected = msqSelected.includes(opt.key);
                  return (
                    <button
                      key={opt.key}
                      onClick={() => toggleMsqOption(opt.key)}
                      className={`w-full text-left flex items-start gap-3 px-4 py-3 rounded-xl border transition-all ${
                        selected
                          ? 'bg-amber-600/25 border-amber-500 text-amber-100'
                          : 'bg-slate-800/60 border-slate-600/60 hover:border-slate-500 text-slate-200'
                      }`}
                    >
                      <span className={`flex-shrink-0 w-6 h-6 rounded-md border-2 flex items-center justify-center text-xs font-black mt-0.5 ${
                        selected ? 'border-amber-400 bg-amber-500 text-white' : 'border-slate-500 text-slate-400'
                      }`}>
                        {selected ? '✓' : opt.key}
                      </span>
                      <div className="dark text-sm leading-relaxed flex-1 min-w-0">
                        <MarkdownRenderer text={`**${opt.key}.** ${opt.text}`} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* NAT */}
            {q.type === 'NAT' && (
              <div className="mt-4 space-y-2.5">
                <p className="text-[11px] text-purple-300 font-semibold">
                  NAT — Type your numeric answer using your keyboard. No negative marking.
                </p>
                <div className="flex items-center gap-3 flex-wrap">
                  <input
                    ref={natInputRef}
                    type="text"
                    inputMode="decimal"
                    disabled={Boolean(checkedQuestions[currentIdx])}
                    value={getAnswer()}
                    onChange={e => setNatAnswer(e.target.value)}
                    placeholder="Enter numeric answer…"
                    className="w-64 max-w-full px-4 py-3 rounded-xl bg-slate-800 border-2 border-purple-600 text-purple-100 font-mono text-lg font-bold text-center focus:outline-none focus:border-purple-400 placeholder-slate-500 disabled:opacity-60"
                  />
                  {getAnswer() && (
                    <span className="text-sm text-slate-400">
                      = <span className="text-purple-300 font-mono font-bold">{getAnswer()}</span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Instant Question-by-Question Answer & Mistake Check Card */}
            {checkedQuestions[currentIdx] && (() => {
              const userAns = (answers[currentIdx] || '').trim();
              const isAttempted = userAns.length > 0;
              const isCorrect =
                isAttempted &&
                (q.type === 'MCQ'
                  ? isMcqCorrect(userAns, q.correctAnswer)
                  : q.type === 'MSQ'
                  ? isMsqCorrect(userAns, q.correctAnswer)
                  : isNatCorrect(userAns, q.correctAnswer));
              const wasTimedOut = Boolean(timedOutQuestions[currentIdx]);
              const marksInfo = getMarks(q);

              return (
                <div
                  className={`mt-5 p-4 rounded-2xl border space-y-2.5 text-xs ${
                    isCorrect
                      ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-100'
                      : 'bg-rose-950/35 border-rose-500/40 text-rose-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 font-extrabold text-sm">
                      {isCorrect ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          <span className="text-emerald-300">
                            Correct! (+{marksInfo.correct} {marksInfo.correct === 1 ? 'mark' : 'marks'})
                          </span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-4 h-4 text-rose-400" />
                          <span className="text-rose-300">
                            {wasTimedOut && !isAttempted
                              ? 'Time Expired — Question Auto-Submitted (0 marks)'
                              : isAttempted
                              ? `Incorrect (${marksInfo.negative < 0 ? `${marksInfo.negative.toFixed(2)}` : '0'} marks)`
                              : 'Unattempted (0 marks)'}
                          </span>
                        </>
                      )}
                    </div>

                    {!isCorrect && (
                      <button
                        type="button"
                        disabled={Boolean(loggedMistakeQs[currentIdx])}
                        onClick={() => {
                          const matchedSubj = subjects.find((s) =>
                            (q.subject || '').toLowerCase().includes(s.name.toLowerCase())
                          );
                          void addMistake({
                            subject_id: matchedSubj?.id || subjects[0]?.id || '',
                            title: `CBT Mistake (Q${q.number}): ${q.prompt.slice(0, 70)}`,
                            category: 'Conceptual Gap',
                            fix_note: `Your answer: ${userAns || 'None'} | Official: ${q.correctAnswer}. ${q.explanation || ''}`.slice(0, 400),
                            resolved: false,
                          });
                          setLoggedMistakeQs((prev) => ({ ...prev, [currentIdx]: true }));
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-[11px] font-bold"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        {loggedMistakeQs[currentIdx] ? 'Saved to Mistakes' : 'Save to Mistake Notebook'}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-4 text-[11px] pt-1">
                    <div>
                      <span className="opacity-70">Your Answer:</span>{' '}
                      <strong className="font-mono">{userAns || 'Not Attempted'}</strong>
                    </div>
                    <div>
                      <span className="opacity-70">Official Answer:</span>{' '}
                      <strong className="font-mono text-emerald-300">{q.correctAnswer}</strong>
                    </div>
                  </div>

                  {q.explanation && (
                    <div className="pt-2 border-t border-white/10 text-slate-200 leading-relaxed">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Explanation
                      </div>
                      <MarkdownRenderer text={q.explanation} />
                    </div>
                  )}
                </div>
              );
            })()}
            </div>
          </div>

          {/* ── Bottom Action Bar ── */}
          <div className="px-4 py-3 bg-[#0f1623] border-t border-slate-700 flex items-center justify-between gap-2 flex-wrap text-sm shrink-0">
            <div className="flex gap-2">
              <button
                onClick={clearAnswer}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 border border-slate-600 text-xs font-bold text-slate-300 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                Clear
              </button>
              <button
                onClick={() => setShowPalette(p => !p)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 border border-slate-600 text-xs font-bold text-slate-300 transition-colors md:hidden"
              >
                <Hash className="w-3 h-3" />
                Palette
              </button>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => goTo(currentIdx - 1)}
                disabled={currentIdx === 0}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-30 border border-slate-600 text-xs font-bold transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                onClick={() => {
                  setStatuses(prev => {
                    const cur = prev[currentIdx];
                    const isMarked = cur === 'marked' || cur === 'answered-marked';
                    if (!isMarked) return { ...prev, [currentIdx]: isMarked ? 'answered-marked' : 'marked' };
                    return prev;
                  });
                  if (currentIdx < totalQ - 1) goTo(currentIdx + 1);
                }}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-600 border border-purple-600 text-xs font-bold text-white transition-colors"
              >
                <Flag className="w-3 h-3" />
                Mark & Next
              </button>
              <button
                type="button"
                onClick={() => setCheckedQuestions((prev) => ({ ...prev, [currentIdx]: true }))}
                disabled={Boolean(checkedQuestions[currentIdx])}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-bold text-white transition-colors"
                title="Check this question's answer & explanation right now"
              >
                <Eye className="w-3.5 h-3.5" />
                {checkedQuestions[currentIdx] ? 'Checked' : 'Check Answer'}
              </button>
              {currentIdx < totalQ - 1 && (
                <button
                  onClick={() => goTo(currentIdx + 1)}
                  className="flex items-center gap-1 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white transition-colors"
                >
                  Save & Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                onClick={() => setShowSubmitModal(true)}
                className="flex items-center gap-1 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition-colors"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                Submit Test
              </button>
            </div>
          </div>
        </div>

        {/* ─ Question Palette ─ */}
        <aside className={`w-64 flex-shrink-0 bg-[#0f1623] border-l border-slate-700 flex flex-col min-h-0 transition-all ${
          showPalette ? 'flex' : 'hidden'
        } md:flex`}>
          {/* Legend */}
          <div className="px-3 pt-3 pb-2 border-b border-slate-700 space-y-1.5">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">Question Palette</div>
            {[
              { status: 'not-visited' as QuestionStatus, label: `Not Visited (${notVisited})` },
              { status: 'not-answered' as QuestionStatus, label: `Not Answered (${notAnswered})` },
              { status: 'answered' as QuestionStatus, label: `Answered (${answered})` },
              { status: 'marked' as QuestionStatus, label: `Marked for Review (${marked})` },
            ].map(({ status, label }) => (
              <div key={status} className="flex items-center gap-2">
                <span className={`w-5 h-5 rounded text-[10px] flex items-center justify-center font-bold ${STATUS_COLORS[status]}`}>1</span>
                <span className="text-[11px] text-slate-400">{label}</span>
              </div>
            ))}
          </div>

          {/* Grid */}
          <div className="p-3 grid grid-cols-5 gap-2 content-start flex-1 min-h-0 overflow-y-auto">
            {questions.map((_, i) => {
              const st = statuses[i] ?? 'not-visited';
              const isCurrent = i === currentIdx;
              return (
                <button
                  key={i}
                  onClick={() => goTo(i)}
                  className={`w-9 h-9 rounded-lg text-xs font-bold transition-all ${STATUS_COLORS[st]} ${
                    isCurrent ? 'ring-2 ring-white scale-110' : 'hover:scale-105'
                  }`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>

          {/* Submit button */}
          <div className="p-3 border-t border-slate-700">
            <button
              onClick={() => setShowSubmitModal(true)}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold text-white transition-colors"
            >
              Submit Test
            </button>
          </div>
        </aside>
      </div>

      {/* ── Submit Confirmation Modal ── */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-[#1a2235] border border-slate-600 rounded-2xl p-6 w-full max-w-sm space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-700/40 flex items-center justify-center">
                <CheckSquare className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <div className="font-bold text-slate-100">Submit Test?</div>
                <div className="text-xs text-slate-400">This action cannot be undone.</div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm text-center">
              <div className="bg-slate-800 rounded-xl py-2">
                <div className="font-bold text-emerald-400">{answered}</div>
                <div className="text-[11px] text-slate-400">Answered</div>
              </div>
              <div className="bg-slate-800 rounded-xl py-2">
                <div className="font-bold text-rose-400">{notAnswered}</div>
                <div className="text-[11px] text-slate-400">Not Answered</div>
              </div>
              <div className="bg-slate-800 rounded-xl py-2">
                <div className="font-bold text-purple-400">{marked}</div>
                <div className="text-[11px] text-slate-400">Marked Review</div>
              </div>
              <div className="bg-slate-800 rounded-xl py-2">
                <div className="font-bold text-slate-400">{notVisited}</div>
                <div className="text-[11px] text-slate-400">Not Visited</div>
              </div>
            </div>
            <div className="text-xs text-slate-400 text-center">Time remaining: <span className={`font-mono font-bold ${timerColor}`}>{formatTime(timeLeft)}</span></div>
            <div className="flex gap-3">
              <button onClick={() => setShowSubmitModal(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-sm font-bold text-slate-200 transition-colors">
                Cancel
              </button>
              <button onClick={handleSubmit}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold text-white transition-colors">
                Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Quit Confirmation Modal ── */}
      {showQuitModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-[#1a2235] border border-slate-600 rounded-2xl p-6 w-full max-w-sm space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-8 h-8 text-rose-400" />
              <div>
                <div className="font-bold text-slate-100">Quit Test?</div>
                <div className="text-xs text-slate-400">Your progress will be lost.</div>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setShowQuitModal(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-sm font-bold transition-colors">
                Continue Test
              </button>
              <button onClick={() => navigate('/cbt', { replace: true })}
                className="flex-1 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-sm font-bold text-white transition-colors">
                Quit
              </button>
            </div>
          </div>
        </div>
      )}

      <GateCalculatorModal isOpen={showCalcModal} onClose={() => setShowCalcModal(false)} />
    </div>
  );
};
