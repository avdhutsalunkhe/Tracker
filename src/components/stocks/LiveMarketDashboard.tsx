import React, { useState, useEffect, useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  CartesianGrid,
} from 'recharts';
import {
  Search,
  RefreshCw,
  Loader2,
  TrendingUp,
  TrendingDown,
  Activity,
} from 'lucide-react';
import { apiUrl } from '../../lib/apiBase';

const LINE_COLORS = [
  '#ea580c', // orange
  '#16a34a', // green
  '#2563eb', // blue
  '#9333ea', // purple
  '#dc2626', // red
  '#0891b2', // cyan
  '#ca8a04', // amber
  '#db2777', // pink
  '#4f46e5', // indigo
  '#059669', // emerald
  '#be123c', // rose
  '#0f766e', // teal
];

interface UniverseCompany {
  symbol: string;
  name: string;
  open: number;
  price: number;
  high: number;
  low: number;
  diff: number;
  pct: number;
  marketState: string;
  delayed: boolean;
  series: Array<{ t: string; p: number }>;
}

type FilterMode = 'all' | 'gainers' | 'losers' | 'increasing' | 'decreasing';
type SortMode = 'pct_desc' | 'pct_asc' | 'price_desc' | 'name_asc';

export const LiveMarketDashboard: React.FC = () => {
  const [companies, setCompanies] = useState<UniverseCompany[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState('');
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [sortMode, setSortMode] = useState<SortMode>('pct_desc');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(12);
  const [limit, setLimit] = useState(50);
  const [chartMode, setChartMode] = useState<'pct' | 'price'>('pct');
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>([]);

  const loadUniverse = async (customLimit = limit) => {
    setLoading(true);
    setError('');
    try {
      const resp = await fetch(
        apiUrl(`/api/stock-universe?mode=universe&limit=${customLimit}&_t=${Date.now()}`),
        { cache: 'no-store' }
      );
      const json = await resp.json();
      if (!resp.ok) throw new Error(json?.error || `HTTP ${resp.status}`);
      setCompanies(Array.isArray(json.companies) ? json.companies : []);
      setUpdatedAt(json.updatedAt || new Date().toISOString());
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Live market data unavailable.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUniverse(limit);
    const id = window.setInterval(() => loadUniverse(limit), 10000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limit]);

  const topGainers = useMemo(
    () => [...companies].filter((c) => c.pct > 0).sort((a, b) => b.pct - a.pct).slice(0, 5),
    [companies]
  );

  const topLosers = useMemo(
    () => [...companies].filter((c) => c.pct < 0).sort((a, b) => a.pct - b.pct).slice(0, 5),
    [companies]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = companies.filter((c) => {
      if (q && !c.name.toLowerCase().includes(q) && !c.symbol.toLowerCase().includes(q)) {
        return false;
      }
      if (filterMode === 'increasing' || filterMode === 'gainers') return c.price >= c.open;
      if (filterMode === 'decreasing' || filterMode === 'losers') return c.price < c.open;
      return true;
    });

    if (filterMode === 'gainers') list = [...list].sort((a, b) => b.pct - a.pct);
    else if (filterMode === 'losers') list = [...list].sort((a, b) => a.pct - b.pct);
    else if (sortMode === 'pct_desc') list = [...list].sort((a, b) => b.pct - a.pct);
    else if (sortMode === 'pct_asc') list = [...list].sort((a, b) => a.pct - b.pct);
    else if (sortMode === 'price_desc') list = [...list].sort((a, b) => b.price - a.price);
    else if (sortMode === 'name_asc') list = [...list].sort((a, b) => a.name.localeCompare(b.name));

    return list;
  }, [companies, search, filterMode, sortMode]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const toggleSymbol = (sym: string) => {
    setSelectedSymbols((prev) =>
      prev.includes(sym) ? prev.filter((s) => s !== sym) : [...prev, sym]
    );
  };

  const plottedCompanies = useMemo(() => {
    if (selectedSymbols.length > 0) {
      const selected = companies.filter((c) => selectedSymbols.includes(c.symbol));
      if (selected.length > 0) return selected;
    }
    return pageItems;
  }, [companies, pageItems, selectedSymbols]);

  const unifiedChartData = useMemo(() => {
    const timeMap = new Map<string, Record<string, string | number>>();
    for (const c of plottedCompanies) {
      const base = c.open > 0 ? c.open : c.series[0]?.p || 1;
      for (const pt of c.series) {
        if (!timeMap.has(pt.t)) {
          timeMap.set(pt.t, { t: pt.t });
        }
        const row = timeMap.get(pt.t)!;
        const pctVal = Number((((pt.p - base) / base) * 100).toFixed(2));
        row[c.symbol] = chartMode === 'pct' ? pctVal : pt.p;
        row[`__raw_${c.symbol}`] = pt.p;
        row[`__pct_${c.symbol}`] = pctVal;
      }
    }
    return Array.from(timeMap.values()).sort((a, b) =>
      String(a.t).localeCompare(String(b.t))
    );
  }, [plottedCompanies, chartMode]);

  return (
    <div className="space-y-4 bg-white text-slate-900 rounded-2xl border border-orange-200 p-4 sm:p-5 shadow-sm">
      {/* Header & Live Status */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-100 pb-3">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Activity className="w-5 h-5 text-orange-500" />
            Live Intraday Market Dashboard ({companies.length} Companies)
          </h2>
          <p className="text-[11px] text-slate-500">
            All selected companies combined in one unified intraday graph · 1m live ticks · Auto-refreshes every 10s
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-orange-50 border border-orange-300 text-orange-700 font-bold text-[11px]">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            {companies[0]?.delayed ? 'DELAYED' : 'LIVE'}
          </span>
          {updatedAt && (
            <span className="text-[11px] text-slate-500 tabular-nums">
              {new Date(updatedAt).toLocaleTimeString('en-IN')}
            </span>
          )}
          <select
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
            className="px-2.5 py-1.5 rounded-xl border border-orange-200 bg-white text-xs font-bold text-slate-800"
          >
            <option value={25}>25 Companies</option>
            <option value={50}>50 Companies</option>
            <option value={100}>100 Companies</option>
          </select>
          <button
            type="button"
            onClick={() => loadUniverse(limit)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Refresh
          </button>
        </div>
      </div>

      {/* Dynamic Market Movers: Top Gainers & Top Losers */}
      {companies.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-1.5">
            <div className="text-xs font-extrabold text-emerald-700 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4" /> Top Gainers (Live)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {topGainers.map((g) => {
                const active = selectedSymbols.includes(g.symbol);
                return (
                  <button
                    key={g.symbol}
                    type="button"
                    onClick={() => toggleSymbol(g.symbol)}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-bold tabular-nums transition-colors ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    {g.symbol.replace(/\.(NS|BO)$/i, '')} +{g.pct.toFixed(2)}%
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 space-y-1.5">
            <div className="text-xs font-extrabold text-rose-700 flex items-center gap-1.5">
              <TrendingDown className="w-4 h-4" /> Top Losers (Live)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {topLosers.map((l) => {
                const active = selectedSymbols.includes(l.symbol);
                return (
                  <button
                    key={l.symbol}
                    type="button"
                    onClick={() => toggleSymbol(l.symbol)}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-bold tabular-nums transition-colors ${
                      active
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white border-rose-200 text-rose-700 hover:bg-rose-100'
                    }`}
                  >
                    {l.symbol.replace(/\.(NS|BO)$/i, '')} {l.pct.toFixed(2)}%
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Search, Filters & Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-orange-50/50 border border-orange-200 rounded-xl p-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-orange-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search company name or symbol..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-orange-200 bg-white text-xs outline-none focus:ring-2 focus:ring-orange-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          {(
            [
              ['all', 'All Companies'],
              ['gainers', 'Top Gainers'],
              ['losers', 'Top Losers'],
              ['increasing', 'Increasing'],
              ['decreasing', 'Decreasing'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setFilterMode(id);
                setPage(1);
              }}
              className={`px-2.5 py-1.5 rounded-lg border transition-colors ${
                filterMode === id
                  ? 'bg-orange-500 text-white border-orange-500'
                  : 'bg-white text-slate-700 border-orange-200 hover:bg-orange-100'
              }`}
            >
              {label}
            </button>
          ))}

          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="px-2 py-1.5 rounded-lg border border-orange-200 bg-white text-slate-700"
          >
            <option value="pct_desc">Sort: % High → Low</option>
            <option value="pct_asc">Sort: % Low → High</option>
            <option value="price_desc">Sort: Price</option>
            <option value="name_asc">Sort: Name A–Z</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
          {error}
        </div>
      )}

      {/* Main Split: Left Company List + Right Unified Intraday Graph */}
      {loading && companies.length === 0 ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
          Fetching live market universe &amp; building unified intraday graph...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Side: Dynamic Company List */}
          <div className="lg:col-span-4 rounded-xl border border-slate-200 overflow-hidden bg-white">
            <div className="px-3 py-2 bg-orange-50 border-b border-orange-200 text-[11px] font-extrabold text-orange-800 flex items-center justify-between">
              <span>Companies ({filtered.length}) · Click to Plot</span>
              {selectedSymbols.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSelectedSymbols([])}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-orange-500 text-white hover:bg-orange-600"
                >
                  Reset ({selectedSymbols.length})
                </button>
              ) : (
                <span>Open · Live · %</span>
              )}
            </div>
            <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
              {pageItems.map((c) => {
                const up = c.price >= c.open;
                const plotIdx = plottedCompanies.findIndex((p) => p.symbol === c.symbol);
                const isPlotted = plotIdx !== -1;
                const color = isPlotted ? LINE_COLORS[plotIdx % LINE_COLORS.length] : undefined;
                const isExplicit = selectedSymbols.includes(c.symbol);
                return (
                  <button
                    key={c.symbol}
                    type="button"
                    onClick={() => toggleSymbol(c.symbol)}
                    className={`w-full text-left p-2.5 flex items-center justify-between gap-2 text-xs transition-colors ${
                      isExplicit
                        ? 'bg-orange-50/90 hover:bg-orange-100/70'
                        : 'hover:bg-orange-50/40'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-slate-300"
                        style={{ backgroundColor: color || 'transparent' }}
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{c.name}</div>
                        <div className="text-[10px] text-slate-500">
                          {c.symbol} · Open ₹{c.open}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className={`font-extrabold ${up ? 'text-emerald-600' : 'text-rose-600'}`}>
                        ₹{c.price}
                      </div>
                      <div className={`text-[10px] font-bold ${up ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {up ? '+' : ''}
                        {c.diff} ({up ? '+' : ''}
                        {c.pct}%)
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Side: Single Unified Intraday Graph */}
          <div className="lg:col-span-8 space-y-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div>
                  <div className="text-xs sm:text-sm font-extrabold text-slate-900">
                    Unified Intraday Comparison Graph ({plottedCompanies.length}{' '}
                    {plottedCompanies.length === 1 ? 'Company' : 'Companies'})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {chartMode === 'pct'
                      ? 'Normalized % change from Open (0% baseline) for direct comparison'
                      : 'Actual ₹ intraday price curves'}
                    {selectedSymbols.length > 0 ? ' · Custom selection active' : ' · Showing current page'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setChartMode('pct')}
                    className={`px-2.5 py-1 rounded-lg border ${
                      chartMode === 'pct'
                        ? 'bg-orange-500 text-white border-orange-500'
                        : 'bg-white text-slate-700 border-orange-200 hover:bg-orange-50'
                    }`}
                  >
                    % Change
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode('price')}
                    className={`px-2.5 py-1 rounded-lg border ${
                      chartMode === 'price'
                        ? 'bg-orange-500 text-white border-orange-500'
                        : 'bg-white text-slate-700 border-orange-200 hover:bg-orange-50'
                    }`}
                  >
                    Price (₹)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSymbols(filtered.slice(0, 5).map((c) => c.symbol))}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  >
                    Top 5
                  </button>
                </div>
              </div>

              <div className="h-[430px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={unifiedChartData} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="t" tick={{ fontSize: 10 }} minTickGap={24} />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 10 }}
                      width={56}
                      tickFormatter={(v) => (chartMode === 'pct' ? `${v > 0 ? '+' : ''}${v}%` : `₹${v}`)}
                    />
                    <Tooltip
                      contentStyle={{ fontSize: 11, borderRadius: 10, borderColor: '#fed7aa' }}
                      labelStyle={{ fontWeight: 700, marginBottom: 4 }}
                      formatter={(val: any, name: any, item: any) => {
                        const sym = String(name);
                        const raw = item?.payload?.[`__raw_${sym}`];
                        const pct = item?.payload?.[`__pct_${sym}`];
                        const shortSym = sym.replace(/\.(NS|BO)$/i, '');
                        if (raw !== undefined && pct !== undefined) {
                          return [`${pct >= 0 ? '+' : ''}${pct}% (₹${raw})`, shortSym];
                        }
                        return [chartMode === 'pct' ? `${val}%` : `₹${val}`, shortSym];
                      }}
                    />
                    {chartMode === 'pct' && (
                      <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
                    )}
                    {plottedCompanies.map((c, idx) => (
                      <Line
                        key={c.symbol}
                        type="monotone"
                        dataKey={c.symbol}
                        name={c.symbol}
                        stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 4 }}
                        connectNulls
                        isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* Interactive Legend Pills */}
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                {plottedCompanies.map((c, idx) => {
                  const color = LINE_COLORS[idx % LINE_COLORS.length];
                  const up = c.price >= c.open;
                  return (
                    <button
                      key={c.symbol}
                      type="button"
                      onClick={() => toggleSymbol(c.symbol)}
                      title={`${c.name} — Open ₹${c.open} | High ₹${c.high} | Low ₹${c.low}`}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-orange-50 text-[11px] font-bold tabular-nums"
                    >
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                      <span className="text-slate-800">{c.symbol.replace(/\.(NS|BO)$/i, '')}</span>
                      <span className={up ? 'text-emerald-600' : 'text-rose-600'}>
                        ₹{c.price} ({up ? '+' : ''}
                        {c.pct}%)
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs font-bold">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">Per page:</span>
                  <select
                    value={perPage}
                    onChange={(e) => {
                      setPerPage(Number(e.target.value));
                      setPage(1);
                    }}
                    className="px-2 py-1 rounded-lg border border-orange-200 bg-white"
                  >
                    <option value={6}>6 companies</option>
                    <option value={12}>12 companies</option>
                    <option value={24}>24 companies</option>
                    <option value={50}>50 companies</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-orange-200 disabled:opacity-40 hover:bg-orange-50"
                  >
                    Prev
                  </button>
                  <span className="tabular-nums">
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1 rounded-lg border border-orange-200 disabled:opacity-40 hover:bg-orange-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
