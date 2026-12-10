import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Bar,
  BarChart,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { CandlestickChart } from '../components/stocks/CandlestickChart';
import { apiUrl } from '../lib/apiBase';
import { generateHighVolumeText, getGeminiApiKey } from '../lib/geminiClient';
import { connectLiveStockAdvisor, LiveStockAdvisorController } from '../lib/geminiLive';
import { useToast } from '../context/ToastContext';
import {
  TrendingUp,
  TrendingDown,
  Search,
  RefreshCw,
  Sparkles,
  Loader2,
  Activity,
  ShieldAlert,
  Target,
  AlertCircle,
  Radio,
  Database,
  Trash2,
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

interface SavedTradingRecord extends AiStockAnalysis {
  id: string;
  symbol: string;
  shortName: string;
  tradeDate: string;
  analysisStyle: string;
  timeframe: string;
  price: number;
  dayHigh: number;
  dayLow: number;
  vwap: number;
  rsi: number | null;
  createdAt: string;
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
  { symbol: 'BHARTIARTL.NS', label: 'AIRTEL' },
  { symbol: 'MARUTI.NS', label: 'MARUTI' },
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
  const [analysisStyle, setAnalysisStyle] = useState<'Intraday' | 'Swing' | 'Full Day'>('Intraday');

  const [loadingQuote, setLoadingQuote] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [quote, setQuote] = useState<StockQuoteResponse | null>(null);
  const [isLive, setIsLive] = useState(true);
  const [liveIntervalMs, setLiveIntervalMs] = useState<300 | 1000 | 3000>(300);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [lastLatencyMs, setLastLatencyMs] = useState<number>(0);
  const inFlightFetchRef = useRef(false);

  // Persistent Unlimited Gemini 3.8 Live WebSocket Stock Advisor
  const [liveAiStatus, setLiveAiStatus] = useState<'idle' | 'connecting' | 'connected' | 'closed' | 'error'>('idle');
  const [liveAiVerdict, setLiveAiVerdict] = useState('');
  const liveAiCtrlRef = useRef<LiveStockAdvisorController | null>(null);
  const lastAiTickSentAtRef = useRef<number>(0);

  const [analyzing, setAnalyzing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<AiStockAnalysis | null>(null);

  // MongoDB Atlas Trading Journal (stores trading data only via .env MONGODB_URI)
  const [journalItems, setJournalItems] = useState<SavedTradingRecord[]>([]);
  const [loadingJournal, setLoadingJournal] = useState(false);
  const [savingMongo, setSavingMongo] = useState(false);
  const [mongoNotice, setMongoNotice] = useState('');

  const activeTf = useMemo(() => TIMEFRAMES.find((t) => t.id === tfId) || TIMEFRAMES[1], [tfId]);

  const fetchStock = useCallback(
    async (targetSymbol: string, interval: string, range: string, silent = false) => {
      if (silent && inFlightFetchRef.current) return;
      inFlightFetchRef.current = true;
      const t0 = performance.now();
      if (!silent) {
        setLoadingQuote(true);
        setQuoteError('');
        setAiAnalysis(null);
      }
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
        setLastLatencyMs(Math.round(performance.now() - t0));
        setLastUpdated(
          new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          })
        );
      } catch (err) {
        if (!silent) {
          setQuoteError((err as Error).message || 'Failed to fetch Indian market data.');
        }
      } finally {
        inFlightFetchRef.current = false;
        if (!silent) setLoadingQuote(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchStock(symbol, activeTf.interval, activeTf.range, false);
  }, [symbol, activeTf.interval, activeTf.range, fetchStock]);

  // Real-time polling (default 0.3s / 300ms with in-flight guard)
  useEffect(() => {
    if (!isLive) return;
    const id = window.setInterval(() => {
      fetchStock(symbol, activeTf.interval, activeTf.range, true);
    }, liveIntervalMs);
    return () => window.clearInterval(id);
  }, [isLive, liveIntervalMs, symbol, activeTf.interval, activeTf.range, fetchStock]);

  const loadMongoJournal = useCallback(async () => {
    setLoadingJournal(true);
    setMongoNotice('');
    try {
      const resp = await fetch(apiUrl('/api/stock-journal?limit=25'));
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setMongoNotice(data?.error || 'MongoDB Atlas not configured yet.');
        return;
      }
      setJournalItems(Array.isArray(data?.items) ? data.items : []);
    } catch {
      setMongoNotice('Could not reach /api/stock-journal.');
    } finally {
      setLoadingJournal(false);
    }
  }, []);

  useEffect(() => {
    loadMongoJournal();
  }, [loadMongoJournal]);

  const handleSaveToMongo = async () => {
    if (!quote || !latestMetrics || !activeAnalysis) return;
    setSavingMongo(true);
    setMongoNotice('');
    try {
      const resp = await fetch(apiUrl('/api/stock-journal'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: quote.symbol,
          shortName: quote.shortName,
          tradeDate: new Date().toISOString().split('T')[0],
          analysisStyle,
          timeframe: activeTf.label,
          price: latestMetrics.price,
          dayHigh: quote.dayHigh,
          dayLow: quote.dayLow,
          vwap: latestMetrics.vwap,
          rsi: latestMetrics.rsi,
          ...activeAnalysis,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || `HTTP ${resp.status}`);
      }
      showToast({
        type: 'success',
        title: 'Saved to MongoDB Atlas',
        message: `${quote.symbol} (${analysisStyle}) stored in trading_analyses.`,
      });
      await loadMongoJournal();
    } catch (err) {
      const msg = (err as Error).message || 'MongoDB save failed.';
      setMongoNotice(msg);
      showToast({ type: 'error', title: 'MongoDB Save Failed', message: msg });
    } finally {
      setSavingMongo(false);
    }
  };

  const handleDeleteMongoRecord = async (id: string) => {
    try {
      const resp = await fetch(apiUrl(`/api/stock-journal?id=${encodeURIComponent(id)}`), {
        method: 'DELETE',
      });
      if (resp.ok) {
        setJournalItems((prev) => prev.filter((item) => item.id !== id));
      }
    } catch {
      // ignore
    }
  };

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
        ts: c.ts,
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

  // Zero-latency (<1ms) real-time technical signal computed on every live tick
  const instantSignal = useMemo<AiStockAnalysis | null>(() => {
    if (!quote || !latestMetrics || chartData.length === 0) return null;
    const { price, vwap, ema9, ema20, rsi } = latestMetrics;
    const high = quote.dayHigh || price;
    const low = quote.dayLow || price;
    const pivot = (high + low + price) / 3;
    const r1 = 2 * pivot - low;
    const r2 = pivot + (high - low);
    const s1 = 2 * pivot - high;
    const s2 = pivot - (high - low);

    let score = 0;
    if (price > vwap) score += 1;
    else if (price < vwap) score -= 1;
    if (ema9 != null && ema20 != null) {
      if (ema9 > ema20) score += 1;
      else if (ema9 < ema20) score -= 1;
    }
    if (rsi != null) {
      if (rsi >= 55 && rsi < 72) score += 1;
      else if (rsi <= 45 && rsi > 28) score -= 1;
    }

    const bias: 'Bullish' | 'Bearish' | 'Sideways' =
      score >= 2 ? 'Bullish' : score <= -2 ? 'Bearish' : 'Sideways';

    const atrProxy = Math.max((high - low) * 0.25, price * 0.004);
    const entry = price;
    const sl = bias === 'Bearish' ? entry + atrProxy : entry - atrProxy;
    const t1 = bias === 'Bearish' ? entry - atrProxy * 1.5 : entry + atrProxy * 1.5;
    const t2 = bias === 'Bearish' ? entry - atrProxy * 2.5 : entry + atrProxy * 2.5;

    return {
      bias,
      confidence: Math.abs(score) >= 3 ? 'High' : Math.abs(score) === 2 ? 'Medium' : 'Low',
      entryZone: `₹${(entry - atrProxy * 0.15).toFixed(2)} - ₹${(entry + atrProxy * 0.15).toFixed(2)}`,
      stopLoss: `₹${sl.toFixed(2)}`,
      target1: `₹${t1.toFixed(2)}`,
      target2: `₹${t2.toFixed(2)}`,
      riskReward: '1:2.0',
      supports: [`₹${s1.toFixed(2)}`, `₹${s2.toFixed(2)}`],
      resistances: [`₹${r1.toFixed(2)}`, `₹${r2.toFixed(2)}`],
      reasoning: `Live VWAP (₹${vwap.toFixed(2)}) ${
        price >= vwap ? 'supportive (price above VWAP)' : 'overhead resistance (price below VWAP)'
      }, EMA9/20 ${
        ema9 != null && ema20 != null
          ? ema9 >= ema20
            ? 'bullish alignment'
            : 'bearish alignment'
          : 'forming'
      }, RSI(14) at ${rsi ?? '--'}.`,
      caution:
        bias === 'Bullish'
          ? `Bullish setup invalidates below ₹${sl.toFixed(2)} / VWAP.`
          : bias === 'Bearish'
          ? `Bearish setup invalidates above ₹${sl.toFixed(2)} / VWAP.`
          : 'Mixed momentum — wait for breakout above R1 or breakdown below S1.',
    };
  }, [quote, latestMetrics, chartData.length]);

  const activeAnalysis = aiAnalysis || instantSignal;

  const tradeAction: 'BUY' | 'SELL' | 'HOLD' = useMemo(() => {
    if (liveAiVerdict) {
      const upper = liveAiVerdict.trim().toUpperCase();
      if (upper.startsWith('BUY')) return 'BUY';
      if (upper.startsWith('SELL')) return 'SELL';
      if (upper.startsWith('HOLD')) return 'HOLD';
    }
    if (!activeAnalysis) return 'HOLD';
    if (activeAnalysis.bias === 'Bullish') return 'BUY';
    if (activeAnalysis.bias === 'Bearish') return 'SELL';
    return 'HOLD';
  }, [liveAiVerdict, activeAnalysis]);

  const toggleLiveAiStream = async () => {
    if (liveAiStatus === 'connected' || liveAiStatus === 'connecting') {
      liveAiCtrlRef.current?.disconnect();
      liveAiCtrlRef.current = null;
      setLiveAiStatus('closed');
      return;
    }
    if (!getGeminiApiKey()) {
      showToast({
        type: 'error',
        title: 'Gemini API Key Required',
        message: 'Add your Gemini key in Settings for Live Unlimited AI Stream.',
      });
      return;
    }
    setLiveAiVerdict('');
    let buffer = '';
    try {
      const ctrl = await connectLiveStockAdvisor({
        symbol,
        style: analysisStyle,
        onStatus: (s, detail) => {
          setLiveAiStatus(s);
          if (s === 'error' && detail) {
            showToast({ type: 'error', title: 'Live AI Error', message: detail });
          }
        },
        onVerdictChunk: (chunk, done) => {
          buffer += chunk;
          setLiveAiVerdict(buffer.trim());
          if (done) buffer = '';
        },
      });
      liveAiCtrlRef.current = ctrl;
    } catch (err) {
      setLiveAiStatus('error');
      showToast({ type: 'error', title: 'Live AI Connect Failed', message: (err as Error).message });
    }
  };

  // Push live tick to already-open Gemini 3.8 Live WebSocket when connected
  useEffect(() => {
    if (liveAiStatus !== 'connected' || !liveAiCtrlRef.current || !latestMetrics || !quote) return;
    const now = Date.now();
    if (now - lastAiTickSentAtRef.current < 1500) return;
    lastAiTickSentAtRef.current = now;
    liveAiCtrlRef.current.sendTick(
      `${quote.symbol} ₹${latestMetrics.price.toFixed(2)} (${latestMetrics.changePct.toFixed(2)}%) | VWAP ₹${latestMetrics.vwap.toFixed(2)} | EMA9 ${latestMetrics.ema9 ?? '--'} | EMA20 ${latestMetrics.ema20 ?? '--'} | RSI ${latestMetrics.rsi ?? '--'}`
    );
  }, [liveAiStatus, latestMetrics, quote]);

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
          <div className="inline-flex items-center rounded-xl border border-lightBorder dark:border-darkBorder bg-white dark:bg-darkCard overflow-hidden">
            <button
              type="button"
              onClick={() => setIsLive((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold transition-colors ${
                isLive
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500'
              }`}
              title="Toggle live real-time updates"
            >
              <Radio className={`w-3.5 h-3.5 ${isLive ? 'animate-pulse' : ''}`} />
              {isLive ? `LIVE ${liveIntervalMs === 300 ? '0.3s' : `${liveIntervalMs / 1000}s`}` : 'PAUSED'}
            </button>
            <select
              value={liveIntervalMs}
              onChange={(e) => setLiveIntervalMs(Number(e.target.value) as 300 | 1000 | 3000)}
              className="bg-transparent border-l border-lightBorder dark:border-darkBorder px-2 py-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 focus:outline-none"
              title="Refresh speed"
            >
              <option value={300}>0.3s</option>
              <option value={1000}>1s</option>
              <option value={3000}>3s</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => fetchStock(symbol, activeTf.interval, activeTf.range, false)}
            disabled={loadingQuote}
            className="p-2 rounded-xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder hover:bg-slate-50 dark:hover:bg-slate-800"
            title="Refresh quote now"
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
            {(['Intraday', 'Swing', 'Full Day'] as const).map((m) => (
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

      {/* Main Detailed Candlestick Chart + Subcharts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          {chartData.length === 0 ? (
            <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-4 h-[440px] flex items-center justify-center text-xs text-slate-400">
              {loadingQuote ? 'Loading NSE/BSE candlestick data...' : 'No chart data available.'}
            </div>
          ) : (
            <CandlestickChart
              bars={chartData}
              symbol={quote?.symbol || symbol}
              isIntraday={activeTf.interval !== '1d'}
            />
          )}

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

        {/* Real-Time Signal & AI Analysis Panel */}
        <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-4 sm:p-5 space-y-4 h-fit">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Target className="w-4 h-4 text-indigo-500" />
                {aiAnalysis ? `AI ${analysisStyle} Setup` : `Live ${analysisStyle} Signal`}
              </h2>
              {lastUpdated && (
                <div className="text-[10px] text-slate-400">
                  {liveAiStatus === 'connected' ? 'Gemini 3.8 Live (Unlimited)' : aiAnalysis ? 'Gemini AI' : 'Instant <1ms Engine'} · {lastUpdated} ({lastLatencyMs}ms)
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleLiveAiStream}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                  liveAiStatus === 'connected'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                    : 'border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-300'
                }`}
                title="Connect Gemini 3.8 Live Unlimited WebSocket"
              >
                {liveAiStatus === 'connecting'
                  ? 'Connecting...'
                  : liveAiStatus === 'connected'
                  ? 'Live AI ON'
                  : 'Live AI (Unlimited)'}
              </button>
            </div>
          </div>

          {/* Prominent Real-Time BUY / SELL / HOLD Banner */}
          {activeAnalysis && (
            <div
              className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${
                tradeAction === 'BUY'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                  : tradeAction === 'SELL'
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
              }`}
            >
              <div>
                <div className="text-[10px] font-bold uppercase opacity-80">Real-Time Action</div>
                <div className="text-xl font-black tracking-wide">{tradeAction}</div>
              </div>
              <div className="text-right">
                <div className="text-xs font-bold">
                  {activeAnalysis.bias} ({activeAnalysis.confidence})
                </div>
                {liveAiVerdict && (
                  <div className="text-[10px] opacity-90 max-w-[180px] truncate">
                    {liveAiVerdict}
                  </div>
                )}
              </div>
            </div>
          )}

          {!activeAnalysis ? (
            <div className="py-10 text-center space-y-3">
              <Sparkles className="w-8 h-8 text-indigo-400 mx-auto" />
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Loading live market signals...
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Entry Zone</div>
                  <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {activeAnalysis.entryZone}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
                  <div className="text-[10px] text-rose-600 dark:text-rose-400 font-bold uppercase">
                    Stop Loss
                  </div>
                  <div className="font-bold text-rose-700 dark:text-rose-300 mt-0.5">
                    {activeAnalysis.stopLoss}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase">
                    Target 1 / 2
                  </div>
                  <div className="font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                    {activeAnalysis.target1} · {activeAnalysis.target2}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
                  <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold uppercase">
                    Risk : Reward
                  </div>
                  <div className="font-bold text-indigo-700 dark:text-indigo-300 mt-0.5">
                    {activeAnalysis.riskReward}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50">
                  <div className="text-[10px] font-bold text-emerald-600 uppercase mb-1">Supports</div>
                  <div className="font-mono font-semibold">{activeAnalysis.supports.join(' · ')}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50">
                  <div className="text-[10px] font-bold text-rose-500 uppercase mb-1">Resistances</div>
                  <div className="font-mono font-semibold">{activeAnalysis.resistances.join(' · ')}</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="text-[10px] font-bold text-slate-500 uppercase">Technical Reasoning</div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{activeAnalysis.reasoning}</p>
              </div>

              <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{activeAnalysis.caution}</span>
              </div>

              <button
                type="button"
                onClick={handleSaveToMongo}
                disabled={savingMongo}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-xs"
              >
                {savingMongo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Database className="w-3.5 h-3.5" />
                )}
                {savingMongo ? 'Saving to MongoDB Atlas...' : 'Save Trading Analysis to MongoDB'}
              </button>
            </div>
          )}

          <p className="text-[10px] text-slate-400 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800">
            Disclaimer: Educational &amp; technical research tool only. Not SEBI-registered financial advice.
          </p>
        </div>
      </div>

      {/* MongoDB Atlas Trading Journal (Trading Data Only) */}
      <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-500" />
              MongoDB Atlas Trading History ({journalItems.length})
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Stores only trading &amp; full-day market analyses via server `.env` (`MONGODB_URI`).
            </p>
          </div>
          <button
            type="button"
            onClick={loadMongoJournal}
            disabled={loadingJournal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingJournal ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {mongoNotice && (
          <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
            {mongoNotice}
          </div>
        )}

        {journalItems.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            No trading analyses saved in MongoDB Atlas yet. Click &ldquo;Save Trading Analysis to MongoDB&rdquo; above.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {journalItems.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-slate-900 dark:text-slate-100">
                      {item.symbol} · ₹{item.price.toFixed(2)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {item.tradeDate} · {item.analysisStyle} · {item.timeframe}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        item.bias === 'Bullish'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : item.bias === 'Bearish'
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {item.bias}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteMongoRecord(item.id)}
                      className="p-1 text-slate-400 hover:text-rose-500"
                      title="Delete record"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                  Entry: {item.entryZone} | SL: {item.stopLoss} | T1: {item.target1}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                  {item.reasoning}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
