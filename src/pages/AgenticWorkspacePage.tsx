import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  FileText,
  Image as ImageIcon,
  Upload,
  Trash2,
  ShieldCheck,
  Sparkles,
  Play,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Download,
  BookOpen,
  Loader2,
  Zap,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { DropZone } from '../components/common/DropZone';
import { MarkdownRenderer } from '../components/common/MarkdownRenderer';
import {
  AgentActionItem,
  AgentPlanResult,
  runGeminiMultimodalAgent,
} from '../lib/geminiClient';
import {
  ExecutedActionResult,
  executeAgentAction,
  extractLocalPdfText,
  fileToBase64Part,
} from '../lib/localAgentEngine';

interface LocalPdfItem {
  id: string;
  name: string;
  sizeBytes: number;
  pageCount: number;
  extractedText: string;
}

interface LocalImageItem {
  id: string;
  name: string;
  sizeBytes: number;
  previewUrl: string;
  file: File;
}

const PRESET_GOALS = [
  {
    label: 'Document & Summarize',
    prompt:
      'Read all attached PDFs and screenshots, create clean structured Markdown documentation with key concepts, formulas, and code, and save key flashcards.',
  },
  {
    label: 'Extract Tasks & Schedule',
    prompt:
      'Extract every action item, deadline, and study topic from these files, create timed tasks & timetable blocks, and write a clear summary doc.',
  },
  {
    label: 'Solve Screenshot & Log Mistake',
    prompt:
      'Analyze the attached question/code screenshot, explain the correct solution step-by-step in documentation, and log any mistake/concept gap.',
  },
  {
    label: 'Create Study Flashcards',
    prompt:
      'Turn the important definitions, theorems, and formulas from these files into concise flashcards and structured revision documentation.',
  },
];

export const AgenticWorkspacePage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    subjects,
    addTask,
    addHabit,
    addTimetableBlock,
    addMistake,
    addFlashcard,
  } = useData();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pdfs, setPdfs] = useState<LocalPdfItem[]>([]);
  const [images, setImages] = useState<LocalImageItem[]>([]);

  const [goal, setGoal] = useState(PRESET_GOALS[0].prompt);
  const [autoExecute, setAutoExecute] = useState(true);

  const [running, setRunning] = useState(false);
  const [stageLabel, setStageLabel] = useState('');
  const [planResult, setPlanResult] = useState<AgentPlanResult | null>(null);
  const [actionResults, setActionResults] = useState<Record<string, ExecutedActionResult>>({});
  const [selectedActionIds, setSelectedActionIds] = useState<Record<string, boolean>>({});
  const [copiedDoc, setCopiedDoc] = useState(false);

  // Auto-clear all local PDFs & image ObjectURLs when the app/tab closes or unmounts
  const imagesRef = useRef(images);
  imagesRef.current = images;
  useEffect(() => {
    const clearCacheOnClose = () => {
      for (const img of imagesRef.current) {
        URL.revokeObjectURL(img.previewUrl);
      }
      setPdfs([]);
      setImages([]);
    };
    window.addEventListener('pagehide', clearCacheOnClose);
    window.addEventListener('beforeunload', clearCacheOnClose);
    return () => {
      window.removeEventListener('pagehide', clearCacheOnClose);
      window.removeEventListener('beforeunload', clearCacheOnClose);
      for (const img of imagesRef.current) {
        URL.revokeObjectURL(img.previewUrl);
      }
    };
  }, []);

  const handleFilesAdded = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    for (const file of files) {
      const lower = file.name.toLowerCase();
      if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
        try {
          const { text, pageCount } = await extractLocalPdfText(file);
          const item: LocalPdfItem = {
            id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            sizeBytes: file.size,
            pageCount,
            extractedText: text,
          };
          setPdfs((prev) => [...prev, item]);
        } catch (err: any) {
          showToast({
            type: 'error',
            title: 'PDF Read Failed',
            message: err?.message || `Could not read ${file.name} locally.`,
          });
        }
      } else if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(lower)) {
        const previewUrl = URL.createObjectURL(file);
        const item: LocalImageItem = {
          id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name || `screenshot_${Date.now()}.png`,
          sizeBytes: file.size,
          previewUrl,
          file,
        };
        setImages((prev) => [...prev, item]);
      }
    }
  };

  // Support Ctrl+V pasting screenshots directly on this page
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (const it of Array.from(items)) {
        if (it.type.startsWith('image/')) {
          const f = it.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        void handleFilesAdded(pastedFiles);
        showToast({
          type: 'info',
          title: 'Screenshot Pasted',
          message: `Added ${pastedFiles.length} local screenshot(s) in memory.`,
        });
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const purgePdfNow = (id: string) => {
    setPdfs((prev) => prev.filter((p) => p.id !== id));
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const executeActionsList = async (actions: AgentActionItem[]) => {
    const ctx = {
      subjects,
      addTask,
      addHabit,
      addTimetableBlock,
      addMistake,
      addFlashcard,
    };
    const nextResults: Record<string, ExecutedActionResult> = { ...actionResults };
    let doneCount = 0;
    for (const act of actions) {
      if (nextResults[act.id]?.status === 'done') continue;
      const res = await executeAgentAction(act, ctx);
      nextResults[act.id] = res;
      if (res.status === 'done') doneCount += 1;
    }
    setActionResults(nextResults);
    if (doneCount > 0) {
      showToast({
        type: 'success',
        title: 'Agent Executed Tasks',
        message: `Automated ${doneCount} action${doneCount > 1 ? 's' : ''} cleanly.`,
      });
    }
  };

  const handleRunAgent = async () => {
    if (running) return;
    if (pdfs.length === 0 && images.length === 0 && !goal.trim()) {
      showToast({
        type: 'error',
        title: 'Nothing to Analyze',
        message: 'Upload a PDF, paste a screenshot, or enter a goal first.',
      });
      return;
    }

    setRunning(true);
    setPlanResult(null);
    setActionResults({});
    try {
      setStageLabel('Encoding local screenshots & PDF text in memory...');
      const imageParts = await Promise.all(images.map((im) => fileToBase64Part(im.file)));
      const pdfTexts = pdfs.map((p) => ({ name: p.name, text: p.extractedText }));

      setStageLabel('Running Gemini Multimodal Agent (planning docs & tasks)...');
      const result = await runGeminiMultimodalAgent({
        goal,
        pdfTexts,
        images: imageParts,
        subjectNames: subjects.map((s) => s.name),
      });

      setPlanResult(result);
      const sel: Record<string, boolean> = {};
      for (const a of result.actions) sel[a.id] = true;
      setSelectedActionIds(sel);

      if (autoExecute && result.actions.length > 0) {
        setStageLabel(`Autonomously executing ${result.actions.length} planned action(s)...`);
        await executeActionsList(result.actions);
      }
      setStageLabel('Completed');
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Gemini Agent Error',
        message: err?.message || 'Failed to run Gemini agent.',
      });
      setStageLabel('');
    } finally {
      setRunning(false);
    }
  };

  const handleCopyDoc = async () => {
    if (!planResult?.documentationMarkdown) return;
    await navigator.clipboard.writeText(planResult.documentationMarkdown);
    setCopiedDoc(true);
    setTimeout(() => setCopiedDoc(false), 1500);
  };

  const handleDownloadMd = () => {
    if (!planResult?.documentationMarkdown) return;
    const blob = new Blob([planResult.documentationMarkdown], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agent_documentation_${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Header + Local Privacy Banner */}
      <div className="rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Bot className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Agentic AI Workspace (Gemini Multimodal)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Upload PDFs &amp; screenshots to generate structured documentation and automate tasks, habits, flashcards &amp; mistakes.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
          <ShieldCheck className="w-4 h-4" />
          <span>100% Local Memory · Auto-Cleared on App Close</span>
        </div>
      </div>

      {/* Upload DropZone (Transforms into compact workspace bar after files are dropped) */}
      <div className="rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-sm space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void handleFilesAdded(e.target.files);
            e.target.value = '';
          }}
        />

        {pdfs.length === 0 && images.length === 0 ? (
          <DropZone
            accept=".pdf,image/*"
            multiple
            onFiles={(fl) => void handleFilesAdded(fl)}
            className="rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500/60 p-7 text-center cursor-pointer transition-colors bg-slate-50/60 dark:bg-slate-900/30"
          >
            <div
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center gap-2"
            >
              <div className="w-11 h-11 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Upload className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Drop PDFs or Screenshots here, click to browse, or press <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[11px]">Ctrl+V</kbd>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Files stay strictly in local browser memory (never stored in Supabase/MongoDB) and are deleted when you close the app.
              </div>
            </div>
          </DropZone>
        ) : (
          <DropZone
            accept=".pdf,image/*"
            multiple
            onFiles={(fl) => void handleFilesAdded(fl)}
            className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-3.5 space-y-3 transition-all"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <span>
                  Ready in Local Memory ({pdfs.length} PDF{pdfs.length !== 1 ? 's' : ''}, {images.length} Image{images.length !== 1 ? 's' : ''})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold"
                >
                  <Upload className="w-3 h-3" />
                  Add More / Drop
                </button>
                <button
                  type="button"
                  onClick={() => {
                    for (const im of images) URL.revokeObjectURL(im.previewUrl);
                    setPdfs([]);
                    setImages([]);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-500"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear All
                </button>
              </div>
            </div>

            {pdfs.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {pdfs.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-lightCard dark:bg-darkCard border border-amber-500/30 text-xs shadow-2xs"
                  >
                    <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-slate-100 truncate max-w-[180px]">
                        {p.name}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {p.pageCount} pages · {(p.sizeBytes / 1024).toFixed(0)} KB · Local
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => purgePdfNow(p.id)}
                      title="Remove PDF"
                      className="p-1 rounded-lg hover:bg-rose-500/15 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {images.length > 0 && (
              <div className="flex flex-wrap gap-2.5">
                {images.map((im) => (
                  <div
                    key={im.id}
                    className="relative group rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 w-28 h-20"
                  >
                    <img
                      src={im.previewUrl}
                      alt={im.name}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeImage(im.id)}
                      title="Remove screenshot"
                      className="absolute top-1 right-1 p-1 rounded-md bg-black/70 text-white opacity-80 hover:opacity-100"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                    <div className="absolute bottom-0 inset-x-0 px-1.5 py-0.5 bg-black/60 text-[9px] text-white truncate flex items-center gap-1">
                      <ImageIcon className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{im.name}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </DropZone>
        )}

        {/* Goal Prompt & Agent Controls */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap gap-1.5">
            {PRESET_GOALS.map((g) => (
              <button
                key={g.label}
                type="button"
                onClick={() => setGoal(g.prompt)}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors ${
                  goal === g.prompt
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <textarea
            rows={2}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Tell the Gemini Agent what to document and automate..."
            className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoExecute}
                onChange={(e) => setAutoExecute(e.target.checked)}
                className="accent-indigo-600"
              />
              <Zap className="w-3.5 h-3.5 text-amber-500" />
              <span>Auto-Execute Planned Tasks &amp; Flashcards</span>
            </label>

            <button
              type="button"
              disabled={running}
              onClick={() => void handleRunAgent()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
            >
              {running ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{running ? 'Agent Working...' : 'Run Gemini Agent'}</span>
            </button>
          </div>

          {stageLabel && (
            <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-2">
              {running && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{stageLabel}</span>
            </div>
          )}
        </div>
      </div>

      {/* Agent Plan & Autonomous Actions */}
      {planResult && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Reasoning & Automated Actions */}
          <div className="lg:col-span-5 rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Agent Reasoning &amp; Actions ({planResult.actions.length})
              </h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                {planResult.model}
              </span>
            </div>

            <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              {planResult.agentReasoning.map((step, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="w-4 h-4 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ul>

            {planResult.actions.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Automated Actions
                  </span>
                  {!autoExecute && (
                    <button
                      type="button"
                      onClick={() =>
                        void executeActionsList(
                          planResult.actions.filter((a) => selectedActionIds[a.id])
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                    >
                      <Play className="w-3 h-3" />
                      Execute Selected
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {planResult.actions.map((act) => {
                    const res = actionResults[act.id];
                    return (
                      <div
                        key={act.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs flex items-start justify-between gap-2"
                      >
                        <label className="flex items-start gap-2 min-w-0 cursor-pointer">
                          {!autoExecute && !res && (
                            <input
                              type="checkbox"
                              checked={Boolean(selectedActionIds[act.id])}
                              onChange={(e) =>
                                setSelectedActionIds((prev) => ({
                                  ...prev,
                                  [act.id]: e.target.checked,
                                }))
                              }
                              className="mt-0.5 accent-indigo-600"
                            />
                          )}
                          <div className="min-w-0">
                            <span className="text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400">
                              {act.type.replace('add_', '').replace('_', ' ')}
                            </span>
                            <div className="font-semibold text-slate-800 dark:text-slate-100">
                              {act.label}
                            </div>
                          </div>
                        </label>

                        {res?.status === 'done' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        ) : res?.status === 'failed' ? (
                          <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right: Structured Markdown Documentation */}
          <div className="lg:col-span-7 rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Generated Documentation
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyDoc()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {copiedDoc ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedDoc ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadMd}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  .md
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate('/reader', {
                      state: {
                        title: 'Agentic AI Documentation',
                        subtitle: `Generated by ${planResult.model} (Local)`,
                        markdown: planResult.documentationMarkdown,
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Open in Reader
                </button>
              </div>
            </div>

            <div className="prose prose-sm dark:prose-invert max-w-none">
              <MarkdownRenderer text={planResult.documentationMarkdown} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
