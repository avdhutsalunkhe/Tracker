import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Brain,
  CheckCircle2,
  Columns,
  Download,
  Edit3,
  Flame,
  GripVertical,
  ImagePlus,
  Layers,
  List,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
  Zap,
} from 'lucide-react';
import { GateSubject, GateTopic, MistakeCategory, MistakeLog, QuizQuestion } from './types';
import {
  deleteMistakeRemote,
  EnvStatus,
  extractTrapWithAi,
  fetchFromSupabase,
  generateMistakeQuiz,
  getEnvStatus,
  loadLocalMistakes,
  loadLocalSubjects,
  loadLocalTopics,
  loadUserIdOverride,
  saveLocalMistakes,
  saveUserIdOverride,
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
  const [vaultMode, setVaultMode] = useState<'topics' | 'board' | 'list'>('topics');
  const [envStatus, setEnvStatus] = useState<EnvStatus>({
    hasSupabase: false,
    hasUserId: false,
    hasGemini: false,
  });
  const [userIdOverride, setUserIdOverride] = useState(loadUserIdOverride);
  const [mistakes, setMistakes] = useState<MistakeLog[]>(loadLocalMistakes);
  const [subjects, setSubjects] = useState<GateSubject[]>(loadLocalSubjects);
  const [topics, setTopics] = useState<GateTopic[]>(loadLocalTopics);
  const [syncing, setSyncing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

  // Filters
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'All' | MistakeCategory>('All');
  const [onlyUnresolved, setOnlyUnresolved] = useState(false);

  // Drag & Drop State
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const [fileDropActive, setFileDropActive] = useState(false);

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

  const syncCloud = async (uid = userIdOverride) => {
    setSyncing(true);
    try {
      const data = await fetchFromSupabase(uid);
      setMistakes(data.mistakes);
      setSubjects(data.subjects);
      setTopics(data.topics || []);
      setStatusMsg(`Synced ${data.mistakes.length} mistakes (.env)`);
    } catch (err: any) {
      setStatusMsg(err?.message || 'Offline / .env sync pending');
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    getEnvStatus().then((st) => {
      setEnvStatus(st);
      if (st.hasSupabase && (st.hasUserId || userIdOverride)) {
        syncCloud(userIdOverride);
      }
    });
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

  const openNewModal = (prefill?: Partial<MistakeLog>) => {
    setEditingItem(null);
    setFormTitle(prefill?.title || '');
    setFormCategory(prefill?.category || 'Conceptual Gap');
    setFormSubjectId(prefill?.subject_id || subjects[0]?.id || '');
    setFormFixNote(prefill?.fix_note || '');
    setFormImage(prefill?.image_url || '');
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
      await upsertMistakeRemote(item);
      setStatusMsg('Saved & synced via .env');
    } catch (err: any) {
      setStatusMsg(`Saved locally (${err?.message})`);
    }
  };

  const updateMistakeFields = async (id: string, patch: Partial<MistakeLog>) => {
    let updatedItem: MistakeLog | null = null;
    const next = mistakes.map((x) => {
      if (x.id === id) {
        updatedItem = { ...x, ...patch };
        return updatedItem;
      }
      return x;
    });
    setMistakes(next);
    saveLocalMistakes(next);
    if (updatedItem) {
      try {
        await upsertMistakeRemote(updatedItem);
      } catch (err: any) {
        setStatusMsg(err?.message || 'Cloud sync failed');
      }
    }
  };

  const toggleResolve = (m: MistakeLog) => updateMistakeFields(m.id, { is_resolved: !m.is_resolved });

  const removeMistake = async (id: string) => {
    const next = mistakes.filter((x) => x.id !== id);
    setMistakes(next);
    saveLocalMistakes(next);
    try {
      await deleteMistakeRemote(id);
    } catch (err: any) {
      setStatusMsg(err?.message || 'Delete sync failed');
    }
  };

  // Drag & Drop Card Handlers
  const handleDropOnStatus = (resolved: boolean) => {
    if (!draggingId) return;
    updateMistakeFields(draggingId, { is_resolved: resolved });
    setStatusMsg(resolved ? 'Moved to Mastered ✓' : 'Moved to Unresolved Traps');
    setDraggingId(null);
    setDragOverTarget(null);
  };

  const handleDropOnCategory = (cat: MistakeCategory) => {
    if (!draggingId) return;
    updateMistakeFields(draggingId, { category: cat });
    setStatusMsg(`Moved to ${cat}`);
    setDraggingId(null);
    setDragOverTarget(null);
  };

  const handleDropOnTrash = () => {
    if (!draggingId) return;
    removeMistake(draggingId);
    setStatusMsg('Deleted mistake');
    setDraggingId(null);
    setDragOverTarget(null);
  };

  // Drag & Drop File Handler (Images -> Modal attachment, .md/.txt -> AI Trap Extractor)
  const handleDroppedFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        if (editorOpen) {
          setFormImage(dataUrl);
        } else {
          openNewModal({
            title: file.name.replace(/\.[^.]+$/, ''),
            image_url: dataUrl,
          });
        }
      };
      reader.readAsDataURL(file);
    } else if (file.name.endsWith('.md') || file.name.endsWith('.txt')) {
      const reader = new FileReader();
      reader.onload = () => {
        setRawTrapInput(String(reader.result || '').slice(0, 6000));
        setView('ai');
        setStatusMsg(`Loaded ${file.name} into AI Trap Extractor`);
      };
      reader.readAsText(file);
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

  const resolveTopicLabel = (m: MistakeLog): string => {
    const tagMatch = m.title.match(/^\[([^\]]+)\]/);
    if (tagMatch?.[1]) return tagMatch[1].trim();
    const hay = `${m.title} ${m.fix_note || ''}`.toLowerCase();
    const candidateTopics = m.subject_id ? topics.filter((t) => t.subject_id === m.subject_id) : topics;
    const matched = candidateTopics.find(
      (t) => t.topic_name.length >= 3 && hay.includes(t.topic_name.toLowerCase())
    );
    if (matched) return matched.topic_name;
    if (m.subject_id && subjectMap.has(m.subject_id)) return subjectMap.get(m.subject_id)!.name;
    return 'General / Uncategorized';
  };

  const topicGroups = useMemo(() => {
    const map = new Map<string, MistakeLog[]>();
    for (const m of filtered) {
      const label = resolveTopicLabel(m);
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(m);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [filtered, topics, subjectMap]);

  const currentDrill = unresolvedList[drillIdx % Math.max(1, unresolvedList.length)];

  const renderCard = (m: MistakeLog) => {
    const sub = m.subject_id ? subjectMap.get(m.subject_id) : null;
    const isDragging = draggingId === m.id;
    return (
      <div
        key={m.id}
        draggable
        onDragStart={(e) => {
          setDraggingId(m.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', m.id);
        }}
        onDragEnd={() => {
          setDraggingId(null);
          setDragOverTarget(null);
        }}
        className={`group p-3.5 rounded-2xl border transition-all cursor-grab active:cursor-grabbing ${
          isDragging
            ? 'opacity-40 scale-[0.98] border-indigo-500'
            : m.is_resolved
            ? 'bg-[#0d1322]/70 border-slate-800/70 opacity-85 hover:opacity-100'
            : 'bg-[#111827] border-slate-800 hover:border-indigo-500/50'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2 flex-1 min-w-0">
            <GripVertical className="w-4 h-4 text-slate-600 group-hover:text-indigo-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${CAT_BADGE[m.category]}`}>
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
              <h3 className={`text-xs sm:text-sm font-bold ${m.is_resolved ? 'line-through text-slate-500' : 'text-slate-100'}`}>
                {m.title}
              </h3>
              {m.fix_note && (
                <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-slate-200">
                  <strong className="text-indigo-300 mr-1">Rule:</strong>
                  {m.fix_note}
                </div>
              )}
              {m.image_url && (
                <img
                  src={m.image_url}
                  alt="Mistake reference"
                  className="max-h-40 rounded-xl border border-slate-700"
                />
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => toggleResolve(m)}
              className={`p-1.5 rounded-lg border ${
                m.is_resolved
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'border-slate-700 hover:border-emerald-500 text-slate-400 hover:text-emerald-300'
              }`}
              title={m.is_resolved ? 'Mark Unresolved' : 'Mark Mastered'}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => openEditModal(m)}
              className="p-1.5 rounded-lg border border-slate-800 hover:border-indigo-500 text-slate-400 hover:text-white"
              title="Edit"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => removeMistake(m.id)}
              className="p-1.5 rounded-lg border border-slate-800 hover:border-rose-500 text-slate-400 hover:text-rose-400"
              title="Delete"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="h-screen flex bg-[#090d16] text-slate-100 overflow-hidden relative"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setFileDropActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setFileDropActive(false);
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files?.length) {
          e.preventDefault();
          setFileDropActive(false);
          handleDroppedFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Full-Window File Drop Overlay */}
      {fileDropActive && (
        <div className="fixed inset-0 z-[90] bg-indigo-950/75 backdrop-blur-sm border-4 border-dashed border-indigo-400 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <UploadCloud className="w-14 h-14 text-indigo-300 animate-bounce" />
          <div className="text-lg font-black text-white">Drop Screenshot or .MD/.TXT Notes</div>
          <div className="text-xs text-indigo-200">
            Images attach as a new mistake; Markdown/Text opens in AI Trap Extractor
          </div>
        </div>
      )}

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
                Windows Pro · .env Secure
              </div>
            </div>
          </div>

          <nav className="space-y-1">
            {(
              [
                { id: 'vault', label: 'Drag & Drop Vault', Icon: Layers },
                { id: 'drill', label: 'Flashcard Drill', Icon: Flame },
                { id: 'ai', label: 'AI Coach & Quiz', Icon: Brain },
                { id: 'analytics', label: 'Analytics', Icon: BarChart3 },
                { id: 'settings', label: '.env & Sync Status', Icon: Settings },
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
            onClick={() => openNewModal()}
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
      <main className="flex-1 overflow-y-auto p-6 space-y-5">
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

        {/* Floating Drag-to-Recategorize / Trash Drop Bar (Visible while dragging) */}
        {draggingId && (
          <div className="p-2.5 rounded-2xl bg-[#0d1322] border border-indigo-500/40 flex flex-wrap items-center gap-2 shadow-xl">
            <span className="text-[11px] font-extrabold text-indigo-300 px-2">
              Drop onto Category or Trash:
            </span>
            {CATEGORIES.map((c) => (
              <div
                key={c}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverTarget(`cat-${c}`);
                }}
                onDragLeave={() => setDragOverTarget(null)}
                onDrop={() => handleDropOnCategory(c)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                  dragOverTarget === `cat-${c}`
                    ? 'bg-indigo-600 text-white border-indigo-400 scale-105'
                    : 'bg-[#111827] border-slate-700 text-slate-300'
                }`}
              >
                {c}
              </div>
            ))}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverTarget('trash');
              }}
              onDragLeave={() => setDragOverTarget(null)}
              onDrop={handleDropOnTrash}
              className={`ml-auto px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all ${
                dragOverTarget === 'trash'
                  ? 'bg-rose-600 text-white border-rose-400 scale-105'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Drop to Delete
            </div>
          </div>
        )}

        {/* VIEW 1: DRAG & DROP VAULT */}
        {view === 'vault' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search mistakes, formulas, or drop a screenshot anywhere..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#111827] border border-slate-800 text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="inline-flex rounded-xl border border-slate-800 bg-[#111827] p-0.5">
                <button
                  onClick={() => setVaultMode('topics')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 ${
                    vaultMode === 'topics' ? 'bg-indigo-600 text-white' : 'text-slate-400'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Topic-Wise
                </button>
                <button
                  onClick={() => setVaultMode('board')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 ${
                    vaultMode === 'board' ? 'bg-indigo-600 text-white' : 'text-slate-400'
                  }`}
                >
                  <Columns className="w-3.5 h-3.5" />
                  Board
                </button>
                <button
                  onClick={() => setVaultMode('list')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 ${
                    vaultMode === 'list' ? 'bg-indigo-600 text-white' : 'text-slate-400'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  List
                </button>
              </div>

              <div className="flex items-center gap-1">
                {(['All', ...CATEGORIES] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => setCatFilter(c)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all ${
                      catFilter === c
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>

              <button
                onClick={exportMarkdown}
                className="px-3 py-2 rounded-xl bg-[#111827] border border-slate-700 hover:border-indigo-500 text-xs font-bold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export .MD
              </button>
            </div>

            {vaultMode === 'topics' ? (
              topicGroups.length === 0 ? (
                <div className="p-12 text-center rounded-2xl bg-[#111827] border border-slate-800 text-sm text-slate-400">
                  No mistakes match this filter. Drag &amp; drop a screenshot or click <strong>New Mistake</strong>.
                </div>
              ) : (
                <div className="space-y-4">
                  {topicGroups.map(([topicLabel, items]) => {
                    const unres = items.filter((i) => !i.is_resolved).length;
                    return (
                      <div key={topicLabel} className="rounded-2xl border border-slate-800 bg-[#0d1322]/70 p-4 space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                          <span className="text-xs font-extrabold text-indigo-300 flex items-center gap-2">
                            <BookOpen className="w-4 h-4" />
                            {topicLabel}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {unres > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300">
                                {unres} unresolved
                              </span>
                            )}
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                              {items.length}
                            </span>
                          </div>
                        </div>
                        <div className="space-y-2.5">{items.map(renderCard)}</div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : vaultMode === 'board' ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                {/* Left Drop Column: Unresolved */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverTarget('col-unresolved');
                  }}
                  onDragLeave={() => setDragOverTarget(null)}
                  onDrop={() => handleDropOnStatus(false)}
                  className={`p-4 rounded-2xl border min-h-[380px] space-y-3 transition-all ${
                    dragOverTarget === 'col-unresolved'
                      ? 'bg-rose-500/10 border-rose-400 ring-2 ring-rose-500/30'
                      : 'bg-[#0d1322]/70 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <span className="text-xs font-extrabold text-rose-300 uppercase tracking-wider">
                      Unresolved Traps ({filtered.filter((m) => !m.is_resolved).length})
                    </span>
                    <span className="text-[10px] text-slate-500">Drag cards here</span>
                  </div>
                  <div className="space-y-2.5">
                    {filtered.filter((m) => !m.is_resolved).map(renderCard)}
                  </div>
                </div>

                {/* Right Drop Column: Mastered */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverTarget('col-mastered');
                  }}
                  onDragLeave={() => setDragOverTarget(null)}
                  onDrop={() => handleDropOnStatus(true)}
                  className={`p-4 rounded-2xl border min-h-[380px] space-y-3 transition-all ${
                    dragOverTarget === 'col-mastered'
                      ? 'bg-emerald-500/10 border-emerald-400 ring-2 ring-emerald-500/30'
                      : 'bg-[#0d1322]/70 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <span className="text-xs font-extrabold text-emerald-300 uppercase tracking-wider">
                      Mastered ✓ ({filtered.filter((m) => m.is_resolved).length})
                    </span>
                    <span className="text-[10px] text-slate-500">Drop here to mark Mastered</span>
                  </div>
                  <div className="space-y-2.5">
                    {filtered.filter((m) => m.is_resolved).map(renderCard)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyUnresolved}
                    onChange={(e) => setOnlyUnresolved(e.target.checked)}
                    className="rounded"
                  />
                  Unresolved Only
                </label>
                {filtered.length === 0 ? (
                  <div className="p-12 text-center rounded-2xl bg-[#111827] border border-slate-800 text-sm text-slate-400">
                    No mistakes match this filter. Drag &amp; drop a screenshot or click <strong>New Mistake</strong>.
                  </div>
                ) : (
                  filtered.map(renderCard)
                )}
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
            <div className="p-5 rounded-2xl bg-[#111827] border border-slate-800 space-y-4">
              <div className="flex items-center gap-2 text-sm font-extrabold">
                <Zap className="w-4 h-4 text-amber-400" />
                AI Trap Extractor (Paste or Drop .MD/.TXT)
              </div>
              <textarea
                rows={5}
                value={rawTrapInput}
                onChange={(e) => setRawTrapInput(e.target.value)}
                placeholder="Paste a wrong question or drag & drop a .md/.txt file anywhere..."
                className="w-full p-3 rounded-xl bg-[#090d16] border border-slate-800 text-xs focus:outline-none focus:border-indigo-500"
              />
              <button
                disabled={extracting || !rawTrapInput.trim()}
                onClick={async () => {
                  setExtracting(true);
                  try {
                    const res = await extractTrapWithAi(rawTrapInput);
                    openNewModal({
                      title: res.title,
                      category: res.category,
                      fix_note: res.fix_note,
                    });
                  } catch (err: any) {
                    setStatusMsg(err?.message || 'AI extraction failed');
                  } finally {
                    setExtracting(false);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-extrabold flex items-center justify-center gap-2"
              >
                {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                Extract Trap &amp; Rule with Gemini (.env)
              </button>
            </div>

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
                      const qs = await generateMistakeQuiz(unresolvedList);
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

        {/* VIEW 5: SECURE .ENV STATUS & SYNC */}
        {view === 'settings' && (
          <div className="max-w-xl p-6 rounded-2xl bg-[#111827] border border-slate-800 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              <h2 className="text-base font-extrabold">Secure .env Integration (Zero Exposure)</h2>
            </div>
            <p className="text-xs text-slate-400">
              All API keys (<code className="text-indigo-300">SUPABASE_URL</code>,{' '}
              <code className="text-indigo-300">SUPABASE_ANON_KEY</code>,{' '}
              <code className="text-indigo-300">GEMINI_API_KEY</code>) are read strictly inside the Electron Main Process and never exposed to React.
            </p>

            <div className="grid grid-cols-3 gap-2.5">
              {[
                { label: 'Supabase .env', ok: envStatus.hasSupabase },
                { label: 'Gemini .env', ok: envStatus.hasGemini },
                { label: 'User ID', ok: envStatus.hasUserId || Boolean(userIdOverride) },
              ].map((row) => (
                <div
                  key={row.label}
                  className={`p-3 rounded-xl border text-xs font-bold ${
                    row.ok
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  }`}
                >
                  {row.label}: {row.ok ? 'Connected' : 'Missing'}
                </div>
              ))}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-400">
                Optional User ID (UUID) if not set in .env
              </label>
              <input
                value={userIdOverride}
                onChange={(e) => setUserIdOverride(e.target.value)}
                placeholder="Leave blank if SUPABASE_USER_ID is in .env"
                className="w-full px-3 py-2 rounded-xl bg-[#090d16] border border-slate-800 text-xs font-mono"
              />
            </div>

            <button
              onClick={() => {
                saveUserIdOverride(userIdOverride);
                syncCloud(userIdOverride);
              }}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-extrabold"
            >
              Sync Now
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

            {/* Drag & Drop Image Attachment */}
            <div className="p-3 rounded-xl border border-dashed border-slate-700 bg-[#090d16] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <ImagePlus className="w-4 h-4 text-indigo-400" />
                <span>{formImage ? 'Screenshot attached' : 'Drag & drop screenshot here'}</span>
              </div>
              {formImage && (
                <button
                  type="button"
                  onClick={() => setFormImage('')}
                  className="text-[11px] font-bold text-rose-400 hover:underline"
                >
                  Remove
                </button>
              )}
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
