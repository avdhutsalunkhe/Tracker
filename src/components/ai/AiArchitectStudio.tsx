import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Cpu,
  Calculator,
  Database,
  Briefcase,
  Terminal,
  Copy,
  Check,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  Play,
} from 'lucide-react';

const ARCHITECT_PROGRESS_KEY = 'avdhut_ai_architect_done_v1';
const SNIPPETS_KEY = 'avdhut_ai_snippets_v1';
const JOBS_KEY = 'avdhut_job_kanban_v1';

interface ArchitectLayer {
  layer: string;
  title: string;
  gateLink: string;
  topics: Array<{ id: string; label: string; detail: string }>;
}

const ARCHITECT_LAYERS: ArchitectLayer[] = [
  {
    layer: 'Layer 1',
    title: 'Distributed System Design',
    gateLink: 'GATE CS: OS, Computer Networks, DBMS',
    topics: [
      { id: 'l1-lb', label: 'API Gateway, Load Balancing & Token-Bucket Rate Limiting', detail: 'Consistent hashing, Nginx/Envoy, backpressure' },
      { id: 'l1-cache', label: 'Redis & Semantic Prompt Caching', detail: 'Vector similarity cache to cut LLM API bills 40–70%' },
      { id: 'l1-queue', label: 'Async Job Queues (Kafka / RabbitMQ / Celery)', detail: 'Decouple long-running ingestion & batch inference' },
      { id: 'l1-db', label: 'Postgres + pgvector + Object Storage (S3)', detail: 'HNSW indexing, partitioning, read replicas' },
    ],
  },
  {
    layer: 'Layer 2',
    title: 'LLM & Inference Architecture',
    gateLink: 'GATE DA/CS: Linear Algebra, OS Memory, C/Python',
    topics: [
      { id: 'l2-attn', label: 'Transformer Internals (GQA, MLA, RoPE, FlashAttention)', detail: 'Why memory bandwidth limits inference speed' },
      { id: 'l2-vllm', label: 'vLLM, PagedAttention & Continuous Batching', detail: 'Eliminating KV-cache fragmentation under high concurrency' },
      { id: 'l2-quant', label: 'Quantization (FP8, AWQ, GPTQ, GGUF) & Speculative Decoding', detail: 'Fit 70B models on fewer GPUs with minimal quality drop' },
      { id: 'l2-metrics', label: 'Latency Math: TTFT, TPOT & GPU VRAM Budgeting', detail: 'Model Weights + KV Cache + Activations sizing' },
    ],
  },
  {
    layer: 'Layer 3',
    title: 'Applied AI System Design',
    gateLink: 'GATE DA: Machine Learning, Search & Logic',
    topics: [
      { id: 'l3-rag', label: 'Production Hybrid RAG (Dense + BM25 + Cross-Encoder Rerank)', detail: 'Semantic chunking, metadata filtering, citations' },
      { id: 'l3-agents', label: 'Multi-Agent Workflows & MCP (Model Context Protocol)', detail: 'Tool schemas, bounded retries, human-in-the-loop' },
      { id: 'l3-ft', label: 'RAG vs LoRA/QLoRA Fine-Tuning Decision Matrix', detail: 'Knowledge injection vs style/format/domain adaptation' },
    ],
  },
  {
    layer: 'Layer 4',
    title: 'Evals, Guardrails & LLMOps',
    gateLink: 'GATE DA: Probability & Statistics',
    topics: [
      { id: 'l4-eval', label: 'Offline & Online Evals (Faithfulness, Recall@K, LLM-as-Judge)', detail: 'Regression gates before deploying prompt/model changes' },
      { id: 'l4-route', label: 'Smart Model Routing & Fallbacks (Flash/8B → R1/Pro/o3)', detail: 'Route simple queries to cheap/free models automatically' },
    ],
  },
];

const SAMPLE_SQL_ROWS = [
  { id: 1, model: 'DeepSeek-R1', provider: 'DeepSeek', access: 'Free', arena_elo: 1363, swe_bench: 49.2 },
  { id: 2, model: 'Gemini 2.5 Pro', provider: 'Google', access: 'Free Tier', arena_elo: 1445, swe_bench: 63.8 },
  { id: 3, model: 'Claude 3.7 Sonnet', provider: 'Anthropic', access: 'Free Tier', arena_elo: 1390, swe_bench: 70.3 },
  { id: 4, model: 'OpenAI o3', provider: 'OpenAI', access: 'Paid', arena_elo: 1415, swe_bench: 69.1 },
  { id: 5, model: 'Qwen 2.5 Coder 32B', provider: 'Alibaba', access: 'Free', arena_elo: 1320, swe_bench: 45.0 },
];

export const AiArchitectStudio: React.FC<{ mode: 'architect' | 'career' }> = ({ mode }) => {
  const navigate = useNavigate();

  // 1. Architect Roadmap progress
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(ARCHITECT_PROGRESS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const toggleArchTopic = (id: string) => {
    setDoneMap((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(ARCHITECT_PROGRESS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // 2. GPU VRAM & Token Cost Calculator
  const [paramsB, setParamsB] = useState(32);
  const [quantBits, setQuantBits] = useState<16 | 8 | 4>(4);
  const [ctxK, setCtxK] = useState(32);
  const [dailyTokensM, setDailyTokensM] = useState(2);

  const vramEstimate = useMemo(() => {
    const weightsGb = (paramsB * (quantBits / 8)) * 1.15; // 15% overhead
    const kvGb = (ctxK / 32) * (paramsB / 32) * 4.5;
    const totalGb = weightsGb + kvGb;
    const monthlyCostUsd = {
      geminiFlash: +(dailyTokensM * 30 * 0.15).toFixed(2),
      deepseekV3: +(dailyTokensM * 30 * 0.27).toFixed(2),
      claudeSonnet: +(dailyTokensM * 30 * 3.0).toFixed(2),
      openRouterFree: 0,
    };
    return { weightsGb: weightsGb.toFixed(1), kvGb: kvGb.toFixed(1), totalGb: totalGb.toFixed(1), monthlyCostUsd };
  }, [paramsB, quantBits, ctxK, dailyTokensM]);

  // 3. SQL Sandbox
  const [sqlQuery, setSqlQuery] = useState(
    "SELECT model, provider, arena_elo, swe_bench FROM models WHERE swe_bench >= 48 ORDER BY arena_elo DESC LIMIT 5"
  );
  const sqlResult = useMemo(() => {
    const q = sqlQuery.trim();
    const whereMatch = q.match(/WHERE\s+swe_bench\s*>=\s*(\d+(?:\.\d+)?)/i);
    const minSwe = whereMatch ? Number(whereMatch[1]) : 0;
    const orderDesc = /ORDER\s+BY\s+(\w+)\s+DESC/i.exec(q);
    const orderAsc = /ORDER\s+BY\s+(\w+)\s+ASC/i.exec(q);
    const limitMatch = /LIMIT\s+(\d+)/i.exec(q);

    let rows = SAMPLE_SQL_ROWS.filter((r) => r.swe_bench >= minSwe);
    if (orderDesc) {
      const col = orderDesc[1] as keyof typeof SAMPLE_SQL_ROWS[0];
      rows = [...rows].sort((a, b) => Number(b[col]) - Number(a[col]));
    } else if (orderAsc) {
      const col = orderAsc[1] as keyof typeof SAMPLE_SQL_ROWS[0];
      rows = [...rows].sort((a, b) => Number(a[col]) - Number(b[col]));
    }
    if (limitMatch) {
      rows = rows.slice(0, Number(limitMatch[1]));
    }
    return rows;
  }, [sqlQuery]);

  // 4. Prompt / Code Snippet Vault
  const [snippets, setSnippets] = useState<Array<{ id: string; title: string; category: string; content: string }>>(() => {
    try {
      const raw = localStorage.getItem(SNIPPETS_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return [
      {
        id: 'sn-1',
        title: 'BFS Shortest Path Template (Python)',
        category: 'Python',
        content: 'from collections import deque\n\ndef bfs(start, adj):\n    dist = {start: 0}\n    q = deque([start])\n    while q:\n        u = q.popleft()\n        for v in adj[u]:\n            if v not in dist:\n                dist[v] = dist[u] + 1\n                q.append(v)\n    return dist',
      },
      {
        id: 'sn-2',
        title: 'System Design Interview Prompt',
        category: 'Prompt',
        content: 'Act as a Principal AI Architect. Critique my design for latency (TTFT/TPOT), GPU VRAM sizing, failure modes, and cost.',
      },
    ];
  });
  const [snTitle, setSnTitle] = useState('');
  const [snContent, setSnContent] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const addSnippet = () => {
    if (!snTitle.trim() || !snContent.trim()) return;
    const next = [
      { id: `sn-${Date.now()}`, title: snTitle.trim(), category: 'Python', content: snContent.trim() },
      ...snippets,
    ];
    setSnippets(next);
    try {
      localStorage.setItem(SNIPPETS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    setSnTitle('');
    setSnContent('');
  };

  // 5. Job Application Kanban
  const [jobs, setJobs] = useState<Array<{ id: string; company: string; role: string; stage: string }>>(() => {
    try {
      const raw = localStorage.getItem(JOBS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [jobCompany, setJobCompany] = useState('');
  const [jobRole, setJobRole] = useState('AI Systems / ML Engineer');
  const [jobStage, setJobStage] = useState('Wishlist');

  const saveJobs = (next: Array<{ id: string; company: string; role: string; stage: string }>) => {
    setJobs(next);
    try {
      localStorage.setItem(JOBS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  if (mode === 'architect') {
    return (
      <div className="space-y-5">
        {/* VRAM & Token Cost Calculator */}
        <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-indigo-500" />
            <h2 className="text-sm font-extrabold">AI Architect GPU VRAM &amp; API Cost Calculator</h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Model Params (B)
              </label>
              <input
                type="number"
                min={1}
                max={700}
                value={paramsB}
                onChange={(e) => setParamsB(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Quantization
              </label>
              <select
                value={quantBits}
                onChange={(e) => setQuantBits(Number(e.target.value) as 16 | 8 | 4)}
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
              >
                <option value={16}>FP16 (16-bit)</option>
                <option value={8}>FP8 / INT8 (8-bit)</option>
                <option value={4}>AWQ / GGUF (4-bit)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Context Length (K)
              </label>
              <input
                type="number"
                min={4}
                max={256}
                value={ctxK}
                onChange={(e) => setCtxK(Math.max(4, Number(e.target.value)))}
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Daily Tokens (M/day)
              </label>
              <input
                type="number"
                min={0.1}
                step={0.5}
                value={dailyTokensM}
                onChange={(e) => setDailyTokensM(Math.max(0.1, Number(e.target.value)))}
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
              <div className="text-[10px] text-slate-500">Est. Total VRAM</div>
              <div className="text-sm font-extrabold text-indigo-600 dark:text-indigo-400">
                {vramEstimate.totalGb} GB
              </div>
              <div className="text-[10px] text-slate-400">
                Weights {vramEstimate.weightsGb}G + KV {vramEstimate.kvGb}G
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Gemini Flash / mo</div>
              <div className="text-sm font-extrabold">${vramEstimate.monthlyCostUsd.geminiFlash}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">DeepSeek V3 / mo</div>
              <div className="text-sm font-extrabold">${vramEstimate.monthlyCostUsd.deepseekV3}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
              <div className="text-[10px] text-slate-500">OpenRouter :free / Ollama</div>
              <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">$0.00</div>
            </div>
          </div>
        </div>

        {/* 4-Layer AI Architect & System Design Roadmap */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {ARCHITECT_LAYERS.map((layer) => (
            <div
              key={layer.layer}
              className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold">
                  {layer.layer}
                </span>
                <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                  {layer.gateLink}
                </span>
              </div>
              <h3 className="text-sm font-extrabold flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-indigo-500" />
                {layer.title}
              </h3>
              <div className="space-y-1.5">
                {layer.topics.map((t) => {
                  const checked = Boolean(doneMap[t.id]);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleArchTopic(t.id)}
                      className="w-full flex items-start gap-2 text-left p-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800"
                    >
                      {checked ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className={`text-xs font-bold ${checked ? 'line-through opacity-60' : ''}`}>
                          {t.label}
                        </div>
                        <div className="text-[11px] text-slate-500">{t.detail}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* SQL Practice Sandbox */}
      <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold flex items-center gap-2">
            <Database className="w-4 h-4 text-indigo-500" />
            SQL Practice Sandbox (Table: <code>models</code>)
          </h2>
          <span className="text-[10px] text-slate-500">Supports SELECT, WHERE swe_bench &gt;=, ORDER BY, LIMIT</span>
        </div>
        <input
          type="text"
          value={sqlQuery}
          onChange={(e) => setSqlQuery(e.target.value)}
          className="w-full px-3 py-2 rounded-xl bg-slate-950 text-emerald-300 font-mono text-xs border border-slate-800"
        />
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 dark:bg-slate-800">
              <tr>
                <th className="px-3 py-1.5">model</th>
                <th className="px-3 py-1.5">provider</th>
                <th className="px-3 py-1.5">access</th>
                <th className="px-3 py-1.5">arena_elo</th>
                <th className="px-3 py-1.5">swe_bench</th>
              </tr>
            </thead>
            <tbody>
              {sqlResult.map((r) => (
                <tr key={r.id} className="border-t border-slate-200/70 dark:border-slate-800">
                  <td className="px-3 py-1.5 font-semibold">{r.model}</td>
                  <td className="px-3 py-1.5">{r.provider}</td>
                  <td className="px-3 py-1.5">{r.access}</td>
                  <td className="px-3 py-1.5 font-mono">{r.arena_elo}</td>
                  <td className="px-3 py-1.5 font-mono">{r.swe_bench}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Prompt & Code Snippet Vault */}
      <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-extrabold flex items-center gap-2">
          <Terminal className="w-4 h-4 text-indigo-500" />
          AI Prompt &amp; Code Snippet Vault
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={snTitle}
            onChange={(e) => setSnTitle(e.target.value)}
            placeholder="Snippet title..."
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
          />
          <input
            type="text"
            value={snContent}
            onChange={(e) => setSnContent(e.target.value)}
            placeholder="Prompt or code snippet..."
            className="sm:col-span-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={addSnippet}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" /> Save Snippet
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {snippets.map((s) => (
            <div
              key={s.id}
              className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold truncate">{s.title}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => navigate('/compiler')}
                    title="Open Compiler"
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-emerald-500"
                  >
                    <Play className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(s.content).catch(() => {});
                      setCopiedId(s.id);
                      setTimeout(() => setCopiedId(null), 1200);
                    }}
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
                  >
                    {copiedId === s.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <pre className="text-[11px] font-mono text-slate-600 dark:text-slate-300 whitespace-pre-wrap line-clamp-4">
                {s.content}
              </pre>
            </div>
          ))}
        </div>
      </div>

      {/* Job Application Kanban */}
      <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-extrabold flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-indigo-500" />
          AI / Systems Job Application Tracker
        </h2>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={jobCompany}
            onChange={(e) => setJobCompany(e.target.value)}
            placeholder="Company (e.g. Sarvam AI, Google, NVIDIA)"
            className="flex-1 min-w-[160px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
          />
          <input
            type="text"
            value={jobRole}
            onChange={(e) => setJobRole(e.target.value)}
            placeholder="Role"
            className="flex-1 min-w-[160px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
          />
          <select
            value={jobStage}
            onChange={(e) => setJobStage(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
          >
            {['Wishlist', 'Applied', 'OA', 'Interview', 'Offer'].map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (!jobCompany.trim()) return;
              saveJobs([
                { id: `job-${Date.now()}`, company: jobCompany.trim(), role: jobRole.trim(), stage: jobStage },
                ...jobs,
              ]);
              setJobCompany('');
            }}
            className="px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"
          >
            Add
          </button>
        </div>

        {jobs.length > 0 && (
          <div className="space-y-1.5">
            {jobs.map((j) => (
              <div
                key={j.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 text-xs"
              >
                <div>
                  <span className="font-extrabold">{j.company}</span>
                  <span className="text-slate-500"> — {j.role}</span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={j.stage}
                    onChange={(e) =>
                      saveJobs(jobs.map((x) => (x.id === j.id ? { ...x, stage: e.target.value } : x)))
                    }
                    className="px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold"
                  >
                    {['Wishlist', 'Applied', 'OA', 'Interview', 'Offer'].map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => saveJobs(jobs.filter((x) => x.id !== j.id))}
                    className="p-1 text-rose-500 hover:bg-rose-500/10 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
