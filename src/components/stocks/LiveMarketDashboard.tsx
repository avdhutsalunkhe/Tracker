import React, { useState, useEffect, useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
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

  const loadUniverse = async (customLimit = limit) => {
    setLoading(true);
    setError('');
    try {
      const resp = await fetch(
        apiUrl(`/api/stock-universe?mode=universe&limit=${customLimit}`)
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
    const id = window.setInterval(() => loadUniverse(limit), 30000);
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
            Independent intraday graph for every company · Saved in MongoDB (KB) · Auto-refreshes every 30s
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
              {topGainers.map((g) => (
                <span
                  key={g.symbol}
                  className="px-2 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-bold text-emerald-700 tabular-nums"
                >
                  {g.symbol.replace(/\.(NS|BO)$/i, '')} +{g.pct.toFixed(2)}%
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 space-y-1.5">
            <div className="text-xs font-extrabold text-rose-700 flex items-center gap-1.5">
              <TrendingDown className="w-4 h-4" /> Top Losers (Live)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {topLosers.map((l) => (
                <span
                  key={l.symbol}
                  className="px-2 py-1 rounded-lg bg-white border border-rose-200 text-[11px] font-bold text-rose-700 tabular-nums"
                >
                  {l.symbol.replace(/\.(NS|BO)$/i, '')} {l.pct.toFixed(2)}%
                </span>
              ))}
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

      {/* Main Split: Left Company List + Right Separate Individual Intraday Graphs */}
      {loading && companies.length === 0 ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
          Fetching live market universe &amp; building individual intraday graphs...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Side: Dynamic Company List */}
          <div className="lg:col-span-4 rounded-xl border border-slate-200 overflow-hidden bg-white">
            <div className="px-3 py-2 bg-orange-50 border-b border-orange-200 text-[11px] font-extrabold text-orange-800 flex items-center justify-between">
              <span>Companies ({filtered.length})</span>
              <span>Open · Live · %</span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[820px] overflow-y-auto">
              {pageItems.map((c) => {
                const up = c.price >= c.open;
                return (
                  <div key={c.symbol} className="p-2.5 hover:bg-orange-50/40 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{c.name}</div>
                      <div className="text-[10px] text-slate-500">
                        {c.symbol} · Open ₹{c.open}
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
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Side: Separate Individual Intraday Graph Per Company */}
          <div className="lg:col-span-8 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pageItems.map((c) => {
                const up = c.price >= c.open;
                const strokeColor = up ? '#16a34a' : '#dc2626';
                const fillId = `grad-${c.symbol.replace(/[^a-zA-Z0-9]/g, '')}`;
                return (
                  <div
                    key={c.symbol}
                    className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 truncate">{c.name}</div>
                        <div className="text-[10px] font-semibold text-slate-500">{c.symbol}</div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className={`text-sm font-extrabold ${up ? 'text-emerald-600' : 'text-rose-600'}`}>
                          ₹{c.price}
                        </div>
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            up ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {up ? '+' : ''}
                          {c.diff} ({up ? '+' : ''}
                          {c.pct}%)
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1 text-[10px] text-slate-600 bg-slate-50 rounded-lg px-2 py-1 tabular-nums">
                      <span>Open: ₹{c.open}</span>
                      <span>High: ₹{c.high}</span>
                      <span>Low: ₹{c.low}</span>
                    </div>

                    <div className="h-36 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={c.series} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                          <defs>
                            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor={strokeColor} stopOpacity={0.28} />
                              <stop offset="95%" stopColor={strokeColor} stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="t" tick={{ fontSize: 9 }} minTickGap={20} />
                          <YAxis
                            domain={['auto', 'auto']}
                            tick={{ fontSize: 9 }}
                            width={46}
                            tickFormatter={(v) => `₹${v}`}
                          />
                          <Tooltip
                            formatter={(val: any) => [`₹${val}`, 'Price']}
                            labelStyle={{ fontSize: 10 }}
                            contentStyle={{ fontSize: 11, borderRadius: 8 }}
                          />
                          <ReferenceLine y={c.open} stroke="#94a3b8" strokeDasharray="3 3" />
                          <Area
                            type="monotone"
                            dataKey="p"
                            stroke={strokeColor}
                            strokeWidth={2}
                            fill={`url(#${fillId})`}
                            isAnimationActive={false}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                );
              })}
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
                    <option value={12}>12 graphs</option>
                    <option value={24}>24 graphs</option>
                    <option value={50}>50 graphs</option>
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
