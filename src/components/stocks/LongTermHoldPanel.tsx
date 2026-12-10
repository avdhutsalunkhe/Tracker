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

export const LongTermHoldPanel: React.FC<LongTermHoldPanelProps> = ({ symbol }) => {
  const { showToast } = useToast();
  const [data, setData] = useState<FundamentalsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [thesisNote, setThesisNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadFundamentals = async () => {
    setLoading(true);
    setError('');
    try {
      const resp = await fetch(
        apiUrl(`/api/stock-universe?mode=fundamentals&symbol=${encodeURIComponent(symbol)}`)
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
    loadFundamentals();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol]);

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
      {/* Why News Matters Educational Banner */}
      <div className="rounded-2xl bg-white border border-orange-200 p-4 shadow-2xs space-y-2.5 text-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-orange-500" />
            Why News Matters (Before Buying or Holding Shares)
          </h2>
          <button
            type="button"
            onClick={loadFundamentals}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Refresh Data
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
          <div className="p-2.5 rounded-xl bg-orange-50/70 border border-orange-200/70">
            <strong className="text-orange-700">Pre-Market Gap-Ups &amp; Gap-Downs:</strong> Overnight US markets, crude oil, Gift Nifty &amp; post-market earnings/order wins drive 9:15 AM opening volatility.
          </div>
          <div className="p-2.5 rounded-xl bg-orange-50/70 border border-orange-200/70">
            <strong className="text-orange-700">Event Risk Spikes:</strong> RBI policy decisions, inflation data, or sudden board outcomes can cause 2–5% swings in minutes.
          </div>
          <div className="p-2.5 rounded-xl bg-orange-50/70 border border-orange-200/70">
            <strong className="text-orange-700">Sector Rotation:</strong> Subsidies, export duties, or rate cuts move whole sectors (Banking, IT, Metals, Power) together.
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
          Loading P&amp;L, fundamentals &amp; news for {symbol}...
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
