import React, { useState, useEffect, useMemo } from 'react';
import { Play, Pause, RotateCcw, StepForward, Cpu, GitMerge } from 'lucide-react';

type VizMode = 'binary-search' | 'bfs' | 'dfs' | 'dijkstra' | 'dp' | 'attention' | 'kv-cache';

const BS_ARR = [3, 8, 14, 19, 25, 31, 42, 57, 68, 84];

const GRAPH_NODES = [
  { id: 0, label: 'A', x: 70, y: 60 },
  { id: 1, label: 'B', x: 180, y: 35 },
  { id: 2, label: 'C', x: 180, y: 120 },
  { id: 3, label: 'D', x: 300, y: 35 },
  { id: 4, label: 'E', x: 300, y: 120 },
  { id: 5, label: 'F', x: 400, y: 78 },
];

const GRAPH_EDGES: Array<[number, number, number]> = [
  [0, 1, 4],
  [0, 2, 2],
  [1, 3, 5],
  [2, 1, 1],
  [2, 4, 8],
  [3, 5, 3],
  [4, 3, 2],
  [4, 5, 6],
];

const TOKENS = ['The', 'drone', 'scanned', 'the', 'crop', 'field'];
const ATTENTION_MATRIX: number[][] = [
  [0.52, 0.21, 0.08, 0.07, 0.06, 0.06],
  [0.14, 0.44, 0.24, 0.04, 0.08, 0.06],
  [0.05, 0.34, 0.31, 0.05, 0.14, 0.11],
  [0.12, 0.06, 0.08, 0.42, 0.22, 0.10],
  [0.04, 0.12, 0.22, 0.11, 0.35, 0.16],
  [0.03, 0.10, 0.18, 0.07, 0.32, 0.30],
];

export const AlgoAndTransformerVisualizer: React.FC = () => {
  const [mode, setMode] = useState<VizMode>('binary-search');
  const [step, setStep] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);

  // Binary search target
  const [bsTarget, setBsTarget] = useState(42);

  // Attention selected token
  const [selectedTokenIdx, setSelectedTokenIdx] = useState(2);

  // KV-cache sliders
  const [ctxTokensK, setCtxTokensK] = useState(32);
  const [batchSize, setBatchSize] = useState(4);

  // Compute steps for selected DSA algorithm
  const bsSteps = useMemo(() => {
    const out: Array<{ l: number; r: number; m: number; note: string }> = [];
    let l = 0;
    let r = BS_ARR.length - 1;
    while (l <= r) {
      const m = Math.floor((l + r) / 2);
      if (BS_ARR[m] === bsTarget) {
        out.push({ l, r, m, note: `Found ${bsTarget} at index ${m}!` });
        break;
      } else if (BS_ARR[m] < bsTarget) {
        out.push({ l, r, m, note: `arr[${m}]=${BS_ARR[m]} < ${bsTarget} → move low to ${m + 1}` });
        l = m + 1;
      } else {
        out.push({ l, r, m, note: `arr[${m}]=${BS_ARR[m]} > ${bsTarget} → move high to ${m - 1}` });
        r = m - 1;
      }
    }
    if (out.length === 0 || BS_ARR[out[out.length - 1].m] !== bsTarget) {
      out.push({ l, r, m: -1, note: `${bsTarget} not found in array` });
    }
    return out;
  }, [bsTarget]);

  const bfsSteps = useMemo(() => {
    const adj: number[][] = Array.from({ length: 6 }, () => []);
    GRAPH_EDGES.forEach(([u, v]) => {
      adj[u].push(v);
      adj[v].push(u);
    });
    const out: Array<{ active: number; visited: number[]; frontier: number[]; note: string }> = [];
    const vis = new Set<number>([0]);
    const q = [0];
    while (q.length > 0) {
      const u = q.shift()!;
      out.push({
        active: u,
        visited: Array.from(vis),
        frontier: [...q],
        note: `Pop ${GRAPH_NODES[u].label}, explore neighbors`,
      });
      for (const v of adj[u]) {
        if (!vis.has(v)) {
          vis.add(v);
          q.push(v);
        }
      }
    }
    return out;
  }, []);

  const dfsSteps = useMemo(() => {
    const adj: number[][] = Array.from({ length: 6 }, () => []);
    GRAPH_EDGES.forEach(([u, v]) => {
      adj[u].push(v);
      adj[v].push(u);
    });
    const out: Array<{ active: number; visited: number[]; frontier: number[]; note: string }> = [];
    const vis = new Set<number>();
    const st = [0];
    while (st.length > 0) {
      const u = st.pop()!;
      if (vis.has(u)) continue;
      vis.add(u);
      out.push({
        active: u,
        visited: Array.from(vis),
        frontier: [...st],
        note: `Visit ${GRAPH_NODES[u].label} via Stack`,
      });
      for (const v of [...adj[u]].reverse()) {
        if (!vis.has(v)) st.push(v);
      }
    }
    return out;
  }, []);

  const dijkstraSteps = useMemo(() => {
    const adj: Array<Array<[number, number]>> = Array.from({ length: 6 }, () => []);
    GRAPH_EDGES.forEach(([u, v, w]) => {
      adj[u].push([v, w]);
      adj[v].push([u, w]);
    });
    const dist = Array(6).fill(Infinity);
    dist[0] = 0;
    const vis = new Set<number>();
    const out: Array<{ active: number; visited: number[]; dist: number[]; note: string }> = [];
    for (let iter = 0; iter < 6; iter++) {
      let u = -1;
      for (let i = 0; i < 6; i++) {
        if (!vis.has(i) && (u === -1 || dist[i] < dist[u])) u = i;
      }
      if (u === -1 || dist[u] === Infinity) break;
      vis.add(u);
      for (const [v, w] of adj[u]) {
        if (dist[u] + w < dist[v]) dist[v] = dist[u] + w;
      }
      out.push({
        active: u,
        visited: Array.from(vis),
        dist: [...dist],
        note: `Finalize ${GRAPH_NODES[u].label} (dist=${dist[u]}) & relax edges`,
      });
    }
    return out;
  }, []);

  const dpWordA = 'GATE';
  const dpWordB = 'GATES';
  const dpSteps = useMemo(() => {
    const m = dpWordA.length;
    const n = dpWordB.length;
    const grid = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
    const out: Array<{ i: number; j: number; grid: number[][]; note: string }> = [];
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        if (dpWordA[i - 1] === dpWordB[j - 1]) {
          grid[i][j] = grid[i - 1][j - 1] + 1;
        } else {
          grid[i][j] = Math.max(grid[i - 1][j], grid[i][j - 1]);
        }
        out.push({
          i,
          j,
          grid: grid.map((r) => [...r]),
          note: `dp[${i}][${j}] ('${dpWordA[i - 1]}' vs '${dpWordB[j - 1]}') = ${grid[i][j]}`,
        });
      }
    }
    return out;
  }, []);

  const maxStep =
    mode === 'binary-search'
      ? bsSteps.length - 1
      : mode === 'bfs'
      ? bfsSteps.length - 1
      : mode === 'dfs'
      ? dfsSteps.length - 1
      : mode === 'dijkstra'
      ? dijkstraSteps.length - 1
      : mode === 'dp'
      ? dpSteps.length - 1
      : 0;

  useEffect(() => {
    setStep(0);
    setAutoPlay(false);
  }, [mode, bsTarget]);

  useEffect(() => {
    if (!autoPlay) return;
    if (step >= maxStep) {
      setAutoPlay(false);
      return;
    }
    const id = window.setTimeout(() => setStep((s) => Math.min(maxStep, s + 1)), 850);
    return () => window.clearTimeout(id);
  }, [autoPlay, step, maxStep]);

  const currentGraphState =
    mode === 'bfs'
      ? bfsSteps[Math.min(step, bfsSteps.length - 1)]
      : mode === 'dfs'
      ? dfsSteps[Math.min(step, dfsSteps.length - 1)]
      : mode === 'dijkstra'
      ? dijkstraSteps[Math.min(step, dijkstraSteps.length - 1)]
      : null;

  return (
    <div className="space-y-4">
      {/* Mode Selector */}
      <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitMerge className="w-4 h-4 text-indigo-500" />
            <h2 className="text-sm font-extrabold">
              Interactive Algorithm &amp; Transformer Visualizer
            </h2>
          </div>

          {maxStep > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAutoPlay((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"
              >
                {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {autoPlay ? 'Pause' : 'Animate'}
              </button>
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(maxStep, s + 1))}
                disabled={step >= maxStep}
                className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                title="Next Step"
              >
                <StepForward className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoPlay(false);
                  setStep(0);
                }}
                className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700"
                title="Reset"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'binary-search' as VizMode, label: 'Binary Search' },
            { id: 'bfs' as VizMode, label: 'Graph BFS' },
            { id: 'dfs' as VizMode, label: 'Graph DFS' },
            { id: 'dijkstra' as VizMode, label: 'Dijkstra Shortest Path' },
            { id: 'dp' as VizMode, label: '2D DP (LCS)' },
            { id: 'attention' as VizMode, label: 'Self-Attention Weights' },
            { id: 'kv-cache' as VizMode, label: 'KV-Cache & PagedAttention' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                mode === m.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Binary Search View */}
      {mode === 'binary-search' && (
        <div className="p-5 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-indigo-600 dark:text-indigo-400">
              {bsSteps[Math.min(step, bsSteps.length - 1)]?.note}
            </span>
            <label className="flex items-center gap-2 font-semibold">
              Target:
              <input
                type="number"
                value={bsTarget}
                onChange={(e) => setBsTarget(Number(e.target.value))}
                className="w-16 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
              />
            </label>
          </div>
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
            {BS_ARR.map((val, idx) => {
              const cur = bsSteps[Math.min(step, bsSteps.length - 1)];
              const inRange = idx >= cur.l && idx <= cur.r;
              const isMid = idx === cur.m;
              return (
                <div
                  key={idx}
                  className={`p-2.5 rounded-xl border text-center transition-all ${
                    isMid
                      ? 'bg-indigo-600 text-white border-indigo-500 scale-105'
                      : inRange
                      ? 'bg-emerald-500/10 border-emerald-500/40 font-bold'
                      : 'opacity-35 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="text-sm font-mono font-extrabold">{val}</div>
                  <div className="text-[10px] opacity-70">idx {idx}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Graph BFS / DFS / Dijkstra View */}
      {currentGraphState && (
        <div className="p-5 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
            Step {step + 1}/{maxStep + 1}: {currentGraphState.note}
          </div>
          <svg viewBox="0 0 470 165" className="w-full max-w-xl mx-auto">
            {GRAPH_EDGES.map(([u, v, w], idx) => {
              const nu = GRAPH_NODES[u];
              const nv = GRAPH_NODES[v];
              return (
                <g key={idx}>
                  <line
                    x1={nu.x}
                    y1={nu.y}
                    x2={nv.x}
                    y2={nv.y}
                    stroke="#475569"
                    strokeWidth="2"
                  />
                  {mode === 'dijkstra' && (
                    <text
                      x={(nu.x + nv.x) / 2}
                      y={(nu.y + nv.y) / 2 - 4}
                      fill="#94a3b8"
                      fontSize="10"
                      fontWeight="bold"
                      textAnchor="middle"
                    >
                      {w}
                    </text>
                  )}
                </g>
              );
            })}
            {GRAPH_NODES.map((n) => {
              const isActive = currentGraphState.active === n.id;
              const isVisited = currentGraphState.visited.includes(n.id);
              return (
                <g key={n.id}>
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r="18"
                    fill={isActive ? '#4f46e5' : isVisited ? '#10b981' : '#1e293b'}
                    stroke="#cbd5e1"
                    strokeWidth="2"
                  />
                  <text
                    x={n.x}
                    y={n.y + 4}
                    fill="#ffffff"
                    fontSize="12"
                    fontWeight="bold"
                    textAnchor="middle"
                  >
                    {n.label}
                  </text>
                </g>
              );
            })}
          </svg>
          {'dist' in currentGraphState && (
            <div className="flex flex-wrap justify-center gap-2 text-xs">
              {currentGraphState.dist.map((d, i) => (
                <span
                  key={i}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono"
                >
                  {GRAPH_NODES[i].label}: {d === Infinity ? '∞' : d}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2D DP (LCS) View */}
      {mode === 'dp' && (
        <div className="p-5 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
            LCS(&quot;{dpWordA}&quot;, &quot;{dpWordB}&quot;) — {dpSteps[Math.min(step, dpSteps.length - 1)]?.note}
          </div>
          <div className="overflow-x-auto">
            <table className="mx-auto text-xs font-mono border-collapse">
              <thead>
                <tr>
                  <th className="p-2 border border-slate-200 dark:border-slate-700"></th>
                  <th className="p-2 border border-slate-200 dark:border-slate-700">∅</th>
                  {dpWordB.split('').map((ch, j) => (
                    <th key={j} className="p-2 border border-slate-200 dark:border-slate-700">
                      {ch}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dpSteps[Math.min(step, dpSteps.length - 1)].grid.map((row, i) => (
                  <tr key={i}>
                    <th className="p-2 border border-slate-200 dark:border-slate-700">
                      {i === 0 ? '∅' : dpWordA[i - 1]}
                    </th>
                    {row.map((val, j) => {
                      const cur = dpSteps[Math.min(step, dpSteps.length - 1)];
                      const active = cur.i === i && cur.j === j;
                      return (
                        <td
                          key={j}
                          className={`p-2.5 border border-slate-200 dark:border-slate-700 text-center ${
                            active ? 'bg-indigo-600 text-white font-bold' : ''
                          }`}
                        >
                          {val}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Self-Attention Weights View */}
      {mode === 'attention' && (
        <div className="p-5 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="text-xs text-slate-500">
            Click a Query token below to inspect its <code>softmax(Q·Kᵀ / √d_k)</code> attention weights across all Key tokens:
          </div>
          <div className="flex flex-wrap gap-2">
            {TOKENS.map((tok, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedTokenIdx(idx)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                  selectedTokenIdx === idx
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                }`}
              >
                {tok}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {TOKENS.map((tok, idx) => {
              const weight = ATTENTION_MATRIX[selectedTokenIdx][idx];
              return (
                <div key={idx} className="flex items-center gap-3 text-xs">
                  <span className="w-16 font-mono font-bold">{tok}</span>
                  <div className="flex-1 h-4 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all"
                      style={{ width: `${Math.round(weight * 100)}%` }}
                    />
                  </div>
                  <span className="w-12 text-right font-mono">{(weight * 100).toFixed(0)}%</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* KV-Cache & PagedAttention View */}
      {mode === 'kv-cache' && (
        <div className="p-5 rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2 text-sm font-extrabold">
            <Cpu className="w-4 h-4 text-indigo-500" />
            KV-Cache Growth &amp; vLLM PagedAttention Blocks
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span>Context Length (K tokens)</span>
                <span className="font-mono font-bold">{ctxTokensK}K</span>
              </div>
              <input
                type="range"
                min={4}
                max={128}
                step={4}
                value={ctxTokensK}
                onChange={(e) => setCtxTokensK(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <span>Concurrent Requests (Batch Size)</span>
                <span className="font-mono font-bold">{batchSize}</span>
              </div>
              <input
                type="range"
                min={1}
                max={16}
                value={batchSize}
                onChange={(e) => setBatchSize(Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30">
              <div className="font-bold text-rose-600 dark:text-rose-400">
                Naive Contiguous KV-Cache (Pre-allocated)
              </div>
              <div className="text-lg font-extrabold mt-1">
                {((ctxTokensK / 32) * batchSize * 4.5 * 1.45).toFixed(1)} GB VRAM
              </div>
              <div className="text-[11px] text-slate-500">
                ~35–45% wasted on internal fragmentation &amp; reserved max-length padding
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <div className="font-bold text-emerald-600 dark:text-emerald-400">
                vLLM PagedAttention (On-Demand 4K Blocks)
              </div>
              <div className="text-lg font-extrabold mt-1">
                {((ctxTokensK / 32) * batchSize * 4.5).toFixed(1)} GB VRAM
              </div>
              <div className="text-[11px] text-slate-500">
                &lt;4% waste — allocates non-contiguous physical KV blocks dynamically
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
