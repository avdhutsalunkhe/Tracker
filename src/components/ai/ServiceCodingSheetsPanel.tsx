import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Circle,
  Code2,
  ExternalLink,
  Search,
  Terminal,
  Briefcase,
  Plus,
  Trash2,
  Database,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { pullCloudState, pushCloudState, subscribeCloudState } from '../../lib/cloudSync';
import {
  SERVICE_CORE_49,
  SERVICE_FULL_133,
  ServiceSheetQuestion,
} from '../../data/serviceBasedSheets';

const SERVICE_SOLVED_KEY = 'avdhut_service_sheet_solved_v1';
const SERVICE_QUESTIONS_KEY = 'avdhut_service_sheet_questions_v1';

const DIFF_BADGE: Record<ServiceSheetQuestion['difficulty'], string> = {
  Basic: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
  Easy: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
  Medium: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
  Hard: 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
};

export const ServiceCodingSheetsPanel: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [activeSheet, setActiveSheet] = useState<'core49' | 'full133'>('core49');
  const [selectedCat, setSelectedCat] = useState<string>('All');
  const [diffFilter, setDiffFilter] = useState<'All' | 'Basic' | 'Easy' | 'Medium' | 'Hard'>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Solved' | 'Unsolved'>('All');
  const [search, setSearch] = useState('');

  // Dynamic questions list stored in Supabase (seeded once if DB is empty)
  const [questions, setQuestions] = useState<ServiceSheetQuestion[]>(() => {
    try {
      const raw = localStorage.getItem(SERVICE_QUESTIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [...SERVICE_CORE_49, ...SERVICE_FULL_133];
  });

  const [solvedMap, setSolvedMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(SERVICE_SOLVED_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Arrays');
  const [newDiff, setNewDiff] = useState<ServiceSheetQuestion['difficulty']>('Easy');
  const [newLink, setNewLink] = useState('');

  // Sync BOTH questions & solved status with Supabase in real time
  useEffect(() => {
    if (!user?.id) return;

    pullCloudState<ServiceSheetQuestion[]>(user.id, 'service_coding_sheets_questions_v1').then(
      (cloudQs) => {
        if (Array.isArray(cloudQs) && cloudQs.length > 0) {
          setQuestions(cloudQs);
          try {
            localStorage.setItem(SERVICE_QUESTIONS_KEY, JSON.stringify(cloudQs));
          } catch {
            // ignore
          }
        } else {
          // Seed initial sheets into Supabase once
          const seed = [...SERVICE_CORE_49, ...SERVICE_FULL_133];
          pushCloudState(user.id, 'service_coding_sheets_questions_v1', seed, 400);
        }
      }
    );

    const unsubQs = subscribeCloudState<ServiceSheetQuestion[]>(
      user.id,
      'service_coding_sheets_questions_v1',
      (cloudQs) => {
        if (Array.isArray(cloudQs) && cloudQs.length > 0) {
          setQuestions(cloudQs);
          try {
            localStorage.setItem(SERVICE_QUESTIONS_KEY, JSON.stringify(cloudQs));
          } catch {
            // ignore
          }
        }
      }
    );

    pullCloudState<Record<string, boolean>>(user.id, 'service_sheet_solved_v1').then((cloud) => {
      if (cloud && typeof cloud === 'object') {
        setSolvedMap((prev) => {
          const merged = { ...prev, ...cloud };
          try {
            localStorage.setItem(SERVICE_SOLVED_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
          return merged;
        });
      }
    });

    const unsubSolved = subscribeCloudState<Record<string, boolean>>(
      user.id,
      'service_sheet_solved_v1',
      (cloud) => {
        if (cloud && typeof cloud === 'object') {
          setSolvedMap(cloud);
          try {
            localStorage.setItem(SERVICE_SOLVED_KEY, JSON.stringify(cloud));
          } catch {
            // ignore
          }
        }
      }
    );

    return () => {
      unsubQs();
      unsubSolved();
    };
  }, [user?.id]);

  const persistQuestions = (next: ServiceSheetQuestion[]) => {
    setQuestions(next);
    try {
      localStorage.setItem(SERVICE_QUESTIONS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (user?.id) {
      pushCloudState(user.id, 'service_coding_sheets_questions_v1', next, 300);
    }
  };

  const handleAddQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const sheetQs = questions.filter((q) => q.sheet === activeSheet);
    const nextQno = sheetQs.reduce((mx, q) => Math.max(mx, q.qno), 0) + 1;
    const item: ServiceSheetQuestion = {
      id: `custom-${Date.now()}`,
      qno: nextQno,
      title: newTitle.trim(),
      category: newCategory.trim() || 'Arrays',
      difficulty: newDiff,
      link:
        newLink.trim() ||
        `https://www.geeksforgeeks.org/?s=${encodeURIComponent(newTitle.trim())}`,
      sheet: activeSheet,
    };
    persistQuestions([...questions, item]);
    setNewTitle('');
    setNewLink('');
    setShowAddForm(false);
    showToast({
      type: 'success',
      title: 'Saved to Supabase',
      message: `Added #${nextQno} ${item.title} to your coding sheet.`,
    });
  };

  const handleDeleteQuestion = (id: string) => {
    persistQuestions(questions.filter((q) => q.id !== id));
  };

  const toggleSolved = (id: string) => {
    setSolvedMap((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(SERVICE_SOLVED_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (user?.id) {
        pushCloudState(user.id, 'service_sheet_solved_v1', next, 300);
      }
      return next;
    });
  };

  const sheetItems = useMemo(
    () => questions.filter((q) => q.sheet === activeSheet),
    [questions, activeSheet]
  );

  const coreCount = useMemo(
    () => questions.filter((q) => q.sheet === 'core49').length,
    [questions]
  );
  const fullCount = useMemo(
    () => questions.filter((q) => q.sheet === 'full133').length,
    [questions]
  );

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of sheetItems) {
      counts.set(q.category, (counts.get(q.category) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [sheetItems]);

  const solvedCount = useMemo(
    () => sheetItems.filter((q) => Boolean(solvedMap[q.id])).length,
    [sheetItems, solvedMap]
  );

  const filteredItems = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    return sheetItems.filter((item) => {
      if (selectedCat !== 'All' && item.category !== selectedCat) return false;
      if (diffFilter !== 'All' && item.difficulty !== diffFilter) return false;
      const isDone = Boolean(solvedMap[item.id]);
      if (statusFilter === 'Solved' && !isDone) return false;
      if (statusFilter === 'Unsolved' && isDone) return false;
      if (
        qLower &&
        !item.title.toLowerCase().includes(qLower) &&
        !item.category.toLowerCase().includes(qLower) &&
        !String(item.qno).includes(qLower)
      ) {
        return false;
      }
      return true;
    });
  }, [sheetItems, selectedCat, diffFilter, statusFilter, search, solvedMap]);

  const pct = sheetItems.length > 0 ? Math.round((solvedCount / sheetItems.length) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Header & Sheet Switcher */}
      <div className="rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              Service-Based Companies Coding Sheets
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Database className="w-3 h-3" />
                Supabase Synced
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Curated for Cognizant, Accenture, Deloitte, IBM, Capgemini, Wipro &amp; TCS NQT · Add/edit questions anytime.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Question
            </button>

            <div className="text-right">
              <div className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                {solvedCount} / {sheetItems.length} Solved ({pct}%)
              </div>
              <div className="w-36 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden mt-1">
                <div
                  className="h-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Add Question Form (Stored in Supabase) */}
        {showAddForm && (
          <form
            onSubmit={handleAddQuestion}
            className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
          >
            <div className="sm:col-span-4">
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Question Title</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Two Sum / Armstrong Number"
                className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Category</label>
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="Arrays"
                className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Difficulty</label>
              <select
                value={newDiff}
                onChange={(e) => setNewDiff(e.target.value as ServiceSheetQuestion['difficulty'])}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="Basic">Basic</option>
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Reference Link</label>
              <input
                type="url"
                value={newLink}
                onChange={(e) => setNewLink(e.target.value)}
                placeholder="https://leetcode.com/..."
                className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="sm:col-span-1">
              <button
                type="submit"
                className="w-full py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                Save
              </button>
            </div>
          </form>
        )}

        {/* Sheet Toggle */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveSheet('core49');
              setSelectedCat('All');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
              activeSheet === 'core49'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            Sheet 1: Core Fundamentals ({coreCount} Qs)
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSheet('full133');
              setSelectedCat('All');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
              activeSheet === 'full133'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            Sheet 2: Complete DSA Interview Sheet ({fullCount} Qs)
          </button>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Q#, title, or topic..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={diffFilter}
            onChange={(e) => setDiffFilter(e.target.value as typeof diffFilter)}
            className="sm:col-span-3 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none"
          >
            <option value="All">All Difficulties</option>
            <option value="Basic">Basic</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="sm:col-span-3 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none"
          >
            <option value="All">All Status</option>
            <option value="Unsolved">Unsolved Only</option>
            <option value="Solved">Solved Only</option>
          </select>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCat('All')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
              selectedCat === 'All'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            All ({sheetItems.length})
          </button>
          {categories.map(([cat, cnt]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCat(cat)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                selectedCat === cat
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {cat} ({cnt})
            </button>
          ))}
        </div>
      </div>

      {/* Questions List */}
      <div className="rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder shadow-sm divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No questions match your current filters.
          </div>
        ) : (
          filteredItems.map((q) => {
            const done = Boolean(solvedMap[q.id]);
            return (
              <div
                key={q.id}
                className={`px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${
                  done ? 'bg-emerald-500/5' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => toggleSolved(q.id)}
                    className="shrink-0 text-slate-400 hover:text-emerald-500 transition-colors"
                    title={done ? 'Mark unsolved' : 'Mark solved'}
                  >
                    {done ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                    ) : (
                      <Circle className="w-5 h-5" />
                    )}
                  </button>

                  <span className="text-xs font-mono font-bold text-slate-400 w-7 shrink-0">
                    #{q.qno}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <a
                        href={q.link}
                        target="_blank"
                        rel="noreferrer"
                        className={`text-xs sm:text-sm font-bold hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors ${
                          done
                            ? 'line-through text-slate-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {q.title}
                      </a>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${DIFF_BADGE[q.difficulty]}`}
                      >
                        {q.difficulty}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {q.category}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      navigate('/compiler', {
                        state: { title: `#${q.qno} ${q.title}` },
                      })
                    }
                    title="Practice in Code Compiler"
                    className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    <Terminal className="w-3 h-3" />
                    Code
                  </button>
                  <a
                    href={q.link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold"
                  >
                    <Code2 className="w-3 h-3" />
                    Solve
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDeleteQuestion(q.id)}
                    title="Remove from sheet"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
