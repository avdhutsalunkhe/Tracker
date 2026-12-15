import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Brain,
  CheckCircle2,
  Download,
  Edit3,
  Flame,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { AppConfig, GateSubject, MistakeCategory, MistakeLog, QuizQuestion } from './types';
import {
  deleteMistakeRemote,
  extractTrapWithAi,
  fetchFromSupabase,
  generateMistakeQuiz,
  loadConfig,
  loadLocalMistakes,
  loadLocalSubjects,
  saveConfig,
  saveLocalMistakes,
  upsertMistakeRemote,
} from './lib/store';

type View = 'vault' | 'drill' | 'ai' | 'analytics' | 'settings';

const CATEGORIES: MistakeCategory[] = [
  'Conceptual Gap',
  'Silly / Calculation',
  'Formula Forgotten',
  'Time Pressure',
];

const CAT_BADGE: Record<MistakeCategory, string> = {
  'Conceptual Gap': 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  'Silly / Calculation': 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  'Formula Forgotten': 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  'Time Pressure': 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
};

export default function App() {
  const [view, setView] = useState<View>('vault');
  const [config, setConfig] = useState<AppConfig>(loadConfig);
  const [mistakes, setMistakes] = useState<MistakeLog[]>(loadLocalMistakes);
  const [subjects, setSubjects] = useState<GateSubject[]>(loadLocalSubjects);
  const [syncing, setSyncing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

  // Filters
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'All' | MistakeCategory>('All');
  const [onlyUnresolved, setOnlyUnresolved] = useState(false);

  // Add/Edit Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MistakeLog | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<MistakeCategory>('Conceptual Gap');
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formFixNote, setFormFixNote] = useState('');
  const [formImage, setFormImage] = useState('');

  // Flashcard Drill
  const [drillIdx, setDrillIdx] = useState(0);
  const [drillRevealed, setDrillRevealed] = useState(false);

  // AI Coach & Quiz
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizQs, setQuizQs] = useState<QuizQuestion[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [rawTrapInput, setRawTrapInput] = useState('');
  const [extracting, setExtracting] = useState(false);

  const syncCloud = async (cfg = config) => {
    if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !cfg.userId) return;
    setSyncing(true);
    try {
      const data = await fetchFromSupabase(cfg);
      setMistakes(data.mistakes);
      setSubjects(data.subjects);
      setStatusMsg(`Synced ${data.mistakes.length} mistakes`);
    } catch (err: any) {
      setStatusMsg(err?.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    syncCloud();
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openNewModal();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const subjectMap = useMemo(() => {
    const m = new Map<string, GateSubject>();
    subjects.forEach((s) => m.set(s.id, s));
    return m;
  }, [subjects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mistakes.filter((m) => {
      if (catFilter !== 'All' && m.category !== catFilter) return false;
      if (onlyUnresolved && m.is_resolved) return false;
      if (q) {
        const hay = `${m.title} ${m.fix_note || ''} ${m.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mistakes, catFilter, onlyUnresolved, search]);

  const unresolvedList = useMemo(() => mistakes.filter((m) => !m.is_resolved), [mistakes]);
  const masteryPct = mistakes.length
    ? Math.round(((mistakes.length - unresolvedList.length) / mistakes.length) * 100)
    : 100;

  const topCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    mistakes.forEach((m) => {
      counts[m.category] = (counts[m.category] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'None';
  }, [mistakes]);

  const openNewModal = () => {
    setEditingItem(null);
    setFormTitle('');
    setFormCategory('Conceptual Gap');
    setFormSubjectId(subjects[0]?.id || '');
    setFormFixNote('');
    setFormImage('');
    setEditorOpen(true);
  };

  const openEditModal = (m: MistakeLog) => {
    setEditingItem(m);
    setFormTitle(m.title);
    setFormCategory(m.category);
    setFormSubjectId(m.subject_id || '');
    setFormFixNote(m.fix_note || '');
    setFormImage(m.image_url || '');
    setEditorOpen(true);
  };

  const handleSaveMistake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    const item: MistakeLog = editingItem
      ? {
          ...editingItem,
          title: formTitle.trim(),
          category: formCategory,
          subject_id: formSubjectId || null,
          fix_note: formFixNote.trim() || null,
          image_url: formImage.trim() || null,
        }
      : {
          id: crypto.randomUUID(),
          title: formTitle.trim(),
          category: formCategory,
          subject_id: formSubjectId || null,
          fix_note: formFixNote.trim() || null,
          image_url: formImage.trim() || null,
          is_resolved: false,
          created_at: new Date().toISOString(),
        };

    const next = editingItem
      ? mistakes.map((x) => (x.id === item.id ? item : x))
      : [item, ...mistakes];
    setMistakes(next);
    saveLocalMistakes(next);
    setEditorOpen(false);
    try {
      await upsertMistakeRemote(config, item);
      setStatusMsg('Saved & synced to Supabase');
    } catch (err: any) {
      setStatusMsg(`Saved locally (${err?.message})`);
    }
  };

  const toggleResolve = async (m: MistakeLog) => {
    const updated = { ...m, is_resolved: !m.is_resolved };
    const next = mistakes.map((x) => (x.id === m.id ? updated : x));
    setMistakes(next);
    saveLocalMistakes(next);
    try {
      await upsertMistakeRemote(config, updated);
    } catch (err: any) {
      setStatusMsg(err?.message || 'Cloud sync failed');
    }
  };

  const removeMistake = async (id: string) => {
    const next = mistakes.filter((x) => x.id !== id);
    setMistakes(next);
    saveLocalMistakes(next);
    try {
      await deleteMistakeRemote(config, id);
    } catch (err: any) {
      setStatusMsg(err?.message || 'Delete sync failed');
    }
  };

  const exportMarkdown = () => {
    const lines = [
      '# GATE Mistake Studio Pro — Rules to Remember\n',
      ...mistakes.map(
        (m, i) =>
          `## ${i + 1}. [${m.is_resolved ? 'MASTERED' : 'UNRESOLVED'}] ${m.title}\n- **Category:** ${m.category}\n- **Rule:** ${m.fix_note || '—'}\n`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mistake-cheatsheet-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const currentDrill = unresolvedList[drillIdx % Math.max(1, unresolvedList.length)];

  return (
    <div className="h-screen flex bg-[#090d16] text-slate-100 overflow-hidden">
      {/* Left Desktop Sidebar */}
      <aside className="w-60 shrink-0 border-r border-slate-800/80 bg-[#0d1322] flex flex-col justify-between p-4">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-1">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 flex items-center justify-center shadow-lg shadow-rose-500/20">
              <AlertTriangle className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-sm font-black tracking-tight">Mistake Studio</div>
              <div className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider">
                Windows Pro Edition
              </div>
            </div>
          </div>

          <nav className="space-y-1">
            {(
              [
                { id: 'vault', label: 'Mistake Vault', Icon: Layers },
                { id: 'drill', label: 'Flashcard Drill', Icon: Flame },
                { id: 'ai', label: 'AI Coach & Quiz', Icon: Brain },
                { id: 'analytics', label: 'Analytics', Icon: BarChart3 },
                { id: 'settings', label: 'Sync & Settings', Icon: Settings },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setView(id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                  view === id
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="space-y-2.5 pt-4 border-t border-slate-800/80">
          <button
            onClick={openNewModal}
            className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-600/20"
          >
            <Plus className="w-4 h-4" />
            New Mistake (Ctrl+N)
          </button>
          <button
            onClick={() => syncCloud()}
            disabled={syncing}
            className="w-full py-2 px-3 rounded-xl border border-slate-700/80 hover:border-indigo-500/50 text-xs font-semibold text-slate-300 flex items-center justify-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Supabase'}
          </button>
          {statusMsg && (
            <div className="text-[10px] text-center text-slate-400 truncate">{statusMsg}</div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Top KPI Strip */}
        <div className="grid grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-[#111827] border border-slate-800">
            <div className="text-[11px] font-bold text-slate-400">Total Logged</div>
            <div className="text-2xl font-black mt-1 tabular-nums">{mistakes.length}</div>
          </div>
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25">
            <div className="text-[11px] font-bold text-rose-300">Unresolved Traps</div>
            <div className="text-2xl font-black text-rose-300 mt-1 tabular-nums">
              {unresolvedList.length}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25">
            <div className="text-[11px] font-bold text-emerald-300">Mastery Rate</div>
            <div className="text-2xl font-black text-emerald-300 mt-1 tabular-nums">
              {masteryPct}%
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25">
            <div className="text-[11px] font-bold text-amber-300">Top Weakness</div>
            <div className="text-sm font-black text-amber-200 mt-2 truncate">{topCategory}</div>
          </div>
        </div>

        {/* VIEW 1: VAULT */}
        {view === 'vault' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search mistakes, formulas, or rules..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#111827] border border-slate-800 text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center gap-1.5">
                {(['All', ...CATEGORIES] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => setCatFilter(c)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                      catFilter === c
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyUnresolved}
                  onChange={(e) => setOnlyUnresolved(e.target.checked)}
                  className="rounded"
                />
                Unresolved Only
              </label>

              <button
                onClick={exportMarkdown}
                className="px-3 py-2 rounded-xl bg-[#111827] border border-slate-700 hover:border-indigo-500 text-xs font-bold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export .MD
              </button>
            </div>

            {filtered.length === 0 ? (
              <div className="p-12 text-center rounded-2xl bg-[#111827] border border-slate-800 text-sm text-slate-400">
                No mistakes match this filter. Click <strong>New Mistake</strong> or sync Supabase in Settings.
              </div>
            ) : (
              <div className="space-y-3">
                {filtered.map((m) => {
                  const sub = m.subject_id ? subjectMap.get(m.subject_id) : null;
                  return (
                    <div
                      key={m.id}
                      className={`p-4 rounded-2xl border transition-all ${
                        m.is_resolved
                          ? 'bg-[#0d1322]/60 border-slate-800/60 opacity-75'
                          : 'bg-[#111827] border-slate-800 hover:border-indigo-500/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-2 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                                CAT_BADGE[m.category]
                              }`}
                            >
                              {m.category}
                            </span>
                            {sub && (
                              <span
                                className="text-[10px] font-bold px-2 py-0.5 rounded"
                                style={{ backgroundColor: `${sub.color}22`, color: sub.color }}
                              >
                                {sub.name}
                              </span>
                            )}
                          </div>
                          <h3
                            className={`text-sm font-bold ${
                              m.is_resolved ? 'line-through text-slate-500' : 'text-slate-100'
                            }`}
                          >
                            {m.title}
                          </h3>
                          {m.fix_note && (
                            <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-slate-200">
                              <strong className="text-indigo-300 mr-1.5">Rule to Remember:</strong>
                              {m.fix_note}
                            </div>
                          )}
                          {m.image_url && (
                            <img
                              src={m.image_url}
                              alt="Mistake reference"
                              className="max-h-56 rounded-xl border border-slate-700"
                            />
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => toggleResolve(m)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 ${
                              m.is_resolved
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'border-slate-700 hover:border-emerald-500 text-slate-300'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {m.is_resolved ? 'Mastered' : 'Resolve'}
                          </button>
                          <button
                            onClick={() => openEditModal(m)}
                            className="p-2 rounded-xl border border-slate-800 hover:border-indigo-500 text-slate-400 hover:text-white"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => removeMistake(m.id)}
                            className="p-2 rounded-xl border border-slate-800 hover:border-rose-500 text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* VIEW 2: FLASHCARD DRILL */}
        {view === 'drill' && (
          <div className="max-w-2xl mx-auto py-6 space-y-5">
            {unresolvedList.length === 0 ? (
              <div className="p-12 rounded-2xl bg-[#111827] border border-slate-800 text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                <div className="text-lg font-extrabold">Zero Unresolved Traps!</div>
                <p className="text-xs text-slate-400">You have mastered every logged mistake.</p>
              </div>
            ) : (
              <div className="p-7 rounded-3xl bg-[#111827] border border-slate-800 shadow-2xl space-y-6">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className={`px-2.5 py-0.5 rounded-full border font-bold ${CAT_BADGE[currentDrill.category]}`}>
                    {currentDrill.category}
                  </span>
                  <span className="font-bold">
                    Card {(drillIdx % unresolvedList.length) + 1} / {unresolvedList.length}
                  </span>
                </div>

                <div className="text-xl font-extrabold leading-snug">{currentDrill.title}</div>

                {drillRevealed ? (
                  <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 space-y-2">
                    <div className="text-xs font-extrabold text-indigo-300 uppercase">Rule to Remember</div>
                    <div className="text-sm text-slate-100">
                      {currentDrill.fix_note || 'No fix note logged yet. Click Edit in Vault to add one.'}
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setDrillRevealed(true)}
                    className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 font-extrabold text-sm"
                  >
                    Reveal Trap &amp; Rule
                  </button>
                )}

                <div className="flex items-center justify-between gap-3 pt-2">
                  <button
                    onClick={() => {
                      setDrillRevealed(false);
                      setDrillIdx((i) => i + 1);
                    }}
                    className="flex-1 py-2.5 rounded-xl border border-slate-700 hover:border-amber-500 text-xs font-bold"
                  >
                    Needs More Review →
                  </button>
                  <button
                    onClick={async () => {
                      await toggleResolve(currentDrill);
                      setDrillRevealed(false);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold"
                  >
                    Mark Mastered ✓
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* VIEW 3: AI COACH & TARGETED QUIZ */}
        {view === 'ai' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left: AI Trap Extractor */}
            <div className="p-5 rounded-2xl bg-[#111827] border border-slate-800 space-y-4">
              <div className="flex items-center gap-2 text-sm font-extrabold">
                <Zap className="w-4 h-4 text-amber-400" />
                AI Trap Extractor (Paste Wrong Question)
              </div>
              <textarea
                rows={5}
                value={rawTrapInput}
                onChange={(e) => setRawTrapInput(e.target.value)}
                placeholder="Paste a question you got wrong or rough notes..."
                className="w-full p-3 rounded-xl bg-[#090d16] border border-slate-800 text-xs focus:outline-none focus:border-indigo-500"
              />
              <button
                disabled={extracting || !rawTrapInput.trim()}
                onClick={async () => {
                  setExtracting(true);
                  try {
                    const res = await extractTrapWithAi(config.geminiApiKey, rawTrapInput);
                    setFormTitle(res.title);
                    setFormCategory(res.category);
                    setFormFixNote(res.fix_note);
                    setEditingItem(null);
                    setEditorOpen(true);
                  } catch (err: any) {
                    setStatusMsg(err?.message || 'AI extraction failed');
                  } finally {
                    setExtracting(false);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-extrabold flex items-center justify-center gap-2"
              >
                {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                Extract Trap &amp; Rule with Gemini
              </button>
            </div>

            {/* Right: AI Mistake Quiz */}
            <div className="p-5 rounded-2xl bg-[#111827] border border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-extrabold">
                  <Brain className="w-4 h-4 text-indigo-400" />
                  Targeted Mistake Quiz (5 Qs)
                </div>
                <button
                  disabled={quizLoading || unresolvedList.length === 0}
                  onClick={async () => {
                    setQuizLoading(true);
                    setQuizAnswers({});
                    try {
                      const qs = await generateMistakeQuiz(config.geminiApiKey, unresolvedList);
                      setQuizQs(qs);
                    } catch (err: any) {
                      setStatusMsg(err?.message || 'Quiz generation failed');
                    } finally {
                      setQuizLoading(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-extrabold flex items-center gap-1.5"
                >
                  {quizLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  Generate Quiz
                </button>
              </div>

              {quizQs.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  Click Generate Quiz to test yourself on your own unresolved mistakes.
                </p>
              ) : (
                <div className="space-y-4 max-h-[460px] overflow-y-auto pr-1">
                  {quizQs.map((q, qi) => {
                    const picked = quizAnswers[qi];
                    return (
                      <div key={qi} className="p-3.5 rounded-xl bg-[#090d16] border border-slate-800 space-y-2.5">
                        <div className="text-xs font-bold">
                          Q{qi + 1}. {q.question}
                        </div>
                        <div className="space-y-1.5">
                          {q.options.map((opt, oi) => {
                            const isPicked = picked === oi;
                            const isCorrect = q.correctIndex === oi;
                            let cls = 'border-slate-800 bg-[#111827] hover:border-indigo-500';
                            if (picked !== undefined) {
                              if (isCorrect) cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-200';
                              else if (isPicked) cls = 'border-rose-500 bg-rose-500/15 text-rose-200';
                            }
                            return (
                              <button
                                key={oi}
                                onClick={() => setQuizAnswers((prev) => ({ ...prev, [qi]: oi }))}
                                className={`w-full text-left px-3 py-2 rounded-lg border text-xs ${cls}`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                        {picked !== undefined && (
                          <div className="text-[11px] text-indigo-300 bg-indigo-500/10 p-2 rounded-lg">
                            {q.explanation}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 4: ANALYTICS */}
        {view === 'analytics' && (
          <div className="p-5 rounded-2xl bg-[#111827] border border-slate-800 space-y-4">
            <h2 className="text-sm font-extrabold">Category Breakdown</h2>
            <div className="space-y-3">
              {CATEGORIES.map((cat) => {
                const count = mistakes.filter((m) => m.category === cat).length;
                const pct = mistakes.length ? Math.round((count / mistakes.length) * 100) : 0;
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex justify-between text-xs font-bold">
                      <span>{cat}</span>
                      <span>
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* VIEW 5: SETTINGS */}
        {view === 'settings' && (
          <div className="max-w-xl p-6 rounded-2xl bg-[#111827] border border-slate-800 space-y-4">
            <h2 className="text-base font-extrabold">Supabase &amp; Gemini Configuration</h2>
            {(
              [
                { key: 'supabaseUrl', label: 'Supabase URL' },
                { key: 'supabaseAnonKey', label: 'Supabase Anon Key' },
                { key: 'userId', label: 'Supabase User ID (UUID)' },
                { key: 'geminiApiKey', label: 'Gemini API Key' },
              ] as const
            ).map(({ key, label }) => (
              <div key={key} className="space-y-1">
                <label className="text-xs font-bold text-slate-400">{label}</label>
                <input
                  value={config[key]}
                  onChange={(e) => setConfig({ ...config, [key]: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#090d16] border border-slate-800 text-xs font-mono"
                />
              </div>
            ))}
            <button
              onClick={() => {
                saveConfig(config);
                syncCloud(config);
              }}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-extrabold"
            >
              Save &amp; Sync Now
            </button>
          </div>
        )}
      </main>

      {/* Add / Edit Mistake Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditorOpen(false)}
        >
          <form
            onSubmit={handleSaveMistake}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[#111827] border border-slate-700 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">
                {editingItem ? 'Edit Mistake' : 'Log New Mistake'}
              </h3>
              <button type="button" onClick={() => setEditorOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-400">Mistake / Trap Title *</label>
              <input
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g., Forgot boundary check when array size = 0"
                className="w-full px-3 py-2 rounded-xl bg-[#090d16] border border-slate-800 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-400">Category</label>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value as MistakeCategory)}
                  className="w-full px-3 py-2 rounded-xl bg-[#090d16] border border-slate-800 text-xs"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-400">Subject</label>
                <select
                  value={formSubjectId}
                  onChange={(e) => setFormSubjectId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#090d16] border border-slate-800 text-xs"
                >
                  <option value="">General</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-400">Rule to Remember</label>
              <textarea
                rows={3}
                value={formFixNote}
                onChange={(e) => setFormFixNote(e.target.value)}
                placeholder="Exact rule or formula so this mistake never repeats..."
                className="w-full px-3 py-2 rounded-xl bg-[#090d16] border border-slate-800 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-extrabold"
              >
                Save Mistake
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
