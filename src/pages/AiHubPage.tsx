import React, { useState, useEffect, useMemo } from 'react';
import {
  Sparkles,
  Cpu,
  Shield,
  Sprout,
  Code2,
  Trophy,
  Search,
  ExternalLink,
  CheckCircle2,
  Circle,
  RefreshCw,
  Loader2,
  Zap,
  Brain,
  Layers,
  HeartPulse,
  Bot,
  Filter,
} from 'lucide-react';
import {
  AI_MODELS,
  AI_CORE_TECH,
  AI_SECTOR_INNOVATIONS,
  DSA_SYLLABUS_TOPICS,
  CODEFORCES_LADDER,
  AiModelEntry,
} from '../data/aiAndDsaData';

import { AiArchitectStudio } from '../components/ai/AiArchitectStudio';
import { AlgoAndTransformerVisualizer } from '../components/ai/AlgoAndTransformerVisualizer';
import { GeminiLiveStudio } from '../components/ai/GeminiLiveStudio';
import { ServiceCodingSheetsPanel } from '../components/ai/ServiceCodingSheetsPanel';
import {
  AiModelComparisonSuite,
  ComparisonSubTab,
} from '../components/ai/AiModelComparisonSuite';
import { useAuth } from '../context/AuthContext';
import { pullCloudState, pushCloudState, subscribeCloudState } from '../lib/cloudSync';
import { Briefcase, GitMerge, Mic } from 'lucide-react';

type AiTab = 'live' | 'models' | 'tech' | 'architect' | 'visualizer' | 'dsa' | 'service_sheet' | 'codeforces' | 'career';
type ModelSort = 'arenaElo' | 'sweBench' | 'gpqaDiamond' | 'aime2025';

interface OpenRouterFreeModel {
  id: string;
  name: string;
  context_length?: number;
}

interface CfUser {
  handle: string;
  rating?: number;
  maxRating?: number;
  rank?: string;
  maxRank?: string;
  titlePhoto?: string;
}

interface CfContest {
  id: number;
  name: string;
  phase: string;
  durationSeconds: number;
  startTimeSeconds?: number;
}

const LC_SOLVED_KEY = 'avdhut_ai_leetcode_solved_v1';
const CF_SOLVED_KEY = 'avdhut_ai_cf_solved_v1';
const CF_HANDLE_KEY = 'avdhut_ai_cf_handle_v1';

export const AiHubPage: React.FC = () => {
  const { user } = useAuth();
  const [compareSubTab, setCompareSubTab] = useState<ComparisonSubTab>('explorer');
  const [activeTab, setActiveTabState] = useState<AiTab>(() => {
    try {
      const saved = sessionStorage.getItem('avdhut_ai_active_tab_v1') as AiTab | null;
      if (
        saved === 'models' ||
        saved === 'tech' ||
        saved === 'architect' ||
        saved === 'visualizer' ||
        saved === 'dsa' ||
        saved === 'service_sheet' ||
        saved === 'codeforces' ||
        saved === 'career'
      ) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'models';
  });
  const setActiveTab = (tab: AiTab) => {
    setActiveTabState(tab);
    try {
      sessionStorage.setItem('avdhut_ai_active_tab_v1', tab);
    } catch {
      // ignore
    }
  };

  // --- Tab 1: AI Models state ---
  const [modelSearch, setModelSearch] = useState('');
  const [accessFilter, setAccessFilter] = useState<'All' | 'Free / Open' | 'Free Tier' | 'Paid'>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<ModelSort>('arenaElo');
  const [liveFreeModels, setLiveFreeModels] = useState<OpenRouterFreeModel[]>([]);
  const [loadingLiveFree, setLoadingLiveFree] = useState(false);
  const [liveFreeError, setLiveFreeError] = useState('');

  // --- Tab 2: Tech & Sectors state ---
  const [sectorFilter, setSectorFilter] = useState<string>('All');

  // --- Tab 3: DSA & LeetCode state ---
  const [solvedLc, setSolvedLc] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(LC_SOLVED_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [dsaSearch, setDsaSearch] = useState('');
  const [dsaDiff, setDsaDiff] = useState<'All' | 'Easy' | 'Medium' | 'Hard'>('All');
  const [dsaStatus, setDsaStatus] = useState<'All' | 'Solved' | 'Unsolved'>('All');
  const [selectedTopicId, setSelectedTopicId] = useState<string>('All');

  // --- Tab 4: Codeforces state ---
  const [cfHandle, setCfHandle] = useState<string>(() => {
    try {
      return localStorage.getItem(CF_HANDLE_KEY) || 'tourist';
    } catch {
      return 'tourist';
    }
  });
  const [cfUser, setCfUser] = useState<CfUser | null>(null);
  const [cfUserLoading, setCfUserLoading] = useState(false);
  const [cfUserError, setCfUserError] = useState('');
  const [cfContests, setCfContests] = useState<CfContest[]>([]);
  const [cfContestsLoading, setCfContestsLoading] = useState(false);
  const [solvedCf, setSolvedCf] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(CF_SOLVED_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [cfRatingFilter, setCfRatingFilter] = useState<'All' | '800-1000' | '1100-1300' | '1400+'>('All');

  useEffect(() => {
    if (!user?.id) return;
    pullCloudState<Record<string, boolean>>(user.id, 'dsa_leetcode_solved').then((remote) => {
      if (remote) {
        setSolvedLc((prev) => ({ ...remote, ...prev }));
      }
    });
    pullCloudState<Record<string, boolean>>(user.id, 'dsa_cf_solved').then((remote) => {
      if (remote) {
        setSolvedCf((prev) => ({ ...remote, ...prev }));
      }
    });
    const unsubLc = subscribeCloudState<Record<string, boolean>>(
      user.id,
      'dsa_leetcode_solved',
      (remote) => {
        if (remote) setSolvedLc((prev) => ({ ...prev, ...remote }));
      }
    );
    const unsubCf = subscribeCloudState<Record<string, boolean>>(
      user.id,
      'dsa_cf_solved',
      (remote) => {
        if (remote) setSolvedCf((prev) => ({ ...prev, ...remote }));
      }
    );
    return () => {
      unsubLc();
      unsubCf();
    };
  }, [user?.id]);

  useEffect(() => {
    try {
      localStorage.setItem(LC_SOLVED_KEY, JSON.stringify(solvedLc));
    } catch {
      // ignore
    }
    pushCloudState(user?.id, 'dsa_leetcode_solved', solvedLc);
  }, [solvedLc, user?.id]);

  useEffect(() => {
    try {
      localStorage.setItem(CF_SOLVED_KEY, JSON.stringify(solvedCf));
    } catch {
      // ignore
    }
    pushCloudState(user?.id, 'dsa_cf_solved', solvedCf);
  }, [solvedCf, user?.id]);

  const fetchLiveFreeModels = async () => {
    setLoadingLiveFree(true);
    setLiveFreeError('');
    try {
      const resp = await fetch('https://openrouter.ai/api/v1/models');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      const freeList: OpenRouterFreeModel[] = (json?.data || [])
        .filter(
          (m: { id?: string; pricing?: { prompt?: string; completion?: string } }) =>
            m?.id?.endsWith(':free') ||
            (m?.pricing?.prompt === '0' && m?.pricing?.completion === '0')
        )
        .slice(0, 18)
        .map((m: { id: string; name?: string; context_length?: number }) => ({
          id: m.id,
          name: m.name || m.id,
          context_length: m.context_length,
        }));
      setLiveFreeModels(freeList);
    } catch (err) {
      setLiveFreeError((err as Error).message || 'Could not fetch live OpenRouter free models.');
    } finally {
      setLoadingLiveFree(false);
    }
  };

  const fetchCfContests = async () => {
    setCfContestsLoading(true);
    try {
      const resp = await fetch('https://codeforces.com/api/contest.list?gym=false');
      const data = await resp.json();
      if (data?.status === 'OK') {
        const upcoming = (data.result as CfContest[])
          .filter((c) => c.phase === 'BEFORE')
          .sort((a, b) => (a.startTimeSeconds || 0) - (b.startTimeSeconds || 0))
          .slice(0, 5);
        const recent = (data.result as CfContest[])
          .filter((c) => c.phase === 'FINISHED')
          .slice(0, 5);
        setCfContests([...upcoming, ...recent]);
      }
    } catch {
      // ignore
    } finally {
      setCfContestsLoading(false);
    }
  };

  const fetchCfUser = async (handleToFetch = cfHandle) => {
    const clean = handleToFetch.trim();
    if (!clean) return;
    setCfUserLoading(true);
    setCfUserError('');
    try {
      localStorage.setItem(CF_HANDLE_KEY, clean);
      const resp = await fetch(
        `https://codeforces.com/api/user.info?handles=${encodeURIComponent(clean)}`
      );
      const data = await resp.json();
      if (data?.status === 'OK' && data.result?.[0]) {
        setCfUser(data.result[0]);
      } else {
        setCfUserError(data?.comment || 'Handle not found');
        setCfUser(null);
      }
    } catch {
      setCfUserError('Could not reach Codeforces API');
    } finally {
      setCfUserLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'codeforces' && cfContests.length === 0) {
      fetchCfContests();
      fetchCfUser(cfHandle);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // --- Filtered & Sorted AI Models ---
  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return [...AI_MODELS]
      .filter((m) => {
        if (accessFilter !== 'All' && m.access !== accessFilter) return false;
        if (categoryFilter !== 'All' && m.category !== categoryFilter) return false;
        if (
          q &&
          !m.name.toLowerCase().includes(q) &&
          !m.provider.toLowerCase().includes(q) &&
          !m.techUsed.toLowerCase().includes(q) &&
          !m.bestFor.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a: AiModelEntry, b: AiModelEntry) => (b[sortBy] ?? -1) - (a[sortBy] ?? -1));
  }, [modelSearch, accessFilter, categoryFilter, sortBy]);

  // --- DSA Stats ---
  const dsaStats = useMemo(() => {
    let total = 0;
    let solved = 0;
    const byDiff = { Easy: 0, Medium: 0, Hard: 0 };
    for (const topic of DSA_SYLLABUS_TOPICS) {
      for (const q of topic.questions) {
        total++;
        if (solvedLc[q.id]) {
          solved++;
          byDiff[q.difficulty]++;
        }
      }
    }
    return { total, solved, pct: total ? Math.round((solved / total) * 100) : 0, byDiff };
  }, [solvedLc]);

  const filteredDsaTopics = useMemo(() => {
    const q = dsaSearch.trim().toLowerCase();
    return DSA_SYLLABUS_TOPICS.filter(
      (t) => selectedTopicId === 'All' || t.id === selectedTopicId
    )
      .map((t) => ({
        ...t,
        questions: t.questions.filter((item) => {
          if (dsaDiff !== 'All' && item.difficulty !== dsaDiff) return false;
          const isDone = Boolean(solvedLc[item.id]);
          if (dsaStatus === 'Solved' && !isDone) return false;
          if (dsaStatus === 'Unsolved' && isDone) return false;
          if (
            q &&
            !item.title.toLowerCase().includes(q) &&
            !item.pattern.toLowerCase().includes(q) &&
            !String(item.number).includes(q)
          ) {
            return false;
          }
          return true;
        }),
      }))
      .filter((t) => t.questions.length > 0);
  }, [selectedTopicId, dsaDiff, dsaStatus, dsaSearch, solvedLc]);

  const filteredCfLadder = useMemo(() => {
    return CODEFORCES_LADDER.filter((p) => {
      if (cfRatingFilter === '800-1000') return p.rating <= 1000;
      if (cfRatingFilter === '1100-1300') return p.rating >= 1100 && p.rating <= 1300;
      if (cfRatingFilter === '1400+') return p.rating >= 1400;
      return true;
    });
  }, [cfRatingFilter]);

  const filteredSectors = useMemo(() => {
    if (sectorFilter === 'All') return AI_SECTOR_INNOVATIONS;
    return AI_SECTOR_INNOVATIONS.filter((s) => s.sector === sectorFilter);
  }, [sectorFilter]);

  const toggleLc = (id: string) =>
    setSolvedLc((prev) => ({ ...prev, [id]: !prev[id] }));

  const toggleCf = (id: string) =>
    setSolvedCf((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="space-y-6 pb-10">
      {/* Page Header */}
      <div className="p-5 rounded-2xl bg-gradient-to-br from-indigo-600/10 via-violet-500/10 to-emerald-500/10 border border-indigo-500/20 dark:border-indigo-500/30">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-600/15 text-indigo-600 dark:text-indigo-300 text-[11px] font-bold mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              AI Intelligence & Coding Hub
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              AI Models, New Tech (Defence & Agri) + DSA / Codeforces
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
              Compare top AI models & free open-weights, explore Defence/Agri AI breakthroughs, and track your DSA LeetCode + Codeforces grind.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="px-3 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 text-center">
              <div className="text-[10px] font-semibold text-slate-500 uppercase">DSA Solved</div>
              <div className="text-base font-extrabold text-indigo-600 dark:text-indigo-400">
                {dsaStats.solved}/{dsaStats.total}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 text-center">
              <div className="text-[10px] font-semibold text-slate-500 uppercase">Top Arena</div>
              <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                1445 Elo
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-slate-200/70 dark:border-slate-800">
          {[
            { id: 'live' as AiTab, label: 'Live Voice & RAG Studio', icon: Mic },
            { id: 'models' as AiTab, label: 'AI Models & Scores', icon: Brain },
            { id: 'tech' as AiTab, label: 'AI Tech, Defence & Agri', icon: Shield },
            { id: 'architect' as AiTab, label: 'AI Architect & System Design', icon: Cpu },
            { id: 'visualizer' as AiTab, label: 'Algo & Transformer Visualizer', icon: GitMerge },
            { id: 'dsa' as AiTab, label: 'DSA Syllabus & LeetCode', icon: Code2 },
            { id: 'service_sheet' as AiTab, label: 'Service-Based Sheets (49 + 133)', icon: Briefcase },
            { id: 'codeforces' as AiTab, label: 'Codeforces & Ladder', icon: Trophy },
            { id: 'career' as AiTab, label: 'SQL, Snippets & Jobs', icon: Briefcase },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white/70 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ================= TAB 0: GEMINI LIVE & HIGH-QUOTA AI STUDIO ========= */}
      {activeTab === 'live' && <GeminiLiveStudio />}

      {/* ================= TAB 1: AI MODELS & COMPARISON SUITE ================= */}
      {activeTab === 'models' && (
        <AiModelComparisonSuite
          activeSubTab={compareSubTab}
          onChangeSubTab={setCompareSubTab}
        />
      )}

      {/* Legacy quick cards kept hidden unless needed — replaced by AiModelComparisonSuite */}
      {false && activeTab === 'models' && (
        <div className="space-y-4">
          {/* Quick Highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 uppercase">
                #1 Overall / Reasoning (Arena)
              </div>
              <div className="text-sm font-extrabold mt-0.5">Gemini 2.5 Pro (1445 Elo)</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                84.0% GPQA Diamond • Free tier in AI Studio
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">
                #1 Coding (SWE-bench)
              </div>
              <div className="text-sm font-extrabold mt-0.5">Claude 3.7 / 4 Sonnet (70.3%)</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                OpenAI o3 close at 69.1% • Best for multi-file coding
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase">
                #1 Completely Free / Open
              </div>
              <div className="text-sm font-extrabold mt-0.5">DeepSeek-R1 & V3 (MIT)</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                79.8% AIME • Free web + local Ollama + OpenRouter :free
              </div>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="Search model, provider, or tech (e.g. MoE, DeepSeek, Coding)..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ModelSort)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
              >
                <option value="arenaElo">Sort: Arena Elo</option>
                <option value="sweBench">Sort: Coding (SWE-bench)</option>
                <option value="gpqaDiamond">Sort: Science (GPQA)</option>
                <option value="aime2025">Sort: Math (AIME)</option>
              </select>

              <button
                type="button"
                onClick={fetchLiveFreeModels}
                disabled={loadingLiveFree}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {loadingLiveFree ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Fetch Live Free Models
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-400 mr-1" />
              {(['All', 'Free / Open', 'Free Tier', 'Paid'] as const).map((acc) => (
                <button
                  key={acc}
                  type="button"
                  onClick={() => setAccessFilter(acc)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    accessFilter === acc
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {acc}
                </button>
              ))}
              <span className="mx-1 text-slate-300 dark:text-slate-700">|</span>
              {['All', 'Reasoning', 'Coding', 'General / Multimodal', 'Fast / Edge'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    categoryFilter === cat
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Live OpenRouter Free Models Drawer */}
          {(liveFreeModels.length > 0 || liveFreeError) && (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  Live Free Models from OpenRouter API ({liveFreeModels.length})
                </span>
              </div>
              {liveFreeError ? (
                <p className="text-xs text-rose-500">{liveFreeError}</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {liveFreeModels.map((m) => (
                    <span
                      key={m.id}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-500/30 text-[11px] font-medium"
                    >
                      {m.name}{' '}
                      {m.context_length ? (
                        <span className="text-slate-400">({Math.round(m.context_length / 1000)}K)</span>
                      ) : null}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Model Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {filteredModels.map((m) => (
              <div
                key={m.id}
                className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {m.name}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          m.access === 'Free / Open'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : m.access === 'Free Tier'
                            ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                        }`}
                      >
                        {m.access}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {m.provider} • {m.category} • Context: {m.contextWindow}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
                      {m.arenaElo} Elo
                    </div>
                    <div className="text-[10px] text-slate-400">Arena Score</div>
                  </div>
                </div>

                {/* Benchmark Scores */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500">SWE-bench (Code)</div>
                    <div className="text-xs font-bold">
                      {m.sweBench !== null ? `${m.sweBench}%` : '—'}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500">GPQA (Science)</div>
                    <div className="text-xs font-bold">
                      {m.gpqaDiamond !== null ? `${m.gpqaDiamond}%` : '—'}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500">AIME (Math)</div>
                    <div className="text-xs font-bold">
                      {m.aime2025 !== null ? `${m.aime2025}%` : '—'}
                    </div>
                  </div>
                </div>

                <div className="space-y-1 text-xs">
                  <div>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Technology:{' '}
                    </span>
                    <span className="text-slate-600 dark:text-slate-400">{m.techUsed}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Free / Access:{' '}
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                      {m.freeAccessNote}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Best For:{' '}
                    </span>
                    <span className="text-slate-600 dark:text-slate-400">{m.bestFor}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================= TAB 2: AI TECH, DEFENCE & AGRI ================= */}
      {activeTab === 'tech' && (
        <div className="space-y-6">
          {/* Core Technologies Used in Modern AI */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-indigo-500" />
              <h2 className="text-base font-extrabold">Core Technologies Powering Modern AI</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {AI_CORE_TECH.map((tech) => (
                <div
                  key={tech.name}
                  className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">{tech.name}</h3>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold">
                      {tech.tag}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {tech.summary}
                  </p>
                  <div className="text-[11px] font-semibold text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
                    Used by: <span className="text-slate-700 dark:text-slate-300">{tech.usedBy}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* New AI Innovations: Defence, Agriculture, Robotics, Healthcare */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-500" />
                <h2 className="text-base font-extrabold">
                  New AI Technologies by Sector (Defence, Agriculture & More)
                </h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['All', 'Defence & Aerospace', 'Agriculture', 'Robotics & Edge', 'Healthcare & Science'].map(
                  (sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setSectorFilter(sec)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                        sectorFilter === sec
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {sec}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredSectors.map((item) => {
                const SectorIcon =
                  item.sector === 'Defence & Aerospace'
                    ? Shield
                    : item.sector === 'Agriculture'
                    ? Sprout
                    : item.sector === 'Robotics & Edge'
                    ? Bot
                    : HeartPulse;
                return (
                  <div
                    key={item.title}
                    className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold">
                        <SectorIcon className="w-3.5 h-3.5 text-indigo-500" />
                        {item.sector}
                      </span>
                    </div>
                    <h3 className="text-sm font-extrabold">{item.title}</h3>
                    <div className="text-[11px] font-mono px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-indigo-600 dark:text-indigo-300">
                      Stack: {item.techStack}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {item.impact}
                    </p>
                    <div className="text-[11px] text-slate-500">
                      <span className="font-semibold">Real Examples:</span> {item.realExamples}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: DSA SYLLABUS & LEETCODE ================= */}
      {activeTab === 'service_sheet' && <ServiceCodingSheetsPanel />}

      {activeTab === 'dsa' && (
        <div className="space-y-4">
          {/* Progress Overview */}
          <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-indigo-500" />
                  Complete DSA Syllabus + Curated LeetCode Sheet
                </h2>
                <p className="text-[11px] text-slate-500">
                  Progress saves automatically on your device.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs font-bold">
                <span className="text-emerald-600 dark:text-emerald-400">
                  Easy: {dsaStats.byDiff.Easy}
                </span>
                <span className="text-amber-600 dark:text-amber-400">
                  Medium: {dsaStats.byDiff.Medium}
                </span>
                <span className="text-rose-600 dark:text-rose-400">
                  Hard: {dsaStats.byDiff.Hard}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white">
                  {dsaStats.solved}/{dsaStats.total} ({dsaStats.pct}%)
                </span>
              </div>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all"
                style={{ width: `${dsaStats.pct}%` }}
              />
            </div>

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={dsaSearch}
                  onChange={(e) => setDsaSearch(e.target.value)}
                  placeholder="Search question, pattern, or #number..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
              </div>
              <select
                value={selectedTopicId}
                onChange={(e) => setSelectedTopicId(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
              >
                <option value="All">All Syllabus Topics</option>
                {DSA_SYLLABUS_TOPICS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
              {(['All', 'Easy', 'Medium', 'Hard'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDsaDiff(d)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold ${
                    dsaDiff === d
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {d}
                </button>
              ))}
              {(['All', 'Unsolved', 'Solved'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setDsaStatus(st)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold ${
                    dsaStatus === st
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Syllabus Topic Cards */}
          <div className="space-y-3">
            {filteredDsaTopics.map((topic) => {
              const topicDone = topic.questions.filter((q) => solvedLc[q.id]).length;
              return (
                <div
                  key={topic.id}
                  className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold">{topic.title}</h3>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {topic.syllabusConcepts.map((c) => (
                          <span
                            key={c}
                            className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300"
                          >
                            {c}
                          </span>
                        ))}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      {topicDone}/{topic.questions.length} Solved
                    </span>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {topic.questions.map((q) => {
                      const done = Boolean(solvedLc[q.id]);
                      return (
                        <div
                          key={q.id}
                          className="py-2 flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => toggleLc(q.id)}
                            className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                          >
                            {done ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            ) : (
                              <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <span
                              className={`text-xs font-semibold truncate ${
                                done ? 'line-through opacity-60' : ''
                              }`}
                            >
                              {q.number}. {q.title}
                            </span>
                          </button>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="hidden sm:inline px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-500">
                              {q.pattern}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                q.difficulty === 'Easy'
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : q.difficulty === 'Medium'
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {q.difficulty}
                            </span>
                            <a
                              href={`https://leetcode.com/problems/${q.slug}/`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Solve on LeetCode"
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-indigo-600 dark:text-indigo-400"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= TAB 4: CODEFORCES LIVE & LADDER ================= */}
      {activeTab === 'codeforces' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Codeforces Handle Lookup */}
            <div className="lg:col-span-5 p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3">
              <h2 className="text-sm font-extrabold">Codeforces Profile Lookup</h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={cfHandle}
                  onChange={(e) => setCfHandle(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && fetchCfUser(cfHandle)}
                  placeholder="Enter CF handle (e.g. tourist)"
                  className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
                <button
                  type="button"
                  onClick={() => fetchCfUser(cfHandle)}
                  disabled={cfUserLoading}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  {cfUserLoading ? 'Loading...' : 'Check'}
                </button>
              </div>
              {cfUserError && <p className="text-xs text-rose-500">{cfUserError}</p>}
              {cfUser && (
                <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                  {cfUser.titlePhoto && (
                    <img
                      src={cfUser.titlePhoto}
                      alt={cfUser.handle}
                      className="w-12 h-12 rounded-xl object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-extrabold truncate">{cfUser.handle}</div>
                    <div className="text-xs text-indigo-600 dark:text-indigo-400 capitalize font-semibold">
                      {cfUser.rank || 'Unrated'} • Rating: {cfUser.rating ?? 'N/A'}
                    </div>
                    <div className="text-[11px] text-slate-500 capitalize">
                      Max: {cfUser.maxRating ?? 'N/A'} ({cfUser.maxRank || '—'})
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Upcoming & Recent Contests */}
            <div className="lg:col-span-7 p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold">Codeforces Contests (Live)</h2>
                <button
                  type="button"
                  onClick={fetchCfContests}
                  disabled={cfContestsLoading}
                  className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold inline-flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${cfContestsLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
              <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
                {cfContests.map((c) => (
                  <a
                    key={c.id}
                    href={`https://codeforces.com/contest/${c.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 hover:border-indigo-400 text-xs"
                  >
                    <span className="font-semibold truncate">{c.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        c.phase === 'BEFORE'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {c.phase === 'BEFORE' ? 'Upcoming' : 'Finished'}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Codeforces Practice Ladder */}
          <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold">Codeforces Rating Ladder (800 – 1700)</h2>
              <div className="flex gap-1.5">
                {(['All', '800-1000', '1100-1300', '1400+'] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setCfRatingFilter(tier)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                      cfRatingFilter === tier
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tier}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredCfLadder.map((p) => {
                const done = Boolean(solvedCf[p.id]);
                return (
                  <div key={p.id} className="py-2 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleCf(p.id)}
                      className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                    >
                      {done ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span className={`text-xs font-semibold truncate ${done ? 'line-through opacity-60' : ''}`}>
                        {p.contestId}{p.index} — {p.name}
                      </span>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="hidden sm:inline text-[10px] text-slate-500">
                        {p.tags.join(', ')}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold">
                        {p.rating}
                      </span>
                      <a
                        href={`https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-indigo-600 dark:text-indigo-400"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {/* ================= TAB 5: AI ARCHITECT & SYSTEM DESIGN ================= */}
      {activeTab === 'architect' && <AiArchitectStudio mode="architect" />}

      {/* ================= TAB 6: INTERACTIVE ALGO & TRANSFORMER VISUALIZER ================= */}
      {activeTab === 'visualizer' && <AlgoAndTransformerVisualizer />}

      {/* ================= TAB 7: SQL, SNIPPETS & JOB KANBAN ================= */}
      {activeTab === 'career' && <AiArchitectStudio mode="career" />}
    </div>
  );
};
