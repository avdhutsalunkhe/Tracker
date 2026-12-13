import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PlayCircle, Upload, FileText, Plus, Trash2, AlertCircle,
  Clock, Hash, Shuffle, BookOpen, RotateCcw, CheckCircle, Save,
  Award, ArrowRight, Calendar, Sparkles, Loader2
} from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { DropZone } from '../components/common/DropZone';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { loadBookLibraryFromIdb } from '../lib/bookLibrary';
import { loadPyqBank, syncPyqBankFromCloud } from '../lib/pyqBank';
import { getCachedStudyDocuments, fetchStudyDocumentText } from '../lib/studyDocuments';
import { generateAiGateCbtQuestions } from '../lib/summarizer';
import {
  fetchHuggingFaceMmluQuestions,
  fetchOpenTriviaQuestions,
  MmluConfig,
} from '../lib/freeReferenceApis';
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
export function computeRecommendedMinutes(qs: CbtQuestion[]): number {
  const total = qs.reduce((sum, q) => {
    if (q.type === 'MCQ') return sum + (q.marks === 2 ? 2.5 : 1.5);
    if (q.type === 'NAT') return sum + (q.marks === 2 ? 3.5 : 2);
    return sum + (q.marks === 2 ? 4 : 2.5);
  }, 0);
  return Math.max(1, Math.min(360, Math.round(total)));
}

export function parseMdToCbtQuestions(mdText: string): CbtQuestion[] {
  const parsed = parseMdQuestions(mdText);
  return parsed.map((q) => {
    const marksMatch = q.prompt.match(/(?:\b([12])\s*[Mm]arks?\b|\(([12])\s*[Mm]\))/);
    const parsedMarks = marksMatch ? Number(marksMatch[1] ?? marksMatch[2]) : null;
    const marks: 1 | 2 = parsedMarks === 1 || parsedMarks === 2
      ? parsedMarks
      : q.type === 'MCQ'
        ? 1
        : 2;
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
  const { subjects, topics, flashcards, mistakes } = useData();
  const { user } = useAuth();

  const [aiTopicChoice, setAiTopicChoice] = useState<string>('ALL');
  const [aiCount, setAiCount] = useState<number>(5);
  const [aiUseNotes, setAiUseNotes] = useState(true);
  const [aiUseDpp, setAiUseDpp] = useState(true);
  const [aiUsePyq, setAiUsePyq] = useState(true);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState('');

  const [freeBankLoading, setFreeBankLoading] = useState<string | null>(null);

  const handleLaunchFreeBankTest = async (
    kind: 'mmlu' | 'opentdb',
    param: MmluConfig | 18 | 19,
    label: string
  ) => {
    setFreeBankLoading(label);
    setAiError('');
    try {
      const qs =
        kind === 'mmlu'
          ? await fetchHuggingFaceMmluQuestions(param as MmluConfig, 10, Math.floor(Math.random() * 40))
          : await fetchOpenTriviaQuestions(param as 18 | 19, 10);
      if (qs.length === 0) {
        setAiError(`No questions returned for ${label}.`);
        return;
      }
      const session: CbtSession = {
        testTitle: `${label} (10 Qs)`,
        questions: qs,
        totalMinutes: computeRecommendedMinutes(qs),
      };
      navigate('/cbt/exam', { state: { session } });
    } catch (err: any) {
      setAiError(err?.message || `Failed to load ${label}.`);
    } finally {
      setFreeBankLoading(null);
    }
  };

  const handleGenerateAiMock = async () => {
    setAiError('');
    setAiGenerating(true);
    try {
      const selectedTopic = topics.find((t) => t.id === aiTopicChoice);
      const selectedSubj = subjects.find((s) => s.id === aiTopicChoice);
      const topicLabel =
        selectedTopic?.topic_name ||
        selectedSubj?.name ||
        'GATE CS/DA Mixed (All Subjects)';

      const [books, cloudPyqs] = await Promise.all([
        aiUseNotes ? loadBookLibraryFromIdb() : Promise.resolve([]),
        aiUsePyq ? syncPyqBankFromCloud(user?.id) : Promise.resolve(loadPyqBank()),
      ]);

      const contextParts: string[] = [];
      if (aiUseNotes && books.length > 0) {
        const matchedBooks = books.filter((b) =>
          aiTopicChoice === 'ALL'
            ? true
            : b.title.toLowerCase().includes(topicLabel.toLowerCase()) ||
              b.markdown.toLowerCase().includes(topicLabel.toLowerCase())
        );
        const pool = matchedBooks.length > 0 ? matchedBooks : books;
        contextParts.push(
          pool.slice(0, 3).map((b) => `### Book: ${b.title}\n${b.markdown.slice(0, 1500)}`).join('\n\n')
        );
      }

      if (aiUseNotes) {
        const cachedDocs = getCachedStudyDocuments(user?.id || '');
        const matchingDocs = cachedDocs.filter((d) =>
          aiTopicChoice === 'ALL'
            ? true
            : d.title.toLowerCase().includes(topicLabel.toLowerCase()) ||
              (selectedTopic && d.topic_id === selectedTopic.id) ||
              (selectedSubj && d.subject_id === selectedSubj.id)
        );
        for (const doc of matchingDocs.slice(0, 2)) {
          try {
            const txt = await fetchStudyDocumentText(doc.storage_path, doc.id);
            if (txt) contextParts.push(`### Study Note: ${doc.title}\n${txt.slice(0, 1500)}`);
          } catch {
            // ignore
          }
        }
      }

      if (aiUseDpp) {
        const dppSnippets = [
          ...flashcards.slice(0, 8).map((f) => `Flashcard: ${f.front_prompt} -> ${f.back_answer}`),
          ...mistakes.slice(0, 6).map((m) => `Mistake Trap: ${m.title}${m.fix_note ? ` (Fix: ${m.fix_note})` : ''}`),
        ];
        if (dppSnippets.length > 0) contextParts.push(dppSnippets.join('\n'));
      }

      const pyqPool = aiUsePyq
        ? (cloudPyqs.length > 0 ? cloudPyqs : loadPyqBank()).filter((p) =>
            aiTopicChoice === 'ALL'
              ? true
              : p.topic.toLowerCase().includes(topicLabel.toLowerCase()) ||
                p.subject.toLowerCase().includes(topicLabel.toLowerCase())
          )
        : [];

      const { questions: genQs } = await generateAiGateCbtQuestions({
        topicLabel,
        count: aiCount,
        notesContext: contextParts.join('\n\n') || `Standard GATE CS/DA syllabus topic: ${topicLabel}`,
        pyqItems: pyqPool,
      });

      const cbtQuestions: CbtQuestion[] = genQs.map((q, idx) => ({
        id: `ai-cbt-${Date.now()}-${idx}`,
        number: idx + 1,
        type: q.type,
        marks: q.marks,
        subject: q.subject,
        prompt: q.prompt,
        options: q.options,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
      }));

      if (cbtQuestions.length === 0) {
        setAiError('Could not generate questions yet. Check your Groq/Gemini key in .env / Vercel or upload a PYQ paper / MD note first.');
        return;
      }

      const title = `AI GATE Mock: ${topicLabel} (${cbtQuestions.length} Qs)`;
      const totalMinutes = computeRecommendedMinutes(cbtQuestions);
      saveCbtTest({
        id: `ai-test-${Date.now()}`,
        testTitle: title,
        questions: cbtQuestions,
        totalMinutes,
        attemptCount: 0,
      });
      setSavedTests(getSavedCbtTests());

      const session: CbtSession = {
        testTitle: title,
        questions: cbtQuestions,
        totalMinutes,
      };
      navigate('/cbt/exam', { state: { session } });
    } catch (err: unknown) {
      setAiError((err as Error)?.message || 'Failed to generate AI test.');
    } finally {
      setAiGenerating(false);
    }
  };

  const [testTitle, setTestTitle] = useState('');
  const [totalMinutes, setTotalMinutes] = useState(0);
  const [isManualDuration, setIsManualDuration] = useState(false);
  const [questions, setQuestions] = useState<CbtQuestion[]>([]);
  const [mdText, setMdText] = useState('');
  const [parseError, setParseError] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [showMd, setShowMd] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [savedSuccessMsg, setSavedSuccessMsg] = useState('');

  // Saved tests from persistent storage
  const [savedTests, setSavedTests] = useState<SavedCbtTest[]>([]);
  const [testFilter, setTestFilter] = useState<'all' | 'fresh' | 'attempted'>('all');
  const [syllabusTest, setSyllabusTest] = useState<SavedCbtTest | null>(null);

  useEffect(() => {
    setSavedTests(getSavedCbtTests());
  }, []);

  useEffect(() => {
    if (!isManualDuration) {
      setTotalMinutes(questions.length > 0 ? computeRecommendedMinutes(questions) : 0);
    }
  }, [questions, isManualDuration]);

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
      setIsManualDuration(false);
      setQuestions(parsed);
      setTotalMinutes(computeRecommendedMinutes(parsed));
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
          setIsManualDuration(false);
          setQuestions(parsed);
          setTotalMinutes(computeRecommendedMinutes(parsed));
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
    const updated = [...questions, q];
    setQuestions(updated);
    setTotalMinutes(computeRecommendedMinutes(updated));
    setManualPrompt('');
    setManualCorrect('');
    if (!testTitle.trim()) {
      setTestTitle(manualSubject ? `${manualSubject} Test` : 'Custom Test');
    }
  };

  const removeQuestion = (id: string) => {
    const updated = questions
      .filter((q) => q.id !== id)
      .map((q, i) => ({ ...q, number: i + 1 }));
    setQuestions(updated);
    if (updated.length > 0) {
      setTotalMinutes(computeRecommendedMinutes(updated));
    }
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

      {/* AI Smart Mock Generator (Notes + DPP + PYQ) */}
      <div className="rounded-2xl bg-gradient-to-br from-indigo-600/10 via-purple-600/5 to-emerald-500/10 border border-indigo-500/30 p-4 sm:p-5 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-500" />
              AI Smart GATE Mock Generator (Notes + DPP + PYQ)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Combines your Notes, DPP/Mistakes &amp; uploaded PYQs into a randomized GATE exam (MCQ · MSQ · NAT) with full answers.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            value={aiTopicChoice}
            onChange={(e) => setAiTopicChoice(e.target.value)}
            className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
          >
            <option value="ALL">All Subjects / Random Mixed GATE Exam</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                Subject: {s.name}
              </option>
            ))}
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                Topic: {t.topic_name}
              </option>
            ))}
          </select>

          <select
            value={aiCount}
            onChange={(e) => setAiCount(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
          >
            <option value={5}>5 Questions (~12m)</option>
            <option value={10}>10 Questions (~25m)</option>
            <option value={15}>15 Questions (~38m)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={aiUseNotes} onChange={(e) => setAiUseNotes(e.target.checked)} className="accent-indigo-600" />
              <span>Notes / Books</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={aiUseDpp} onChange={(e) => setAiUseDpp(e.target.checked)} className="accent-indigo-600" />
              <span>DPP &amp; Mistakes</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={aiUsePyq} onChange={(e) => setAiUsePyq(e.target.checked)} className="accent-indigo-600" />
              <span>PYQ Bank</span>
            </label>
          </div>

          <button
            type="button"
            disabled={aiGenerating}
            onClick={handleGenerateAiMock}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm"
          >
            {aiGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlayCircle className="w-3.5 h-3.5" />}
            <span>{aiGenerating ? 'Generating GATE Exam...' : 'Generate & Start AI Test'}</span>
          </button>
        </div>

        {aiError && (
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{aiError}</span>
          </div>
        )}

        {/* Free Keyless Practice Banks: Hugging Face MMLU & Open Trivia DB */}
        <div className="pt-3 border-t border-indigo-500/15 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Free Keyless Practice Banks (Hugging Face MMLU &amp; Open Trivia DB)
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { kind: 'mmlu', param: 'college_computer_science', label: 'MMLU College CS' },
                { kind: 'mmlu', param: 'college_mathematics', label: 'MMLU College Math' },
                { kind: 'mmlu', param: 'machine_learning', label: 'MMLU Machine Learning' },
                { kind: 'opentdb', param: 18, label: 'OpenTrivia CS Drill' },
                { kind: 'opentdb', param: 19, label: 'OpenTrivia Math Drill' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.label}
                type="button"
                disabled={freeBankLoading !== null}
                onClick={() => void handleLaunchFreeBankTest(btn.kind, btn.param, btn.label)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-500/60 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-50"
              >
                {freeBankLoading === btn.label ? (
                  <Loader2 className="w-3 h-3 animate-spin text-indigo-500" />
                ) : (
                  <PlayCircle className="w-3 h-3 text-indigo-500" />
                )}
                <span>{btn.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ─── TEST SERIES LIST (PW-STYLE CARDS WITH START / REATTEMPT / SYLLABUS) ─── */}
      {savedTests.length > 0 && (() => {
        const filteredSaved = savedTests.filter((t) => {
          if (testFilter === 'fresh') return (t.attemptCount || 0) === 0;
          if (testFilter === 'attempted') return (t.attemptCount || 0) > 0;
          return true;
        });

        return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {([
                  { id: 'all', label: `All Tests (${savedTests.length})` },
                  { id: 'fresh', label: 'Not Attempted' },
                  { id: 'attempted', label: 'Attempted' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTestFilter(tab.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      testFilter === tab.id
                        ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredSaved.length === 0 ? (
              <div className="p-6 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-400">
                No tests in this filter.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredSaved.map((t) => {
                  const tMarks = t.questions.reduce((sum, q) => sum + (q.marks || 1), 0);
                  const attempts = t.attemptCount || 0;
                  const isReattempt = attempts > 0;

                  return (
                    <div
                      key={t.id}
                      className="rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 p-4 sm:p-5 shadow-2xs hover:border-indigo-300 dark:hover:border-indigo-700 transition-all flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {t.lastScore !== undefined && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 tabular-nums">
                              <Award className="w-3 h-3" />
                              Last: {t.lastScore.toFixed(1)}/{t.totalMarks ?? tMarks}
                            </span>
                          )}
                          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                            {t.testTitle}
                          </h3>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <FileText className="w-3.5 h-3.5 text-slate-400" />
                            {t.questions.length} Questions
                          </span>
                          <span>|</span>
                          <span>{tMarks} Marks</span>
                          <span>|</span>
                          <span>{t.totalMinutes} Mins</span>
                          <span>|</span>
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            Attempts: {attempts}
                          </span>
                        </div>

                        {t.lastAttemptDate && (
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            <span>
                              Last attempted on{' '}
                              {new Date(t.lastAttemptDate).toLocaleString(undefined, {
                                month: 'short',
                                day: '2-digit',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-3 pt-0.5">
                          <button
                            type="button"
                            onClick={() => setSyllabusTest(t)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>View Syllabus</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => loadSavedTestIntoEditor(t)}
                            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteSaved(t.id)}
                            className="text-[11px] font-semibold text-slate-400 hover:text-rose-500"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      {/* Right Circular Start / Reattempt Button */}
                      <button
                        type="button"
                        onClick={() => launchSavedTest(t)}
                        className="flex flex-col items-center gap-1 shrink-0 group focus:outline-none"
                      >
                        <span
                          className={`w-10 h-10 rounded-full flex items-center justify-center text-white shadow-sm transition-transform group-hover:scale-105 ${
                            isReattempt
                              ? 'bg-amber-500 hover:bg-amber-600'
                              : 'bg-indigo-600 hover:bg-indigo-700'
                          }`}
                        >
                          {isReattempt ? (
                            <RotateCcw className="w-4 h-4" />
                          ) : (
                            <ArrowRight className="w-4 h-4" />
                          )}
                        </span>
                        <span
                          className={`text-[11px] font-bold ${
                            isReattempt
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-indigo-600 dark:text-indigo-400'
                          }`}
                        >
                          {isReattempt ? 'Reattempt' : 'Start'}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* View Syllabus Modal */}
      <Modal
        isOpen={Boolean(syllabusTest)}
        onClose={() => setSyllabusTest(null)}
        title={syllabusTest ? `${syllabusTest.testTitle} — Syllabus` : 'Test Syllabus'}
        subtitle="Topics, subjects, and question pattern included in this test."
      >
        {syllabusTest && (() => {
          const qs = syllabusTest.questions;
          const subjectsList = Array.from(
            new Set(qs.map((q) => q.subject).filter((s): s is string => Boolean(s)))
          );
          const mcq = qs.filter((q) => q.type === 'MCQ').length;
          const msq = qs.filter((q) => q.type === 'MSQ').length;
          const nat = qs.filter((q) => q.type === 'NAT').length;
          const totalM = qs.reduce((sum, q) => sum + (q.marks || 1), 0);

          return (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800">
                  <div className="font-extrabold text-sm text-indigo-700 dark:text-indigo-300 tabular-nums">{mcq}</div>
                  <div className="text-[10px] font-semibold text-slate-500">MCQ</div>
                </div>
                <div className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800">
                  <div className="font-extrabold text-sm text-purple-700 dark:text-purple-300 tabular-nums">{msq}</div>
                  <div className="text-[10px] font-semibold text-slate-500">MSQ</div>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
                  <div className="font-extrabold text-sm text-amber-700 dark:text-amber-300 tabular-nums">{nat}</div>
                  <div className="text-[10px] font-semibold text-slate-500">NAT</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
                <div className="font-bold text-slate-800 dark:text-slate-200">
                  Overview ({qs.length} Questions · {totalM} Marks · {syllabusTest.totalMinutes} Mins)
                </div>
                {syllabusTest.syllabus ? (
                  <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {syllabusTest.syllabus}
                  </p>
                ) : subjectsList.length > 0 ? (
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {subjectsList.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-slate-500 dark:text-slate-400">
                    Covers all questions from <span className="font-semibold">{syllabusTest.testTitle}</span>.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSyllabusTest(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = syllabusTest;
                    setSyllabusTest(null);
                    launchSavedTest(target);
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                >
                  {(syllabusTest.attemptCount || 0) > 0 ? 'Reattempt Test' : 'Start Test'}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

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
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                <Clock className="w-3 h-3 inline mr-1" />
                Duration (minutes)
              </label>
              {isManualDuration && questions.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsManualDuration(false);
                    setTotalMinutes(computeRecommendedMinutes(questions));
                  }}
                  className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Reset to Auto
                </button>
              ) : (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300">
                  Auto
                </span>
              )}
            </div>
            <input
              type="number"
              min={1}
              max={360}
              value={totalMinutes}
              onChange={(e) => {
                setIsManualDuration(true);
                setTotalMinutes(Math.max(1, Math.min(360, Number(e.target.value))));
              }}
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
          {/* Upload MD (Drag & Drop or Click) */}
          <DropZone
            accept=".md,.txt"
            onFiles={(files) => {
              if (files[0]) {
                void handleFileUpload({ target: { files } } as unknown as React.ChangeEvent<HTMLInputElement>);
              }
            }}
            className="rounded-xl"
          >
            <button
              onClick={() => fileRef.current?.click()}
              className="w-full h-full flex flex-col items-center gap-2 p-5 rounded-xl border-2 border-dashed border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors"
              title="Click or drag & drop .md / .txt file here"
            >
              <Upload className="w-6 h-6 text-emerald-500" />
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 text-center">
                Upload or Drop .md / .txt
              </span>
              <span className="text-[10px] text-slate-400 text-center">Auto-parses MCQ, MSQ, NAT</span>
            </button>
          </DropZone>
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
