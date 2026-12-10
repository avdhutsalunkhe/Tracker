import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  Bar,
  BarChart,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { apiUrl } from '../lib/apiBase';
import { generateHighVolumeText, getGeminiApiKey } from '../lib/geminiClient';
import { useToast } from '../context/ToastContext';
import {
  TrendingUp,
  TrendingDown,
  Search,
  RefreshCw,
  Sparkles,
  Loader2,
  BarChart3,
  Activity,
  ShieldAlert,
  Target,
  AlertCircle,
} from 'lucide-react';

interface Candle {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface StockQuoteResponse {
  symbol: string;
  shortName: string;
  currency: string;
  exchangeName: string;
  regularMarketPrice: number;
  previousClose: number;
  dayHigh: number;
  dayLow: number;
  candles: Candle[];
}

interface AiStockAnalysis {
  bias: 'Bullish' | 'Bearish' | 'Sideways';
  confidence: string;
  entryZone: string;
  stopLoss: string;
  target1: string;
  target2: string;
  riskReward: string;
  supports: string[];
  resistances: string[];
  reasoning: string;
  caution: string;
}

const POPULAR_INDIAN_TICKERS = [
  { symbol: '^NSEI', label: 'NIFTY 50' },
  { symbol: '^NSEBANK', label: 'BANK NIFTY' },
  { symbol: 'RELIANCE.NS', label: 'RELIANCE' },
  { symbol: 'TCS.NS', label: 'TCS' },
  { symbol: 'HDFCBANK.NS', label: 'HDFC BANK' },
  { symbol: 'INFY.NS', label: 'INFOSYS' },
  { symbol: 'ICICIBANK.NS', label: 'ICICI BANK' },
  { symbol: 'SBIN.NS', label: 'SBI' },
  { symbol: 'TATAMOTORS.NS', label: 'TATA MOTORS' },
  { symbol: 'ITC.NS', label: 'ITC' },
  { symbol: 'BAJFINANCE.NS', label: 'BAJAJ FIN' },
];

const TIMEFRAMES = [
  { id: '1m', label: '1m (Intraday)', interval: '1m', range: '1d', mode: 'Intraday' as const },
  { id: '5m', label: '5m (Intraday)', interval: '5m', range: '1d', mode: 'Intraday' as const },
  { id: '15m', label: '15m (5D)', interval: '15m', range: '5d', mode: 'Intraday' as const },
  { id: '1h', label: '1h (1M)', interval: '60m', range: '1mo', mode: 'Swing' as const },
  { id: '1d', label: '1D (6M Swing)', interval: '1d', range: '6mo', mode: 'Swing' as const },
];

function computeEma(values: number[], period: number): Array<number | null> {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out: Array<number | null> = [];
  let ema = values[0];
  for (let i = 0; i < values.length; i++) {
    ema = i === 0 ? values[0] : values[i] * k + ema * (1 - k);
    out.push(Number(ema.toFixed(2)));
  }
  return out;
}

function computeRsi(values: number[], period = 14): Array<number | null> {
  if (values.length < period + 1) return values.map(() => null);
  const out: Array<number | null> = new Array(values.length).fill(null);
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));
  }
  return out;
}

function formatInr(n: number): string {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  }).format(n);
}

export const IndianStocksPage: React.FC = () => {
  const { showToast } = useToast();

  const [symbol, setSymbol] = useState('RELIANCE.NS');
  const [searchInput, setSearchInput] = useState('');
  const [tfId, setTfId] = useState('5m');
  const [analysisStyle, setAnalysisStyle] = useState<'Intraday' | 'Swing'>('Intraday');

  const [loadingQuote, setLoadingQuote] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [quote, setQuote] = useState<StockQuoteResponse | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<AiStockAnalysis | null>(null);

  const activeTf = useMemo(() => TIMEFRAMES.find((t) => t.id === tfId) || TIMEFRAMES[1], [tfId]);

  const fetchStock = useCallback(
    async (targetSymbol: string, interval: string, range: string) => {
      setLoadingQuote(true);
      setQuoteError('');
      setAiAnalysis(null);
      try {
        const resp = await fetch(
          apiUrl(
            `/api/stock-quote?symbol=${encodeURIComponent(targetSymbol)}&interval=${encodeURIComponent(
              interval
            )}&range=${encodeURIComponent(range)}`
          )
        );
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data || !Array.isArray(data.candles)) {
          throw new Error(data?.error || `HTTP ${resp.status} — Could not fetch ${targetSymbol}`);
        }
        setQuote(data as StockQuoteResponse);
      } catch (err) {
        setQuoteError((err as Error).message || 'Failed to fetch Indian market data.');
      } finally {
        setLoadingQuote(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchStock(symbol, activeTf.interval, activeTf.range);
  }, [symbol, activeTf.interval, activeTf.range, fetchStock]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchInput.trim().toUpperCase();
    if (!raw) return;
    const normalized =
      raw.startsWith('^') || raw.endsWith('.NS') || raw.endsWith('.BO') ? raw : `${raw}.NS`;
    setSymbol(normalized);
  };

  // Enrich candles with EMA 9, EMA 20, VWAP, RSI(14)
  const chartData = useMemo(() => {
    const candles = quote?.candles || [];
    if (candles.length === 0) return [];
    const closes = candles.map((c) => c.close);
    const ema9 = computeEma(closes, 9);
    const ema20 = computeEma(closes, 20);
    const rsi14 = computeRsi(closes, 14);

    let cumPV = 0;
    let cumVol = 0;

    return candles.map((c, idx) => {
      const typical = (c.high + c.low + c.close) / 3;
      const vol = c.volume || 0;
      cumPV += typical * vol;
      cumVol += vol;
      const vwap = cumVol > 0 ? Number((cumPV / cumVol).toFixed(2)) : c.close;

      const d = new Date(c.ts * 1000);
      const timeLabel =
        activeTf.interval === '1d'
          ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
          : d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });

      return {
        time: timeLabel,
        close: Number(c.close.toFixed(2)),
        open: Number(c.open.toFixed(2)),
        high: Number(c.high.toFixed(2)),
        low: Number(c.low.toFixed(2)),
        volume: vol,
        ema9: ema9[idx],
        ema20: ema20[idx],
        vwap,
        rsi: rsi14[idx],
      };
    });
  }, [quote, activeTf.interval]);

  const latestMetrics = useMemo(() => {
    if (!quote || chartData.length === 0) return null;
    const last = chartData[chartData.length - 1];
    const price = quote.regularMarketPrice || last.close;
    const prev = quote.previousClose || chartData[0].open;
    const change = price - prev;
    const changePct = prev > 0 ? (change / prev) * 100 : 0;
    return {
      price,
      change,
      changePct,
      vwap: last.vwap,
      ema9: last.ema9,
      ema20: last.ema20,
      rsi: last.rsi,
    };
  }, [quote, chartData]);

  const runAiAnalysis = async () => {
    if (!quote || chartData.length === 0 || !latestMetrics) return;
    if (!getGeminiApiKey()) {
      showToast({
        type: 'error',
        title: 'Gemini API Key Required',
        message: 'Add your Gemini key in Settings to run AI Stock Analysis.',
      });
      return;
    }

    setAnalyzing(true);
    try {
      const recentCandles = chartData.slice(-20);
      const recentHigh = Math.max(...recentCandles.map((c) => c.high));
      const recentLow = Math.min(...recentCandles.map((c) => c.low));

      const prompt = `Analyze this Indian NSE/BSE stock for ${analysisStyle} trading:
Symbol: ${quote.symbol} (${quote.shortName})
Timeframe: ${activeTf.label}
Current Price: ₹${latestMetrics.price.toFixed(2)} (${latestMetrics.change >= 0 ? '+' : ''}${latestMetrics.changePct.toFixed(2)}%)
Day High: ₹${quote.dayHigh.toFixed(2)} | Day Low: ₹${quote.dayLow.toFixed(2)}
Recent 20-bar High: ₹${recentHigh.toFixed(2)} | Low: ₹${recentLow.toFixed(2)}
VWAP: ₹${latestMetrics.vwap}
EMA(9): ₹${latestMetrics.ema9 ?? 'N/A'} | EMA(20): ₹${latestMetrics.ema20 ?? 'N/A'}
RSI(14): ${latestMetrics.rsi ?? 'N/A'}

Last 12 candles (time | O | H | L | C | Vol):
${recentCandles
  .slice(-12)
  .map((c) => `${c.time} | ${c.open} | ${c.high} | ${c.low} | ${c.close} | ${c.volume}`)
  .join('\n')}

Return ONLY valid JSON matching:
{
  "bias": "Bullish" | "Bearish" | "Sideways",
  "confidence": "High" | "Medium" | "Low",
  "entryZone": "₹... - ₹...",
  "stopLoss": "₹...",
  "target1": "₹...",
  "target2": "₹...",
  "riskReward": "1:2.0",
  "supports": ["₹...", "₹..."],
  "resistances": ["₹...", "₹..."],
  "reasoning": "Concise technical analysis referencing VWAP, EMA 9/20, RSI, and price action.",
  "caution": "Key invalidation level or risk note."
}`;

      const { text, model } = await generateHighVolumeText(
        'You are an expert Indian NSE/BSE technical analyst. Respond ONLY with strictly valid JSON.',
        prompt
      );

      const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as AiStockAnalysis;
      setAiAnalysis(parsed);
      showToast({
        type: 'success',
        title: 'AI Analysis Ready',
        message: `${analysisStyle} setup generated via ${model}`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'AI Analysis Failed',
        message: (err as Error).message || 'Could not generate stock analysis.',
      });
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-5 pb-12 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-emerald-500" />
            Indian Stock Market &amp; Intraday AI Analysis
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live NSE/BSE charts (VWAP, EMA 9/20, RSI 14, Volume) + Gemini AI Intraday &amp; Swing setups.
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="NSE ticker (e.g. ZOMATO, WIPRO)"
              className="pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder text-xs font-semibold w-56 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
          >
            Load
          </button>
          <button
            type="button"
            onClick={() => fetchStock(symbol, activeTf.interval, activeTf.range)}
            disabled={loadingQuote}
            className="p-2 rounded-xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder hover:bg-slate-50 dark:hover:bg-slate-800"
            title="Refresh quote"
          >
            <RefreshCw className={`w-4 h-4 ${loadingQuote ? 'animate-spin text-indigo-500' : ''}`} />
          </button>
        </form>
      </div>

      {/* Popular Indian Stocks & Indices Watchlist */}
      <div className="flex flex-wrap gap-1.5">
        {POPULAR_INDIAN_TICKERS.map((t) => (
          <button
            key={t.symbol}
            type="button"
            onClick={() => setSymbol(t.symbol)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
              symbol === t.symbol
                ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                : 'bg-white dark:bg-darkCard border-lightBorder dark:border-darkBorder text-slate-700 dark:text-slate-300 hover:border-indigo-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {quoteError && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{quoteError}</span>
        </div>
      )}

      {/* Price Summary & Controls */}
      {quote && latestMetrics && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <div className="col-span-2 p-4 rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500">{quote.symbol}</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                {quote.exchangeName}
              </span>
            </div>
            <div className="text-sm font-bold text-slate-800 dark:text-slate-200 truncate mt-0.5">
              {quote.shortName}
            </div>
            <div className="flex items-baseline gap-2.5 mt-2">
              <span className="text-2xl font-black tabular-nums">
                ₹{formatInr(latestMetrics.price)}
              </span>
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-bold ${
                  latestMetrics.change >= 0 ? 'text-emerald-500' : 'text-rose-500'
                }`}
              >
                {latestMetrics.change >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5" />
                )}
                {latestMetrics.change >= 0 ? '+' : ''}
                {latestMetrics.change.toFixed(2)} ({latestMetrics.changePct.toFixed(2)}%)
              </span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder">
            <div className="text-[11px] text-slate-500 font-semibold">Day High / Low</div>
            <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              H: ₹{formatInr(quote.dayHigh)}
            </div>
            <div className="text-sm font-bold text-rose-600 dark:text-rose-400">
              L: ₹{formatInr(quote.dayLow)}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder">
            <div className="text-[11px] text-slate-500 font-semibold">VWAP</div>
            <div className="text-lg font-black text-indigo-600 dark:text-indigo-400 mt-1 tabular-nums">
              ₹{formatInr(latestMetrics.vwap)}
            </div>
            <div className="text-[10px] text-slate-400">
              {latestMetrics.price >= latestMetrics.vwap ? 'Above VWAP (Bullish)' : 'Below VWAP (Weak)'}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder">
            <div className="text-[11px] text-slate-500 font-semibold">EMA 9 / EMA 20</div>
            <div className="text-xs font-bold mt-1.5 text-sky-500">
              9: ₹{latestMetrics.ema9 ? formatInr(latestMetrics.ema9) : '--'}
            </div>
            <div className="text-xs font-bold text-amber-500">
              20: ₹{latestMetrics.ema20 ? formatInr(latestMetrics.ema20) : '--'}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder">
            <div className="text-[11px] text-slate-500 font-semibold">RSI (14)</div>
            <div
              className={`text-lg font-black mt-1 tabular-nums ${
                (latestMetrics.rsi ?? 50) >= 70
                  ? 'text-rose-500'
                  : (latestMetrics.rsi ?? 50) <= 30
                  ? 'text-emerald-500'
                  : 'text-slate-800 dark:text-slate-100'
              }`}
            >
              {latestMetrics.rsi ?? '--'}
            </div>
            <div className="text-[10px] text-slate-400">
              {(latestMetrics.rsi ?? 50) >= 70
                ? 'Overbought'
                : (latestMetrics.rsi ?? 50) <= 30
                ? 'Oversold'
                : 'Neutral Zone'}
            </div>
          </div>
        </div>
      )}

      {/* Timeframe & AI Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf.id}
              type="button"
              onClick={() => {
                setTfId(tf.id);
                setAnalysisStyle(tf.mode);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                tfId === tf.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-bold">
            {(['Intraday', 'Swing'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setAnalysisStyle(m)}
                className={`px-3 py-1 rounded-lg transition-colors ${
                  analysisStyle === m
                    ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-2xs'
                    : 'text-slate-500'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={runAiAnalysis}
            disabled={analyzing || chartData.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
          >
            {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {analyzing ? 'Analyzing Chart...' : `Run AI ${analysisStyle} Analysis`}
          </button>
        </div>
      </div>

      {/* Main Price + EMA + VWAP Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-indigo-500" />
                Price Action · EMA(9) · EMA(20) · VWAP
              </div>
              <div className="flex items-center gap-3 text-[10px] font-bold">
                <span className="text-indigo-500">● Price</span>
                <span className="text-sky-500">● EMA 9</span>
                <span className="text-amber-500">● EMA 20</span>
                <span className="text-emerald-500">-- VWAP</span>
              </div>
            </div>

            {chartData.length === 0 ? (
              <div className="h-72 flex items-center justify-center text-xs text-slate-400">
                {loadingQuote ? 'Loading NSE/BSE candles...' : 'No chart data available.'}
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData}>
                    <defs>
                      <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#6366f1" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                    <XAxis dataKey="time" tick={{ fontSize: 10 }} minTickGap={24} />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 10 }}
                      tickFormatter={(v) => `₹${v}`}
                      width={60}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid #334155',
                        borderRadius: '10px',
                        fontSize: '11px',
                        color: '#f8fafc',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="close"
                      stroke="#6366f1"
                      strokeWidth={2}
                      fill="url(#priceFill)"
                      name="Price (₹)"
                    />
                    <Line
                      type="monotone"
                      dataKey="ema9"
                      stroke="#0ea5e9"
                      strokeWidth={1.5}
                      dot={false}
                      name="EMA 9"
                    />
                    <Line
                      type="monotone"
                      dataKey="ema20"
                      stroke="#f59e0b"
                      strokeWidth={1.5}
                      dot={false}
                      name="EMA 20"
                    />
                    <Line
                      type="monotone"
                      dataKey="vwap"
                      stroke="#10b981"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      dot={false}
                      name="VWAP"
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Volume + RSI Subcharts */}
          {chartData.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-4">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">
                  Volume
                </div>
                <div className="h-32 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <XAxis dataKey="time" hide />
                      <YAxis hide />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid #334155',
                          borderRadius: '8px',
                          fontSize: '11px',
                          color: '#f8fafc',
                        }}
                      />
                      <Bar dataKey="volume" fill="#6366f1" radius={[2, 2, 0, 0]} name="Volume" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-4">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-amber-500" />
                  RSI (14)
                </div>
                <div className="h-32 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartData}>
                      <XAxis dataKey="time" hide />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} width={28} />
                      <ReferenceLine y={70} stroke="#ef4444" strokeDasharray="3 3" />
                      <ReferenceLine y={30} stroke="#10b981" strokeDasharray="3 3" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid #334155',
                          borderRadius: '8px',
                          fontSize: '11px',
                          color: '#f8fafc',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="rsi"
                        stroke="#f59e0b"
                        strokeWidth={1.8}
                        dot={false}
                        name="RSI 14"
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* AI Analysis Panel */}
        <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-4 sm:p-5 space-y-4 h-fit">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Target className="w-4 h-4 text-indigo-500" />
              AI {analysisStyle} Setup
            </h2>
            {aiAnalysis && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  aiAnalysis.bias === 'Bullish'
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : aiAnalysis.bias === 'Bearish'
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                }`}
              >
                {aiAnalysis.bias} ({aiAnalysis.confidence})
              </span>
            )}
          </div>

          {!aiAnalysis ? (
            <div className="py-10 text-center space-y-3">
              <Sparkles className="w-8 h-8 text-indigo-400 mx-auto" />
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Click <strong>Run AI {analysisStyle} Analysis</strong> to evaluate live candles, VWAP,
                EMA 9/20 crossover, and RSI(14) for key levels and setups.
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Entry Zone</div>
                  <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {aiAnalysis.entryZone}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
                  <div className="text-[10px] text-rose-600 dark:text-rose-400 font-bold uppercase">
                    Stop Loss
                  </div>
                  <div className="font-bold text-rose-700 dark:text-rose-300 mt-0.5">
                    {aiAnalysis.stopLoss}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase">
                    Target 1 / 2
                  </div>
                  <div className="font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                    {aiAnalysis.target1} · {aiAnalysis.target2}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
                  <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold uppercase">
                    Risk : Reward
                  </div>
                  <div className="font-bold text-indigo-700 dark:text-indigo-300 mt-0.5">
                    {aiAnalysis.riskReward}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50">
                  <div className="text-[10px] font-bold text-emerald-600 uppercase mb-1">Supports</div>
                  <div className="font-mono font-semibold">{aiAnalysis.supports.join(' · ')}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50">
                  <div className="text-[10px] font-bold text-rose-500 uppercase mb-1">Resistances</div>
                  <div className="font-mono font-semibold">{aiAnalysis.resistances.join(' · ')}</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="text-[10px] font-bold text-slate-500 uppercase">Technical Reasoning</div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{aiAnalysis.reasoning}</p>
              </div>

              <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{aiAnalysis.caution}</span>
              </div>
            </div>
          )}

          <p className="text-[10px] text-slate-400 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800">
            Disclaimer: Educational &amp; technical research tool only. Not SEBI-registered financial advice.
          </p>
        </div>
      </div>
    </div>
  );
};
