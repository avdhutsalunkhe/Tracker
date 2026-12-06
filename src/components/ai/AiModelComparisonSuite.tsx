import React, { useState, useMemo } from 'react';
import {
  Search,
  RefreshCw,
  Loader2,
  Sliders,
  BarChart2,
  GitCompare,
  Play,
  Calculator,
  CheckSquare,
  Square,
  Zap,
  Key,
} from 'lucide-react';
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
  Legend,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { AI_MODEL_CATALOG, AiModelRecord } from '../../data/aiModelCatalog';

export type ComparisonSubTab = 'explorer' | 'compare' | 'playground' | 'calculator';

type SortField =
  | 'intelligence_index'
  | 'lmarena_elo'
  | 'coding_score'
  | 'reasoning_score'
  | 'tokens_per_second'
  | 'input_price';

const COMPARE_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899'];

export const AiModelComparisonSuite: React.FC<{
  activeSubTab: ComparisonSubTab;
  onChangeSubTab: (t: ComparisonSubTab) => void;
}> = ({ activeSubTab, onChangeSubTab }) => {
  const [models, setModels] = useState<AiModelRecord[]>(AI_MODEL_CATALOG);
  const [syncingLive, setSyncingLive] = useState(false);
  const [syncNote, setSyncNote] = useState('');

  // Explorer Filters
  const [search, setSearch] = useState('');
  const [weightsFilter, setWeightsFilter] = useState<'All' | 'Open' | 'Proprietary'>('All');
  const [reasoningFilter, setReasoningFilter] = useState<'All' | 'Reasoning' | 'Non-Reasoning'>('All');
  const [modalityFilter, setModalityFilter] = useState<'All' | 'Text' | 'Vision' | 'Audio'>('All');
  const [licenseFilter, setLicenseFilter] = useState<string>('All');
  const [minContextK, setMinContextK] = useState<number>(0);
  const [sortField, setSortField] = useState<SortField>('intelligence_index');
  const [sortAsc, setSortAsc] = useState(false);

  // Side-by-Side Comparator (2-4 models)
  const [compareIds, setCompareIds] = useState<string[]>([
    'gemini-2.5-pro',
    'claude-3.7-sonnet',
    'deepseek-r1',
  ]);

  // Live A/B Playground state
  const [openRouterKey, setOpenRouterKey] = useState<string>(() => {
    try {
      return localStorage.getItem('avdhut_openrouter_key_v1') || '';
    } catch {
      return '';
    }
  });
  const [modelAId, setModelAId] = useState<string>('gemini-2.5-pro');
  const [modelBId, setModelBId] = useState<string>('deepseek-r1');
  const [systemPrompt, setSystemPrompt] = useState('You are a concise Principal AI Architect.');
  const [userPrompt, setUserPrompt] = useState(
    'Compare vLLM PagedAttention vs naive contiguous KV-cache in 4 crisp bullet points.'
  );
  const [temperature, setTemperature] = useState(0.4);
  const [topP, setTopP] = useState(0.95);
  const [maxTokens, setMaxTokens] = useState(512);
  const [runningAb, setRunningAb] = useState(false);
  const [resultA, setResultA] = useState<{
    text: string;
    ttft: number;
    tps: number;
    cost: number;
    error?: string;
  }>({ text: '', ttft: 0, tps: 0, cost: 0 });
  const [resultB, setResultB] = useState<{
    text: string;
    ttft: number;
    tps: number;
    cost: number;
    error?: string;
  }>({ text: '', ttft: 0, tps: 0, cost: 0 });

  // Cost & VRAM Calculator state
  const [calcMode, setCalcMode] = useState<'api' | 'local'>('api');
  const [monthlyInM, setMonthlyInM] = useState(15);
  const [monthlyOutM, setMonthlyOutM] = useState(5);
  const [cacheHitPct, setCacheHitPct] = useState(30);
  const [avgCtxK, setAvgCtxK] = useState(64);
  const [localParamsB, setLocalParamsB] = useState(32);
  const [localQuant, setLocalQuant] = useState<16 | 8 | 4>(4);
  const [localCtxK, setLocalCtxK] = useState(32);

  // Sync live pricing & context windows from OpenRouter API
  const handleSyncOpenRouter = async () => {
    setSyncingLive(true);
    setSyncNote('');
    try {
      const resp = await fetch('https://openrouter.ai/api/v1/models');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      const apiModels = (json?.data || []) as Array<{
        id: string;
        name: string;
        context_length?: number;
        pricing?: { prompt?: string; completion?: string };
      }>;
      const byId = new Map(apiModels.map((m) => [m.id, m]));
      let updatedCount = 0;

      setModels((prev) =>
        prev.map((m) => {
          const match = m.openrouter_id ? byId.get(m.openrouter_id) : undefined;
          if (!match) return m;
          updatedCount++;
          const inPerM = match.pricing?.prompt ? Number(match.pricing.prompt) * 1_000_000 : m.input_price;
          const outPerM = match.pricing?.completion
            ? Number(match.pricing.completion) * 1_000_000
            : m.output_price;
          return {
            ...m,
            context_window: match.context_length || m.context_window,
            input_price: Number.isFinite(inPerM) ? Number(inPerM.toFixed(3)) : m.input_price,
            output_price: Number.isFinite(outPerM) ? Number(outPerM.toFixed(3)) : m.output_price,
          };
        })
      );
      setSyncNote(`Synced live OpenRouter pricing & context for ${updatedCount} catalog models (${apiModels.length} total on OpenRouter).`);
    } catch (err) {
      setSyncNote(`Sync failed: ${(err as Error).message}`);
    } finally {
      setSyncingLive(false);
    }
  };

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...models]
      .filter((m) => {
        if (weightsFilter === 'Open' && !m.open_weights) return false;
        if (weightsFilter === 'Proprietary' && m.open_weights) return false;
        if (reasoningFilter === 'Reasoning' && !m.is_reasoning) return false;
        if (reasoningFilter === 'Non-Reasoning' && m.is_reasoning) return false;
        if (modalityFilter !== 'All' && !m.modalities.includes(modalityFilter)) return false;
        if (licenseFilter !== 'All' && m.license_type !== licenseFilter) return false;
        if (m.context_window < minContextK * 1000) return false;
        if (
          q &&
          !m.name.toLowerCase().includes(q) &&
          !m.provider.toLowerCase().includes(q) &&
          !m.architecture.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const diff = (a[sortField] as number) - (b[sortField] as number);
        return sortAsc ? diff : -diff;
      });
  }, [
    models,
    search,
    weightsFilter,
    reasoningFilter,
    modalityFilter,
    licenseFilter,
    minContextK,
    sortField,
    sortAsc,
  ]);

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 2 ? prev.filter((x) => x !== id) : prev;
      }
      if (prev.length >= 4) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const comparedModels = useMemo(
    () => compareIds.map((id) => models.find((m) => m.model_id === id)).filter(Boolean) as AiModelRecord[],
    [compareIds, models]
  );

  // Radar Chart Data
  const radarData = useMemo(() => {
    const metrics = [
      { key: 'Intelligence', fn: (m: AiModelRecord) => m.intelligence_index },
      { key: 'Coding (SWE)', fn: (m: AiModelRecord) => m.coding_score },
      { key: 'Reasoning', fn: (m: AiModelRecord) => m.reasoning_score },
      { key: 'Speed', fn: (m: AiModelRecord) => Math.min(100, Math.round((m.tokens_per_second / 250) * 100)) },
      {
        key: 'Cost Efficiency',
        fn: (m: AiModelRecord) => Math.max(10, Math.round(100 - Math.min(90, m.output_price * 2.2))),
      },
    ];
    return metrics.map((metric) => {
      const row: Record<string, string | number> = { metric: metric.key };
      comparedModels.forEach((m) => {
        row[m.name] = metric.fn(m);
      });
      return row;
    });
  }, [comparedModels]);

  // Scatter Data (Intelligence vs Cost & Speed)
  const scatterData = useMemo(
    () =>
      models.map((m) => ({
        name: m.name,
        cost: Number((m.input_price * 0.3 + m.output_price * 0.7).toFixed(2)),
        speed: m.tokens_per_second,
        intelligence: m.intelligence_index,
      })),
    [models]
  );

  // Run SSE streaming call via OpenRouter (or realistic local demo if no key)
  const streamModel = async (
    model: AiModelRecord,
    setResult: React.Dispatch<
      React.SetStateAction<{ text: string; ttft: number; tps: number; cost: number; error?: string }>
    >
  ) => {
    const start = performance.now();
    setResult({ text: '', ttft: 0, tps: 0, cost: 0 });

    if (!openRouterKey.trim() || !model.openrouter_id) {
      // Simulated benchmark preview mode (when user hasn't entered an OpenRouter key yet)
      const demo = `[Simulated Benchmark Preview — Enter an OpenRouter API key above for live SSE]\n\n• **${model.name}** (${model.architecture}, ${model.total_params_b}B total / ${model.active_params_b}B active)\n• **PagedAttention** splits KV-cache into fixed non-contiguous blocks, cutting fragmentation waste from ~40% down to <4%.\n• **Contiguous KV-Cache** pre-allocates max context per request, limiting batch size under heavy load.\n• **Takeaway**: vLLM boosts serving throughput 2–4x on the same GPU VRAM.`;
      const words = demo.split(' ');
      let built = '';
      const ttft = model.ttft_seconds;
      await new Promise((r) => setTimeout(r, Math.min(900, ttft * 350)));
      for (let i = 0; i < words.length; i++) {
        built += (i === 0 ? '' : ' ') + words[i];
        setResult({
          text: built,
          ttft: Number(ttft.toFixed(2)),
          tps: model.tokens_per_second,
          cost: Number((((120 / 1_000_000) * model.input_price) + ((90 / 1_000_000) * model.output_price)).toFixed(6)),
        });
        await new Promise((r) => setTimeout(r, 18));
      }
      return;
    }

    try {
      const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openRouterKey.trim()}`,
          'HTTP-Referer': window.location.origin,
          'X-Title': 'Tracker AI Playground',
        },
        body: JSON.stringify({
          model: model.openrouter_id,
          stream: true,
          temperature,
          top_p: topP,
          max_tokens: maxTokens,
          messages: [
            ...(systemPrompt.trim() ? [{ role: 'system', content: systemPrompt.trim() }] : []),
            { role: 'user', content: userPrompt.trim() },
          ],
        }),
      });
      if (!resp.ok || !resp.body) {
        const errTxt = await resp.text();
        throw new Error(errTxt || `HTTP ${resp.status}`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let fullText = '';
      let firstTokenAt: number | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        for (const line of chunk.split('\n')) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload);
            const delta = parsed?.choices?.[0]?.delta?.content;
            if (delta) {
              if (firstTokenAt === null) firstTokenAt = performance.now();
              fullText += delta;
              const elapsedSec = Math.max(0.05, (performance.now() - firstTokenAt) / 1000);
              const estOutTokens = Math.max(1, Math.round(fullText.length / 4));
              const estInTokens = Math.max(1, Math.round((systemPrompt.length + userPrompt.length) / 4));
              setResult({
                text: fullText,
                ttft: Number(((firstTokenAt - start) / 1000).toFixed(2)),
                tps: Number((estOutTokens / elapsedSec).toFixed(1)),
                cost: Number(
                  (
                    (estInTokens / 1_000_000) * model.input_price +
                    (estOutTokens / 1_000_000) * model.output_price
                  ).toFixed(6)
                ),
              });
            }
          } catch {
            // ignore partial SSE JSON
          }
        }
      }
    } catch (err) {
      setResult({
        text: '',
        ttft: 0,
        tps: 0,
        cost: 0,
        error: (err as Error).message || 'Request failed',
      });
    }
  };

  const handleRunAb = async () => {
    const mA = models.find((m) => m.model_id === modelAId);
    const mB = models.find((m) => m.model_id === modelBId);
    if (!mA || !mB || !userPrompt.trim()) return;
    setRunningAb(true);
    await Promise.all([streamModel(mA, setResultA), streamModel(mB, setResultB)]);
    setRunningAb(false);
  };

  const localVram = useMemo(() => {
    const weightsGb = localParamsB * (localQuant / 8) * 1.15;
    const kvGb = (localCtxK / 32) * (localParamsB / 32) * 4.5;
    const total = weightsGb + kvGb;
    const gpuRec =
      total <= 16
        ? '1x RTX 4080 / 4090 (16–24 GB)'
        : total <= 24
        ? '1x RTX 3090 / 4090 (24 GB)'
        : total <= 48
        ? '1x A6000 / 2x RTX 4090 (48 GB)'
        : total <= 80
        ? '1x A100 / H100 (80 GB)'
        : `${Math.ceil(total / 80)}x H100 (80 GB)`;
    return { weightsGb: weightsGb.toFixed(1), kvGb: kvGb.toFixed(1), total: total.toFixed(1), gpuRec };
  }, [localParamsB, localQuant, localCtxK]);

  return (
    <div className="space-y-4">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'explorer' as ComparisonSubTab, label: 'Model Explorer & Leaderboard', icon: BarChart2 },
            { id: 'compare' as ComparisonSubTab, label: `Compare (${compareIds.length})`, icon: GitCompare },
            { id: 'playground' as ComparisonSubTab, label: 'Live A/B Playground', icon: Zap },
            { id: 'calculator' as ComparisonSubTab, label: 'Cost & VRAM Calculator', icon: Calculator },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  activeSubTab === t.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleSyncOpenRouter}
          disabled={syncingLive}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
        >
          {syncingLive ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Sync Live OpenRouter API
        </button>
      </div>

      {syncNote && (
        <div className="px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
          {syncNote}
        </div>
      )}

      {/* ================= SUBTAB 1: MODEL EXPLORER & LEADERBOARD ================= */}
      {activeSubTab === 'explorer' && (
        <div className="space-y-3">
          <div className="p-3.5 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search model, provider, MoE/Dense..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
              </div>
              <select
                value={weightsFilter}
                onChange={(e) => setWeightsFilter(e.target.value as 'All' | 'Open' | 'Proprietary')}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
              >
                <option value="All">All Weights</option>
                <option value="Open">Open-Weight</option>
                <option value="Proprietary">Proprietary</option>
              </select>
              <select
                value={reasoningFilter}
                onChange={(e) => setReasoningFilter(e.target.value as 'All' | 'Reasoning' | 'Non-Reasoning')}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
              >
                <option value="All">All Reasoning</option>
                <option value="Reasoning">Reasoning</option>
                <option value="Non-Reasoning">Non-Reasoning</option>
              </select>
              <select
                value={modalityFilter}
                onChange={(e) => setModalityFilter(e.target.value as 'All' | 'Text' | 'Vision' | 'Audio')}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
              >
                <option value="All">All Modalities</option>
                <option value="Text">Text</option>
                <option value="Vision">Vision</option>
                <option value="Audio">Audio</option>
              </select>
              <select
                value={licenseFilter}
                onChange={(e) => setLicenseFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
              >
                <option value="All">All Licenses</option>
                <option value="MIT">MIT</option>
                <option value="Apache 2.0">Apache 2.0</option>
                <option value="Llama Community">Llama Community</option>
                <option value="Proprietary">Proprietary</option>
              </select>
              <select
                value={minContextK}
                onChange={(e) => setMinContextK(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
              >
                <option value={0}>Context: Any</option>
                <option value={128}>128K+ Context</option>
                <option value={200}>200K+ Context</option>
                <option value={1000}>1M+ Context</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 shadow-sm">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="p-3">Compare</th>
                  <th className="p-3">Model &amp; Internals</th>
                  {(
                    [
                      ['intelligence_index', 'Intel'],
                      ['lmarena_elo', 'Arena Elo'],
                      ['coding_score', 'SWE-Bench'],
                      ['reasoning_score', 'GPQA'],
                      ['tokens_per_second', 'Tok/s'],
                      ['input_price', 'In / Out ($/1M)'],
                    ] as Array<[SortField, string]>
                  ).map(([field, label]) => (
                    <th key={field} className="p-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (sortField === field) setSortAsc((v) => !v);
                          else {
                            setSortField(field);
                            setSortAsc(field === 'input_price');
                          }
                        }}
                        className="font-bold hover:text-indigo-500 inline-flex items-center gap-1"
                      >
                        {label}
                        {sortField === field ? (sortAsc ? '↑' : '↓') : ''}
                      </button>
                    </th>
                  ))}
                  <th className="p-3">Harness / License</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredModels.map((m) => {
                  const selected = compareIds.includes(m.model_id);
                  return (
                    <tr key={m.model_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => toggleCompare(m.model_id)}
                          className="text-indigo-600 dark:text-indigo-400"
                          title="Toggle in Side-by-Side Compare (2-4 models)"
                        >
                          {selected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-slate-400" />}
                        </button>
                      </td>
                      <td className="p-3">
                        <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                          <span>{m.name}</span>
                          {m.open_weights && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[9px] font-bold">
                              OPEN
                            </span>
                          )}
                          {m.is_reasoning && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-600 dark:text-violet-300 text-[9px] font-bold">
                              REASONING
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {m.provider} • {m.architecture} ({m.active_params_b}B/{m.total_params_b}B) •{' '}
                          {m.context_window >= 1000000
                            ? `${m.context_window / 1000000}M`
                            : `${Math.round(m.context_window / 1000)}K`}{' '}
                          • {m.modalities.join('/')}
                        </div>
                      </td>
                      <td className="p-3 font-extrabold text-indigo-600 dark:text-indigo-400">
                        {m.intelligence_index}
                      </td>
                      <td className="p-3 font-mono font-bold">{m.lmarena_elo}</td>
                      <td className="p-3 font-mono">{m.coding_score}%</td>
                      <td className="p-3 font-mono">{m.reasoning_score}%</td>
                      <td className="p-3 font-mono text-emerald-600 dark:text-emerald-400">
                        {m.tokens_per_second}/s
                      </td>
                      <td className="p-3 font-mono">
                        ${m.input_price} / ${m.output_price}
                      </td>
                      <td className="p-3">
                        <div className="text-[10px] font-semibold">{m.license_type}</div>
                        <div className="text-[10px] text-slate-400">{m.harness_version}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= SUBTAB 2: SIDE-BY-SIDE COMPARATOR + CHARTS ================= */}
      {activeSubTab === 'compare' && (
        <div className="space-y-4">
          {/* Model Selector Pills */}
          <div className="p-3.5 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold mr-1">Pick 2–4 Models:</span>
            {models.map((m) => {
              const active = compareIds.includes(m.model_id);
              return (
                <button
                  key={m.model_id}
                  type="button"
                  onClick={() => toggleCompare(m.model_id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                    active
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>

          {/* Charts: Radar + Intelligence vs Cost / Speed Scatter */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 h-72 flex flex-col">
              <h3 className="text-xs font-extrabold mb-2">Capability &amp; Efficiency Radar</h3>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarData}>
                    <PolarGrid stroke="#334155" opacity={0.35} />
                    <PolarAngleAxis dataKey="metric" tick={{ fontSize: 10 }} />
                    {comparedModels.map((m, idx) => (
                      <Radar
                        key={m.model_id}
                        name={m.name}
                        dataKey={m.name}
                        stroke={COMPARE_COLORS[idx % COMPARE_COLORS.length]}
                        fill={COMPARE_COLORS[idx % COMPARE_COLORS.length]}
                        fillOpacity={0.18}
                      />
                    ))}
                    <Legend wrapperStyle={{ fontSize: '10px' }} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 h-72 flex flex-col">
              <h3 className="text-xs font-extrabold mb-2">
                Intelligence vs. Blended Cost ($/1M tokens)
              </h3>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                    <XAxis type="number" dataKey="cost" name="Blended Cost" unit="$" tick={{ fontSize: 10 }} />
                    <YAxis
                      type="number"
                      dataKey="intelligence"
                      name="Intelligence"
                      domain={[65, 100]}
                      tick={{ fontSize: 10 }}
                    />
                    <ZAxis type="number" dataKey="speed" range={[50, 260]} name="Tok/s" />
                    <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                    <Scatter name="Models" data={scatterData} fill="#6366f1" />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Unified 5-Group Side-by-Side Diff Table */}
          <div className="overflow-x-auto rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3 font-bold">Spec / Metric</th>
                  {comparedModels.map((m) => (
                    <th key={m.model_id} className="p-3 font-extrabold">
                      {m.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(
                  [
                    ['Architecture & Params', (m) => `${m.architecture} (${m.active_params_b}B / ${m.total_params_b}B)`],
                    ['Context / Max Output', (m) => `${(m.context_window / 1000).toLocaleString()}K / ${(m.max_output_tokens / 1000).toFixed(0)}K`],
                    ['Input / Output ($/1M)', (m) => `$${m.input_price} / $${m.output_price} (Cached $${m.cached_input_price})`],
                    ['Speed (TTFT / Tok/s)', (m) => `${m.ttft_seconds}s / ${m.tokens_per_second} tok/s (p95 ${m.p95_latency_seconds}s)`],
                    ['Self-Host VRAM (FP16 / 4-bit)', (m) => `${m.vram_fp16_gb} GB / ${m.vram_4bit_gb} GB`],
                    ['Intelligence / Arena Elo', (m) => `${m.intelligence_index} / ${m.lmarena_elo}`],
                    ['SWE-bench / GPQA', (m) => `${m.coding_score}% / ${m.reasoning_score}%`],
                    ['Benchmark Harness', (m) => m.harness_version],
                    ['License & Open Weights', (m) => `${m.license_type} (${m.open_weights ? 'Open' : 'Closed'})`],
                    ['JSON / Tools / Hallucination', (m) => `${m.supports_json_mode ? 'JSON' : '—'} • ${m.supports_tool_calling ? 'Tools' : '—'} • ${m.hallucination_rate}%`],
                  ] as Array<[string, (m: AiModelRecord) => string]>
                ).map(([label, fn]) => (
                  <tr key={label}>
                    <td className="p-3 font-semibold text-slate-500">{label}</td>
                    {comparedModels.map((m) => (
                      <td key={m.model_id} className="p-3 font-mono text-[11px]">
                        {fn(m)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= SUBTAB 3: LIVE A/B PLAYGROUND ================= */}
      {activeSubTab === 'playground' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold flex items-center gap-2">
                <Sliders className="w-4 h-4 text-indigo-500" />
                Split-Screen A/B Playground (OpenRouter SSE Streaming)
              </h3>
              <div className="flex items-center gap-2">
                <Key className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="password"
                  value={openRouterKey}
                  onChange={(e) => {
                    setOpenRouterKey(e.target.value);
                    try {
                      localStorage.setItem('avdhut_openrouter_key_v1', e.target.value);
                    } catch {
                      // ignore
                    }
                  }}
                  placeholder="Optional OpenRouter API key (leave blank for Demo mode)"
                  className="px-3 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs w-64"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
              <select
                value={modelAId}
                onChange={(e) => setModelAId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
              >
                {models.map((m) => (
                  <option key={m.model_id} value={m.model_id}>
                    Model A: {m.name}
                  </option>
                ))}
              </select>
              <select
                value={modelBId}
                onChange={(e) => setModelBId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
              >
                {models.map((m) => (
                  <option key={m.model_id} value={m.model_id}>
                    Model B: {m.name}
                  </option>
                ))}
              </select>
              <label className="flex items-center justify-between px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                <span>Temp: {temperature}</span>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={temperature}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                  className="w-16 accent-indigo-600"
                />
              </label>
              <label className="flex items-center justify-between px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                <span>Top-P: {topP}</span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={topP}
                  onChange={(e) => setTopP(Number(e.target.value))}
                  className="w-16 accent-indigo-600"
                />
              </label>
              <label className="flex items-center justify-between px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                <span>Max Tok</span>
                <input
                  type="number"
                  min={64}
                  max={8192}
                  value={maxTokens}
                  onChange={(e) => setMaxTokens(Number(e.target.value))}
                  className="w-16 bg-transparent text-right font-mono font-bold"
                />
              </label>
            </div>

            <input
              type="text"
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="System Prompt..."
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            />
            <div className="flex gap-2">
              <textarea
                rows={2}
                value={userPrompt}
                onChange={(e) => setUserPrompt(e.target.value)}
                placeholder="Send one prompt to both models simultaneously..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <button
                type="button"
                onClick={handleRunAb}
                disabled={runningAb || !userPrompt.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {runningAb ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                Run A/B
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              { id: modelAId, res: resultA, label: 'Model A' },
              { id: modelBId, res: resultB, label: 'Model B' },
            ].map((pane) => {
              const m = models.find((x) => x.model_id === pane.id);
              return (
                <div
                  key={pane.label}
                  className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                    <span className="text-xs font-extrabold">
                      {pane.label}: {m?.name}
                    </span>
                    <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500">
                      <span>TTFT: {pane.res.ttft}s</span>
                      <span>•</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                        {pane.res.tps} tok/s
                      </span>
                      <span>•</span>
                      <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                        ${pane.res.cost}
                      </span>
                    </div>
                  </div>
                  {pane.res.error ? (
                    <p className="text-xs text-rose-500">{pane.res.error}</p>
                  ) : (
                    <pre className="text-xs whitespace-pre-wrap font-sans leading-relaxed min-h-[140px] text-slate-700 dark:text-slate-200">
                      {pane.res.text || 'Click "Run A/B" to compare responses side-by-side.'}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= SUBTAB 4: API & LOCAL VRAM CALCULATOR ================= */}
      {activeSubTab === 'calculator' && (
        <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold flex items-center gap-2">
              <Calculator className="w-4 h-4 text-indigo-500" />
              Cost &amp; GPU VRAM Calculator
            </h3>
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setCalcMode('api')}
                className={`px-3 py-1 rounded-lg ${calcMode === 'api' ? 'bg-indigo-600 text-white' : ''}`}
              >
                API Monthly Bill
              </button>
              <button
                type="button"
                onClick={() => setCalcMode('local')}
                className={`px-3 py-1 rounded-lg ${calcMode === 'local' ? 'bg-indigo-600 text-white' : ''}`}
              >
                Local / Self-Hosted VRAM
              </button>
            </div>
          </div>

          {calcMode === 'api' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Input Tokens (M / mo)</label>
                  <input
                    type="number"
                    min={0}
                    value={monthlyInM}
                    onChange={(e) => setMonthlyInM(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Output Tokens (M / mo)</label>
                  <input
                    type="number"
                    min={0}
                    value={monthlyOutM}
                    onChange={(e) => setMonthlyOutM(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Prompt Cache Hit (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={cacheHitPct}
                    onChange={(e) => setCacheHitPct(Math.max(0, Math.min(100, Number(e.target.value))))}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Avg Request Context (K)</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={avgCtxK}
                    onChange={(e) => setAvgCtxK(Math.max(1, Number(e.target.value)))}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {models.map((m) => {
                  const isLongCtx =
                    m.long_context_threshold !== null && avgCtxK * 1000 > m.long_context_threshold;
                  const effInputPrice =
                    isLongCtx && m.long_context_input_price !== null
                      ? m.long_context_input_price
                      : m.input_price;
                  const uncachedM = monthlyInM * (1 - cacheHitPct / 100);
                  const cachedM = monthlyInM * (cacheHitPct / 100);
                  const totalMonthly =
                    uncachedM * effInputPrice + cachedM * m.cached_input_price + monthlyOutM * m.output_price;
                  return (
                    <div
                      key={m.model_id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-bold">{m.name}</div>
                        <div className="text-[10px] text-slate-500">
                          {isLongCtx ? 'Long-Context Tier (>200K)' : 'Standard Tier'}
                        </div>
                      </div>
                      <div className="text-sm font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">
                        ${totalMonthly.toFixed(2)}/mo
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Parameters (B)</label>
                  <input
                    type="number"
                    min={1}
                    max={700}
                    value={localParamsB}
                    onChange={(e) => setLocalParamsB(Math.max(1, Number(e.target.value)))}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Quantization</label>
                  <select
                    value={localQuant}
                    onChange={(e) => setLocalQuant(Number(e.target.value) as 16 | 8 | 4)}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
                  >
                    <option value={16}>FP16 (16-bit)</option>
                    <option value={8}>FP8 / INT8 (8-bit)</option>
                    <option value={4}>AWQ / GGUF (4-bit)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Context Window (K)</label>
                  <input
                    type="number"
                    min={4}
                    max={256}
                    value={localCtxK}
                    onChange={(e) => setLocalCtxK(Math.max(4, Number(e.target.value)))}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
                  <div className="text-[10px] text-slate-500">Total GPU VRAM</div>
                  <div className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400">
                    {localVram.total} GB
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500">Weights + KV Cache</div>
                  <div className="text-sm font-bold mt-1">
                    {localVram.weightsGb} GB + {localVram.kvGb} GB
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                  <div className="text-[10px] text-slate-500">Recommended Hardware</div>
                  <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
                    {localVram.gpuRec}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
