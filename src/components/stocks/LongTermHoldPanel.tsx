import React, { useState, useEffect } from 'react';
import {
  Newspaper,
  Building2,
  TrendingUp,
  ExternalLink,
  RefreshCw,
  Loader2,
  Save,
  AlertTriangle,
  Search,
} from 'lucide-react';
import { apiUrl } from '../../lib/apiBase';
import { useToast } from '../../context/ToastContext';

interface FundamentalsData {
  symbol: string;
  name: string;
  sector: string;
  industry: string;
  summary: string;
  website: string;
  currentPrice: number | null;
  marketCap: string;
  peRatio: string;
  pbRatio: string;
  roe: string;
  profitMargin: string;
  debtToEquity: string;
  dividendYield: string;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  revenueGrowth: string;
  earningsGrowth: string;
  pnlHistory: Array<{
    year: string;
    revenue: string;
    grossProfit: string;
    operatingIncome: string;
    netIncome: string;
  }>;
  news: Array<{
    title: string;
    publisher: string;
    link: string;
    publishedAt: string;
  }>;
  fetchedAt: string;
}

interface LongTermHoldPanelProps {
  symbol: string;
}

const POPULAR_RESEARCH_STOCKS = [
  'ITC.NS',
  'RELIANCE.NS',
  'TCS.NS',
  'HDFCBANK.NS',
  'INFY.NS',
  'SBIN.NS',
  'TATAMOTORS.NS',
  'LT.NS',
];

export const LongTermHoldPanel: React.FC<LongTermHoldPanelProps> = ({ symbol }) => {
  const { showToast } = useToast();
  const [activeSymbol, setActiveSymbol] = useState(symbol);
  const [symbolInput, setSymbolInput] = useState(symbol);
  const [investAmount, setInvestAmount] = useState('25000');
  const [targetBuyPrice, setTargetBuyPrice] = useState('');
  const [holdingHorizon, setHoldingHorizon] = useState<'1Y' | '3Y' | '5Y+'>('3Y');
  const [data, setData] = useState<FundamentalsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [thesisNote, setThesisNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setActiveSymbol(symbol);
    setSymbolInput(symbol);
  }, [symbol]);

  const loadFundamentals = async (targetSym = activeSymbol) => {
    const clean = targetSym.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError('');
    try {
      const resp = await fetch(
        apiUrl(`/api/stock-universe?mode=fundamentals&symbol=${encodeURIComponent(clean)}`)
      );
      const json = await resp.json();
      if (!resp.ok) throw new Error(json?.error || `HTTP ${resp.status}`);
      setData(json);
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Could not load company fundamentals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFundamentals(activeSymbol);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSymbol]);

  const handleResearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let sym = symbolInput.trim().toUpperCase();
    if (!sym) return;
    if (!sym.includes('.')) sym = `${sym}.NS`;
    setSymbolInput(sym);
    if (sym === activeSymbol) {
      void loadFundamentals(sym);
    } else {
      setActiveSymbol(sym);
    }
  };

  const handleSaveLongTermThesis = async () => {
    if (!data) return;
    setSaving(true);
    try {
      const resp = await fetch(apiUrl('/api/stock-journal'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: data.symbol,
          shortName: data.name,
          timeframe: 'Long-Term Hold',
          action: 'HOLD',
          price: data.currentPrice || 0,
          verdict: `Long-Term Thesis (${data.sector}): PE ${data.peRatio}, ROE ${data.roe}, Margin ${data.profitMargin}. ${thesisNote}`.slice(
            0,
            600
          ),
          confidence: 'High',
        }),
      });
      if (!resp.ok) throw new Error('Save failed');
      showToast({
        type: 'success',
        title: 'Saved to MongoDB (KB)',
        message: `${data.symbol} long-term fundamentals & thesis stored.`,
      });
    } catch {
      showToast({ type: 'error', title: 'Save Error', message: 'Check MONGODB_URI configuration.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Stock Research Inputs & Planner */}
      <div className="rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 shadow-2xs space-y-3">
        <form onSubmit={handleResearchSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
          <div className="md:col-span-5">
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
              Company / NSE Ticker
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={symbolInput}
                onChange={(e) => setSymbolInput(e.target.value)}
                placeholder="e.g. RELIANCE.NS, TCS.NS, ITC.NS"
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
              Capital (₹)
            </label>
            <input
              type="number"
              min={0}
              value={investAmount}
              onChange={(e) => setInvestAmount(e.target.value)}
              placeholder="25000"
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
              Target Buy (₹)
            </label>
            <input
              type="number"
              min={0}
              step="0.05"
              value={targetBuyPrice}
              onChange={(e) => setTargetBuyPrice(e.target.value)}
              placeholder="Optional"
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div className="md:col-span-1">
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
              Horizon
            </label>
            <select
              value={holdingHorizon}
              onChange={(e) => setHoldingHorizon(e.target.value as '1Y' | '3Y' | '5Y+')}
              className="w-full px-2 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
            >
              <option value="1Y">1Y</option>
              <option value="3Y">3Y</option>
              <option value="5Y+">5Y+</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Research
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 mr-1">Quick Pick:</span>
          {POPULAR_RESEARCH_STOCKS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setSymbolInput(s);
                setActiveSymbol(s);
              }}
              className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors ${
                activeSymbol === s
                  ? 'bg-orange-600 text-white border-orange-600'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-orange-400'
              }`}
            >
              {s.replace('.NS', '')}
            </button>
          ))}
        </div>

        {data?.currentPrice && Number(investAmount) > 0 && (
          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
            <span>
              Est. Quantity ({holdingHorizon}):{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {Math.floor(Number(investAmount) / data.currentPrice)} shares
              </strong>{' '}
              @ ₹{data.currentPrice}
            </span>
            {Number(targetBuyPrice) > 0 && (
              <span>
                vs Target ₹{targetBuyPrice}:{' '}
                <strong
                  className={
                    data.currentPrice <= Number(targetBuyPrice)
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }
                >
                  {data.currentPrice <= Number(targetBuyPrice)
                    ? 'In Buy Zone!'
                    : `${(((data.currentPrice - Number(targetBuyPrice)) / Number(targetBuyPrice)) * 100).toFixed(1)}% above target`}
                </strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Why News Matters Educational Banner */}
      <div className="rounded-2xl bg-lightCard dark:bg-darkCard border border-orange-200 dark:border-darkBorder p-4 shadow-2xs space-y-2.5 text-slate-800 dark:text-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-orange-500" />
            Why News Matters (Before Buying or Holding Shares)
          </h2>
          <button
            type="button"
            onClick={() => void loadFundamentals(activeSymbol)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Refresh Data
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
          <div className="p-2.5 rounded-xl bg-orange-50/70 dark:bg-orange-950/20 border border-orange-200/70 dark:border-orange-900/40">
            <strong className="text-orange-700 dark:text-orange-400">Pre-Market Gap-Ups &amp; Gap-Downs:</strong> Overnight US markets, crude oil, Gift Nifty &amp; post-market earnings/order wins drive 9:15 AM opening volatility.
          </div>
          <div className="p-2.5 rounded-xl bg-orange-50/70 dark:bg-orange-950/20 border border-orange-200/70 dark:border-orange-900/40">
            <strong className="text-orange-700 dark:text-orange-400">Event Risk Spikes:</strong> RBI policy decisions, inflation data, or sudden board outcomes can cause 2–5% swings in minutes.
          </div>
          <div className="p-2.5 rounded-xl bg-orange-50/70 dark:bg-orange-950/20 border border-orange-200/70 dark:border-orange-900/40">
            <strong className="text-orange-700 dark:text-orange-400">Sector Rotation:</strong> Subsidies, export duties, or rate cuts move whole sectors (Banking, IT, Metals, Power) together.
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-semibold">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
          Loading P&amp;L, fundamentals &amp; news for {activeSymbol}...
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Company Info, Fundamentals & Annual P&L */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs space-y-3 text-slate-800">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-orange-500" />
                    {data.name} ({data.symbol})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {data.sector} {data.industry ? `· ${data.industry}` : ''}
                  </p>
                </div>
                {data.currentPrice != null && (
                  <div className="text-right">
                    <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                      ₹{data.currentPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </div>
                    {data.fiftyTwoWeekLow != null && data.fiftyTwoWeekHigh != null && (
                      <div className="text-[10px] text-slate-500">
                        52W: ₹{data.fiftyTwoWeekLow} – ₹{data.fiftyTwoWeekHigh}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {data.summary && (
                <p className="text-xs text-slate-600 leading-relaxed">{data.summary}</p>
              )}

              {/* Key Valuation & Health Ratios */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
                {[
                  { label: 'Market Cap', val: data.marketCap },
                  { label: 'P/E Ratio', val: data.peRatio },
                  { label: 'P/B Ratio', val: data.pbRatio },
                  { label: 'ROE', val: data.roe },
                  { label: 'Profit Margin', val: data.profitMargin },
                  { label: 'Debt / Equity', val: data.debtToEquity },
                  { label: 'Rev Growth', val: data.revenueGrowth },
                  { label: 'Div Yield', val: data.dividendYield },
                ].map((m) => (
                  <div key={m.label} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] text-slate-500 font-semibold">{m.label}</div>
                    <div className="text-xs font-extrabold text-slate-900 mt-0.5 tabular-nums">{m.val}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Annual Profit & Loss (P&L) Statement */}
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs space-y-2.5 text-slate-800">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                Annual Profit &amp; Loss (P&amp;L) Summary
              </h3>
              {data.pnlHistory.length === 0 ? (
                <p className="text-xs text-slate-500">Annual P&amp;L history unavailable for this ticker.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                        <th className="py-2 pr-3">Period</th>
                        <th className="py-2 pr-3">Revenue</th>
                        <th className="py-2 pr-3">Operating Income</th>
                        <th className="py-2">Net Profit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.pnlHistory.map((row, idx) => (
                        <tr key={idx} className="border-b border-slate-100 last:border-0 font-semibold">
                          <td className="py-2 pr-3 text-slate-600">{row.year}</td>
                          <td className="py-2 pr-3 tabular-nums">{row.revenue}</td>
                          <td className="py-2 pr-3 tabular-nums">{row.operatingIncome}</td>
                          <td className="py-2 text-emerald-700 tabular-nums">{row.netIncome}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Save Long-Term Thesis to MongoDB */}
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs space-y-2 text-slate-800">
              <div className="text-xs font-extrabold text-slate-900">Your Long-Term Holding Thesis (Saved in MongoDB KB)</div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={thesisNote}
                  onChange={(e) => setThesisNote(e.target.value)}
                  placeholder="Why you want to hold this share for 1–5 years..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-orange-500"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveLongTermThesis}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Thesis'}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Live Company & Sector News */}
          <div className="lg:col-span-5 rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs space-y-3 text-slate-800">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Newspaper className="w-4 h-4 text-orange-500" />
              Latest News for {data.symbol} ({data.news.length})
            </h3>
            {data.news.length === 0 ? (
              <p className="text-xs text-slate-500">No recent news headlines returned.</p>
            ) : (
              <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
                {data.news.map((n, i) => (
                  <a
                    key={i}
                    href={n.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-3 rounded-xl border border-slate-200 hover:border-orange-400 hover:bg-orange-50/40 transition-colors space-y-1"
                  >
                    <div className="text-xs font-bold text-slate-900 leading-snug flex items-start justify-between gap-2">
                      <span>{n.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 text-orange-500 shrink-0 mt-0.5" />
                    </div>
                    <div className="text-[10px] text-slate-500 flex items-center gap-2">
                      <span>{n.publisher}</span>
                      {n.publishedAt && <span>· {new Date(n.publishedAt).toLocaleString('en-IN')}</span>}
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
