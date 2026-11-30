import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PlayCircle, Upload, FileText, Plus, Trash2, AlertCircle,
  Clock, Hash, Shuffle, BookOpen, RotateCcw, CheckCircle, Save,
  Award
} from 'lucide-react';
import { parseMdQuestions } from '../utils/mdQuizParser';
import {
  getSavedCbtTests,
  deleteSavedCbtTest,
  saveCbtTest,
  SavedCbtTest,
} from '../lib/cbtStorage';

// ─── Types ──────────────────────────────────────────────────────────────────
export type QuestionStatus = 'not-visited' | 'not-answered' | 'answered' | 'marked' | 'answered-marked';

export interface CbtQuestion {
  id: string;
  number: number;
  type: 'MCQ' | 'MSQ' | 'NAT';
  marks: 1 | 2;
  subject?: string;
  prompt: string;
  options: { key: string; text: string }[];
  correctAnswer: string;
  explanation?: string;
}

export interface CbtSession {
  testTitle: string;
  questions: CbtQuestion[];
  totalMinutes: number;
}

// ─── Markdown to CBT parser using mdQuizParser ──────────────────────────────
function parseMdToCbtQuestions(mdText: string): CbtQuestion[] {
  const parsed = parseMdQuestions(mdText);
  return parsed.map((q) => {
    const marksMatch = q.prompt.match(/\b(\d)\s*[Mm]ark/i);
    const marks: 1 | 2 = marksMatch ? (parseInt(marksMatch[1]) as 1 | 2) : q.type === 'NAT' ? 2 : 1;
    const subMatch = q.prompt.match(/^\s*(?:\*\*)?Subject(?:\*\*)?:\s*(.+)$/im);
    return {
      id: q.id,
      number: q.number,
      type: q.type,
      marks,
      subject: subMatch ? subMatch[1].trim() : undefined,
      prompt: q.prompt,
      options: q.options,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation || undefined,
    };
  });
}

// ─── Main Component ──────────────────────────────────────────────────────────
export const CbtSetupPage: React.FC = () => {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [testTitle, setTestTitle] = useState('');
  const [totalMinutes, setTotalMinutes] = useState(60);
  const [questions, setQuestions] = useState<CbtQuestion[]>([]);
  const [mdText, setMdText] = useState('');
  const [parseError, setParseError] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [showMd, setShowMd] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [savedSuccessMsg, setSavedSuccessMsg] = useState('');

  // Saved tests from persistent storage
  const [savedTests, setSavedTests] = useState<SavedCbtTest[]>([]);

  useEffect(() => {
    setSavedTests(getSavedCbtTests());
  }, []);

  const refreshSavedTests = () => {
    setSavedTests(getSavedCbtTests());
  };

  // Manual question form state
  const [manualQ, setManualQ] = useState<Partial<CbtQuestion>>({
    type: 'MCQ',
    marks: 1,
    options: [
      { key: 'A', text: '' },
      { key: 'B', text: '' },
      { key: 'C', text: '' },
      { key: 'D', text: '' },
    ],
  });
  const [manualPrompt, setManualPrompt] = useState('');
  const [manualCorrect, setManualCorrect] = useState('');
  const [manualSubject, setManualSubject] = useState('');

  const totalMarks = questions.reduce((s, q) => s + q.marks, 0);
  const mcqCount = questions.filter((q) => q.type === 'MCQ').length;
  const msqCount = questions.filter((q) => q.type === 'MSQ').length;
  const natCount = questions.filter((q) => q.type === 'NAT').length;

  // Launch any saved test directly into the CBT Exam
  const launchSavedTest = (test: SavedCbtTest) => {
    let qs = [...test.questions];
    if (shuffle) {
      qs = qs.sort(() => Math.random() - 0.5).map((q, i) => ({ ...q, number: i + 1 }));
    }
    const session: CbtSession = {
      testTitle: test.testTitle,
      questions: qs,
      totalMinutes: test.totalMinutes,
    };
    navigate('/cbt/exam', { state: { session } });
  };

  // Load saved test into editor
  const loadSavedTestIntoEditor = (test: SavedCbtTest) => {
    setQuestions(test.questions);
    setTestTitle(test.testTitle);
    setTotalMinutes(test.totalMinutes);
  };

  // Handle saving the current configured questions as a reusable test
  const handleSaveCurrentTest = () => {
    if (questions.length === 0) return;
    const finalTitle = testTitle.trim() || `Test (${questions.length} Qs)`;
    const newTest: SavedCbtTest = {
      id: `test-${Date.now()}`,
      testTitle: finalTitle,
      questions,
      totalMinutes,
      attemptCount: 0,
    };
    saveCbtTest(newTest);
    refreshSavedTests();
    setSavedSuccessMsg('Test saved! You can give or retake it anytime from Saved Tests below.');
    setTimeout(() => setSavedSuccessMsg(''), 4000);
  };

  const handleDeleteSaved = (id: string) => {
    deleteSavedCbtTest(id);
    refreshSavedTests();
  };

  const handleMdParse = () => {
    setParseError('');
    try {
      const parsed = parseMdToCbtQuestions(mdText);
      if (parsed.length === 0) {
        setParseError('No valid questions found. Check your Markdown format.');
        return;
      }
      setQuestions(parsed);
      if (!testTitle.trim()) {
        const firstSub = parsed.find((q) => q.subject)?.subject;
        setTestTitle(firstSub ? `${firstSub} Test` : `Practice Test (${parsed.length} Qs)`);
      }
      setShowMd(false);
    } catch (e) {
      setParseError('Parse error: ' + (e as Error).message);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fileNameWithoutExt = file.name.replace(/\.[^/.]+$/, '');
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      setMdText(text);
      try {
        const parsed = parseMdToCbtQuestions(text);
        if (parsed.length > 0) {
          setQuestions(parsed);
          setTestTitle(fileNameWithoutExt);
          setParseError('');
        } else {
          setShowMd(true);
        }
      } catch {
        setShowMd(true);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const addManualQuestion = () => {
    if (!manualPrompt.trim() || !manualCorrect.trim()) return;
    const q: CbtQuestion = {
      id: `manual-${Date.now()}`,
      number: questions.length + 1,
      type: manualQ.type as 'MCQ' | 'MSQ' | 'NAT',
      marks: manualQ.marks as 1 | 2,
      subject: manualSubject || undefined,
      prompt: manualPrompt.trim(),
      options:
        manualQ.type !== 'NAT'
          ? (manualQ.options ?? []).filter((o) => o.text.trim())
          : [],
      correctAnswer: manualCorrect.trim(),
    };
    setQuestions((prev) => [...prev, q]);
    setManualPrompt('');
    setManualCorrect('');
    if (!testTitle.trim()) {
      setTestTitle(manualSubject ? `${manualSubject} Test` : 'Custom Test');
    }
  };

  const removeQuestion = (id: string) => {
    setQuestions((prev) =>
      prev.filter((q) => q.id !== id).map((q, i) => ({ ...q, number: i + 1 }))
    );
  };

  const startTest = () => {
    if (questions.length === 0) return;
    let qs = [...questions];
    if (shuffle) {
      qs = qs.sort(() => Math.random() - 0.5).map((q, i) => ({ ...q, number: i + 1 }));
    }
    const finalTitle = testTitle.trim() || `GATE Test (${questions.length} Qs)`;
    const session: CbtSession = { testTitle: finalTitle, questions: qs, totalMinutes };
    navigate('/cbt/exam', { state: { session } });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          GATE CBT Simulator
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Full Computer-Based Test environment — MCQ · MSQ · NAT · Timer · Palette · Retake Tests
        </p>
      </div>

      {savedSuccessMsg && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle className="w-4 h-4 text-emerald-500 flex-shrink-0" />
          {savedSuccessMsg}
        </div>
      )}

      {/* ─── SAVED & RETAKE TESTS SECTION ───────────────────────────────────── */}
      {savedTests.length > 0 && (
        <div className="bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                Saved Tests — Give or Retake Test
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Re-attempt any previously saved test with a fresh timer and clean question palette.
              </p>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400">
              {savedTests.length} Saved
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {savedTests.map((t) => {
              const tMarks = t.questions.reduce((sum, q) => sum + (q.marks || 1), 0);
              return (
                <div
                  key={t.id}
                  className="flex flex-col justify-between p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all space-y-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 line-clamp-1">
                        {t.testTitle}
                      </h3>
                      {t.attemptCount > 0 ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                          Attempted ({t.attemptCount}x)
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          Saved Test
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 flex-wrap">
                      <span>{t.questions.length} Questions</span>
                      <span>•</span>
                      <span>{tMarks} Marks</span>
                      <span>•</span>
                      <span>{t.totalMinutes} min</span>
                    </div>

                    {t.lastScore !== undefined && (
                      <div className="mt-2 text-xs flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 font-semibold">
                        <Award className="w-3.5 h-3.5" />
                        <span>
                          Last Score: {t.lastScore.toFixed(1)} / {t.totalMarks ?? tMarks}
                        </span>
                        {t.lastAttemptDate && (
                          <span className="text-[10px] text-slate-400 font-normal">
                            ({new Date(t.lastAttemptDate).toLocaleDateString()})
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <button
                      onClick={() => launchSavedTest(t)}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors shadow-xs"
                    >
                      <PlayCircle className="w-3.5 h-3.5" />
                      {t.attemptCount > 0 ? 'Give Test Again' : 'Start Test'}
                    </button>
                    <button
                      onClick={() => loadSavedTestIntoEditor(t)}
                      title="Load into configuration editor"
                      className="py-2 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold transition-colors"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDeleteSaved(t.id)}
                      title="Delete test"
                      className="py-2 px-2 rounded-lg text-slate-400 hover:text-rose-500 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Test Settings */}
      <div className="bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
        <div className="text-sm font-bold text-slate-700 dark:text-slate-300">Test Settings</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1">
              Test Title
            </label>
            <input
              value={testTitle}
              onChange={(e) => setTestTitle(e.target.value)}
              placeholder="e.g. C Programming Test 1"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1">
              <Clock className="w-3 h-3 inline mr-1" />
              Duration (minutes)
            </label>
            <input
              type="number"
              min={5}
              max={360}
              value={totalMinutes}
              onChange={(e) => setTotalMinutes(Math.max(5, Math.min(360, Number(e.target.value))))}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
        <div className="flex items-center justify-between flex-wrap gap-2">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={shuffle}
              onChange={(e) => setShuffle(e.target.checked)}
              className="w-4 h-4 rounded accent-indigo-600"
            />
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1">
              <Shuffle className="w-3 h-3" /> Shuffle question order before starting
            </span>
          </label>

          {questions.length > 0 && (
            <button
              onClick={handleSaveCurrentTest}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-xs font-semibold transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              Save As Re-attemptable Test
            </button>
          )}
        </div>
      </div>

      {/* Add Questions */}
      <div className="bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
        <div className="text-sm font-bold text-slate-700 dark:text-slate-300">Add Questions</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Upload MD */}
          <button
            onClick={() => fileRef.current?.click()}
            className="flex flex-col items-center gap-2 p-5 rounded-xl border-2 border-dashed border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors"
          >
            <Upload className="w-6 h-6 text-emerald-500" />
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 text-center">
              Upload .md / .txt File
            </span>
            <span className="text-[10px] text-slate-400 text-center">Auto-parses MCQ, MSQ, NAT</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".md,.txt"
            className="hidden"
            onChange={handleFileUpload}
          />

          {/* Paste MD */}
          <button
            onClick={() => setShowMd((p) => !p)}
            className="flex flex-col items-center gap-2 p-5 rounded-xl border-2 border-dashed border-indigo-300 dark:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors"
          >
            <FileText className="w-6 h-6 text-indigo-500" />
            <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 text-center">
              Paste Markdown Text
            </span>
            <span className="text-[10px] text-slate-400 text-center">Quick copy-paste parser</span>
          </button>

          {/* Manual */}
          <button
            onClick={() => setShowManual((p) => !p)}
            className="flex flex-col items-center gap-2 p-5 rounded-xl border-2 border-dashed border-amber-300 dark:border-amber-700 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors"
          >
            <Plus className="w-6 h-6 text-amber-500" />
            <span className="text-xs font-bold text-amber-600 dark:text-amber-400 text-center">
              Add Question Manually
            </span>
            <span className="text-[10px] text-slate-400 text-center">Type MCQ / MSQ / NAT</span>
          </button>
        </div>

        {/* MD Paste area */}
        {showMd && (
          <div className="space-y-3 mt-2">
            <textarea
              value={mdText}
              onChange={(e) => setMdText(e.target.value)}
              rows={10}
              placeholder={
                '## Q1. [MCQ] [2 Marks]\nSubject: Algorithms\nWhat is the time complexity of Merge Sort?\nA) O(n)\nB) O(n log n)\nC) O(n²)\nD) O(log n)\nAnswer: B\nExplanation: Merge Sort divides and merges in O(n log n).\n---\n## Q2. [NAT] [1 Mark]\nSubject: Engineering Mathematics\nRank of a 3×3 identity matrix?\nAnswer: 3'
              }
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
            />
            {parseError && (
              <div className="flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {parseError}
              </div>
            )}
            <div className="flex gap-2">
              <button
                onClick={handleMdParse}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white transition-colors"
              >
                Parse Questions
              </button>
              <button
                onClick={() => setShowMd(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-xs font-bold transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Manual Form */}
        {showManual && (
          <div className="mt-2 p-4 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                  Type
                </label>
                <select
                  value={manualQ.type}
                  onChange={(e) =>
                    setManualQ((p) => ({
                      ...p,
                      type: e.target.value as 'MCQ' | 'MSQ' | 'NAT',
                      options:
                        e.target.value === 'NAT'
                          ? []
                          : [
                              { key: 'A', text: '' },
                              { key: 'B', text: '' },
                              { key: 'C', text: '' },
                              { key: 'D', text: '' },
                            ],
                    }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option>MCQ</option>
                  <option>MSQ</option>
                  <option>NAT</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                  Marks
                </label>
                <select
                  value={manualQ.marks}
                  onChange={(e) =>
                    setManualQ((p) => ({ ...p, marks: Number(e.target.value) as 1 | 2 }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value={1}>1 Mark</option>
                  <option value={2}>2 Marks</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                  Subject
                </label>
                <input
                  value={manualSubject}
                  onChange={(e) => setManualSubject(e.target.value)}
                  placeholder="e.g. C Programming"
                  className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                Question Prompt
              </label>
              <textarea
                value={manualPrompt}
                onChange={(e) => setManualPrompt(e.target.value)}
                rows={3}
                placeholder="Enter the question text…"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
              />
            </div>
            {manualQ.type !== 'NAT' && (
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-slate-500 uppercase block">
                  Options
                </label>
                {(['A', 'B', 'C', 'D'] as const).map((key) => (
                  <div key={key} className="flex items-center gap-2">
                    <span className="w-6 text-xs font-bold text-slate-500">{key}.</span>
                    <input
                      value={(manualQ.options ?? []).find((o) => o.key === key)?.text ?? ''}
                      onChange={(e) =>
                        setManualQ((p) => ({
                          ...p,
                          options: (p.options ?? []).map((o) =>
                            o.key === key ? { ...o, text: e.target.value } : o
                          ),
                        }))
                      }
                      placeholder={`Option ${key}`}
                      className="flex-1 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                ))}
              </div>
            )}
            <div>
              <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                Correct Answer{' '}
                {manualQ.type === 'MCQ'
                  ? '(e.g. B)'
                  : manualQ.type === 'MSQ'
                  ? '(e.g. A,C)'
                  : '(numeric, e.g. 42.5)'}
              </label>
              <input
                value={manualCorrect}
                onChange={(e) => setManualCorrect(e.target.value)}
                placeholder={manualQ.type === 'NAT' ? '42.5 or 40 to 45' : 'A'}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              onClick={addManualQuestion}
              disabled={!manualPrompt.trim() || !manualCorrect.trim()}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs font-bold text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5 inline mr-1" />
              Add Question
            </button>
          </div>
        )}
      </div>

      {/* Question List */}
      {questions.length > 0 && (
        <div className="bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">
              <Hash className="w-4 h-4 text-indigo-500" />
              {questions.length} Question{questions.length !== 1 ? 's' : ''} Loaded
            </div>
            <div className="flex gap-2 text-[11px] font-bold">
              <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
                MCQ: {mcqCount}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                MSQ: {msqCount}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300">
                NAT: {natCount}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                {totalMarks} Marks
              </span>
            </div>
          </div>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {questions.map((q, i) => (
              <div
                key={q.id}
                className="flex items-start gap-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-700"
              >
                <span className="w-6 h-6 rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-[10px] font-black flex items-center justify-center flex-shrink-0 mt-0.5">
                  {i + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        q.type === 'MCQ'
                          ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300'
                          : q.type === 'MSQ'
                          ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
                          : 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300'
                      }`}
                    >
                      {q.type}
                    </span>
                    <span className="text-[10px] text-slate-400">{q.marks}M</span>
                    {q.subject && (
                      <span className="text-[10px] text-slate-400 italic">{q.subject}</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 truncate">
                    {q.prompt.split('\n')[0]}
                  </p>
                </div>
                <button
                  onClick={() => removeQuestion(q.id)}
                  className="text-slate-400 hover:text-rose-500 transition-colors flex-shrink-0 mt-0.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Start Test */}
      <div className="flex flex-col sm:flex-row items-center gap-4">
        <button
          onClick={startTest}
          disabled={questions.length === 0}
          className="w-full sm:w-auto flex items-center justify-center gap-2 px-8 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-sm transition-colors shadow-lg shadow-indigo-500/20"
        >
          <PlayCircle className="w-5 h-5" />
          Start CBT Exam {questions.length > 0 ? `(${questions.length} Questions · ${totalMinutes} min)` : ''}
        </button>
        {questions.length === 0 && (
          <p className="text-xs text-slate-400 text-center sm:text-left">
            Upload a .md file or add questions above to begin.
          </p>
        )}
      </div>

      {/* Format Guide */}
      <details className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700">
        <summary className="px-5 py-3 text-xs font-bold text-slate-600 dark:text-slate-400 cursor-pointer flex items-center gap-2 select-none">
          <FileText className="w-3.5 h-3.5" />
          Markdown Format Guide (for .md upload or paste)
        </summary>
        <div className="px-5 pb-4">
          <pre className="text-[11px] text-slate-600 dark:text-slate-400 font-mono whitespace-pre-wrap leading-relaxed bg-slate-100 dark:bg-slate-900 rounded-xl p-3 mt-2">
{`## Q1. [MCQ] [2 Marks]
Subject: C Programming
Consider the following C program:
int a = 2 * 6 / 5 + 3.0 / 2 + 1;
The value of a is:
- (A) 4.9
- (B) 4.0
- (C) 4.5
- (D) 4

### Answer
**(D) 4**

### Explanation
Integer division truncates fractional part.`}
          </pre>
        </div>
      </details>
    </div>
  );
};
