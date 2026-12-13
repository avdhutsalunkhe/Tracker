import React, { useEffect, useState } from 'react';
import {
  Search,
  Loader2,
  TrendingUp,
  TrendingDown,
  Landmark,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import {
  MutualFundDetails,
  MutualFundSearchItem,
  fetchMutualFundNav,
  searchMutualFunds,
} from '../../lib/freeReferenceApis';

const QUICK_SCHEMES: Array<{ code: string; label: string }> = [
  { code: '119551', label: 'Aditya Birla Sun Life Frontline Equity (119551)' },
  { code: '122639', label: 'Parag Parikh Flexi Cap Direct (122639)' },
  { code: '118989', label: 'HDFC Mid-Cap Opportunities Direct (118989)' },
  { code: '120503', label: 'Axis ELSS Tax Saver Direct (120503)' },
];

export const MutualFundsNavPanel: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MutualFundSearchItem[]>([]);
  const [searching, setSearching] = useState(false);

  const [schemeCode, setSchemeCode] = useState('119551');
  const [details, setDetails] = useState<MutualFundDetails | null>(null);
  const [loadingNav, setLoadingNav] = useState(false);
  const [error, setError] = useState('');

  const loadScheme = async (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    setSchemeCode(clean);
    setLoadingNav(true);
    setError('');
    try {
      const data = await fetchMutualFundNav(clean);
      setDetails(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch Mutual Fund NAV from MFAPI.in.');
    } finally {
      setLoadingNav(false);
    }
  };

  useEffect(() => {
    void loadScheme('119551');
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    if (/^\d{5,7}$/.test(q)) {
      setSearchResults([]);
      void loadScheme(q);
      return;
    }
    setSearching(true);
    setError('');
    try {
      const items = await searchMutualFunds(q);
      setSearchResults(items);
      if (items.length === 0) setError(`No mutual fund schemes matched "${q}".`);
    } catch (err: any) {
      setError(err?.message || 'Search failed on MFAPI.in.');
    } finally {
      setSearching(false);
    }
  };

  const renderSvgChart = (d: MutualFundDetails) => {
    if (d.history.length < 2) return null;
    const vals = d.history.map((h) => h.nav);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const width = 640;
    const height = 160;
    const pad = 12;
    const pts = d.history
      .map((h, i) => {
        const x = pad + (i / (d.history.length - 1)) * (width - pad * 2);
        const y = height - pad - ((h.nav - min) / span) * (height - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    const isUp = d.history[d.history.length - 1].nav >= d.history[0].nav;
    const stroke = isUp ? '#10b981' : '#ef4444';

    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-900/50 p-3">
        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-2">
          <span>Historical NAV Trend (Last {d.history.length} trading days)</span>
          <span className="font-mono">
            Low ₹{min.toFixed(2)} · High ₹{max.toFixed(2)}
          </span>
        </div>
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
          <polyline
            fill="none"
            stroke={stroke}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={pts}
          />
        </svg>
        <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono mt-1">
          <span>{d.history[0].date}</span>
          <span>{d.history[d.history.length - 1].date}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-orange-200/80 dark:border-darkBorder p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Landmark className="w-4 h-4 text-orange-500" />
              Indian Mutual Funds NAV Tracker (MFAPI.in)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Free, keyless live &amp; historical Net Asset Value (NAV) for all AMFI Indian Mutual Fund schemes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadScheme(schemeCode)}
            disabled={loadingNav}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingNav ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search scheme name (e.g., Parag Parikh, SBI Nifty) or enter code (e.g., 119551)..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !searchQuery.trim()}
            className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white text-xs font-bold shrink-0 inline-flex items-center gap-1.5"
          >
            {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Search
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_SCHEMES.map((q) => (
            <button
              key={q.code}
              type="button"
              onClick={() => {
                setSearchResults([]);
                void loadScheme(q.code);
              }}
              className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors ${
                schemeCode === q.code
                  ? 'bg-orange-500 text-white border-orange-500'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-orange-400'
              }`}
            >
              {q.label}
            </button>
          ))}
        </div>

        {searchResults.length > 0 && (
          <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
            {searchResults.map((item) => (
              <button
                key={item.schemeCode}
                type="button"
                onClick={() => {
                  setSearchResults([]);
                  void loadScheme(String(item.schemeCode));
                }}
                className="w-full px-3 py-2 text-left text-xs hover:bg-orange-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
              >
                <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {item.schemeName}
                </span>
                <span className="font-mono text-[11px] text-orange-600 dark:text-orange-400 shrink-0">
                  #{item.schemeCode}
                </span>
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {loadingNav && !details && (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-orange-500" />
          <span>Loading NAV data from MFAPI.in...</span>
        </div>
      )}

      {details && (
        <div className="rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-darkBorder p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-orange-500/10 text-orange-600 dark:text-orange-400">
                  Code: {details.schemeCode}
                </span>
                <span className="text-[11px] font-semibold text-slate-500">{details.fundHouse}</span>
              </div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
                {details.schemeName}
              </h3>
              <p className="text-xs text-slate-500">
                {details.schemeCategory} · {details.schemeType}
              </p>
            </div>

            <div className="text-right">
              <div className="text-[11px] font-semibold text-slate-500">
                Latest NAV ({details.latestDate})
              </div>
              <div className="text-2xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
                ₹{details.latestNav.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {[
              { label: '1-Day Change', val: details.dayChangePct },
              { label: '~1-Month Return', val: details.monthChangePct },
              { label: '~1-Year Return', val: details.yearChangePct },
            ].map((stat) => {
              const pos = stat.val !== null && stat.val >= 0;
              return (
                <div
                  key={stat.label}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70"
                >
                  <div className="text-[11px] font-semibold text-slate-500">{stat.label}</div>
                  <div
                    className={`text-sm sm:text-base font-black tabular-nums mt-0.5 flex items-center gap-1 ${
                      stat.val === null
                        ? 'text-slate-400'
                        : pos
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {stat.val !== null &&
                      (pos ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />)}
                    <span>{stat.val === null ? 'N/A' : `${pos ? '+' : ''}${stat.val}%`}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {renderSvgChart(details)}
        </div>
      )}
    </div>
  );
};
