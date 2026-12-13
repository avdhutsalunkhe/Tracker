import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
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
import {
  ProCandlestickChart,
  PriceScaleType,
  CompareOverlayData,
} from '../components/stocks/ProCandlestickChart';
import { AiFutureTrendPanel } from '../components/stocks/AiFutureTrendPanel';
import {
  DrawingToolbar,
  DrawingToolId,
  ChartDrawing,
  MagnetMode,
} from '../components/stocks/DrawingToolbar';
import {
  TerminalRightSidebar,
  RightWidgetTab,
  PriceAlert,
  PaperOrder,
} from '../components/stocks/TerminalRightSidebar';
import { LongTermHoldPanel } from '../components/stocks/LongTermHoldPanel';
import { LiveMarketDashboard } from '../components/stocks/LiveMarketDashboard';
import { AutomationHubCard } from '../components/stocks/AutomationHubCard';
import {
  Candle,
  ChartStyleType,
  IndicatorConfig,
  DEFAULT_INDICATORS,
  calcEma,
  calcVwap,
  calcRsi,
  calcMacd,
} from '../lib/stockIndicators';
import {
  evaluateIntradayStrategies,
  StrategyEngineOutput,
} from '../lib/intradayStrategyEngine';
import { apiUrl } from '../lib/apiBase';
import { generateHighVolumeText, getGeminiApiKey } from '../lib/geminiClient';
import { connectLiveStockAdvisor, LiveStockAdvisorController } from '../lib/geminiLive';
import { useToast } from '../context/ToastContext';
import {
  TrendingUp,
  Search,
  RefreshCw,
  Sparkles,
  Loader2,
  Activity,
  AlertCircle,
  Radio,
  Database,
  Trash2,
  Sliders,
  LayoutGrid,
  Play,
  Pause,
  SkipForward,
  Rewind,
  Share2,
  Plus,
  X,
} from 'lucide-react';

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
  strategyName?: string;
  subStrategy?: string;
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
  { symbol: '^NSEI', label: 'NIFTY 50', tagColor: '#6366f1' },
  { symbol: '^NSEBANK', label: 'BANK NIFTY', tagColor: '#0ea5e9' },
  { symbol: 'RELIANCE.NS', label: 'RELIANCE', tagColor: '#10b981' },
  { symbol: 'TCS.NS', label: 'TCS', tagColor: '#8b5cf6' },
  { symbol: 'HDFCBANK.NS', label: 'HDFC BANK', tagColor: '#f59e0b' },
  { symbol: 'INFY.NS', label: 'INFOSYS', tagColor: '#06b6d4' },
  { symbol: 'ICICIBANK.NS', label: 'ICICI BANK', tagColor: '#ec4899' },
  { symbol: 'SBIN.NS', label: 'SBI', tagColor: '#3b82f6' },
  { symbol: 'BHARTIARTL.NS', label: 'AIRTEL', tagColor: '#ef4444' },
  { symbol: 'MARUTI.NS', label: 'MARUTI', tagColor: '#14b8a6' },
  { symbol: 'ITC.NS', label: 'ITC', tagColor: '#84cc16' },
];

const TIMEFRAMES = [
  { id: '1m', label: '1m', interval: '1m', range: '1d', mode: 'Intraday' as const },
  { id: '5m', label: '5m', interval: '5m', range: '1d', mode: 'Intraday' as const },
  { id: '15m', label: '15m', interval: '15m', range: '5d', mode: 'Intraday' as const },
  { id: '30m', label: '30m', interval: '30m', range: '5d', mode: 'Intraday' as const },
  { id: '1h', label: '1h', interval: '60m', range: '1mo', mode: 'Swing' as const },
  { id: '1d', label: '1D', interval: '1d', range: '6mo', mode: 'Swing' as const },
  { id: '1wk', label: '1W', interval: '1wk', range: '1y', mode: 'Full Day' as const },
];

const CHART_STYLES: Array<{ id: ChartStyleType; label: string }> = [
  { id: 'candles', label: 'Candles' },
  { id: 'hollow', label: 'Hollow Candles' },
  { id: 'bars', label: 'Bars (OHLC)' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
  { id: 'baseline', label: 'Baseline' },
  { id: 'heikin_ashi', label: 'Heikin Ashi' },
  { id: 'renko', label: 'Renko' },
  { id: 'line_break', label: 'Line Break' },
  { id: 'kagi', label: 'Kagi' },
  { id: 'pnf', label: 'Point & Figure' },
];

const TEMPLATES_KEY = 'avdhut_stock_indicator_templates_v1';
const FAVORITES_KEY = 'avdhut_stock_fav_tools_v1';
const UI_STATE_CACHE_KEY = 'avdhut_stock_ui_state_v1';

export const IndianStocksPage: React.FC = () => {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [symbol, setSymbol] = useState(() => searchParams.get('symbol') || 'RELIANCE.NS');
  const [searchInput, setSearchInput] = useState('');
  const [tfId, setTfId] = useState(() => searchParams.get('tf') || '5m');
  const [dataSource, setDataSource] = useState<'live' | 'mongodb'>('live');
  const todayIstDate = useMemo(
    () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
    []
  );
  const [selectedChartDate, setSelectedChartDate] = useState<string>(todayIstDate);
  const [onlySelectedDate, setOnlySelectedDate] = useState<boolean>(true);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [stocksViewMode, setStocksViewMode] = useState<'terminal' | 'longterm' | 'dashboard'>('terminal');
  const [forecastTrigger, setForecastTrigger] = useState(0);
  const [analysisStyle, setAnalysisStyle] = useState<'Intraday' | 'Swing' | 'Full Day'>('Intraday');

  // Chart Style, Indicators, Scales, Timezone, Multi-Chart Layout
  const [chartStyle, setChartStyle] = useState<ChartStyleType>('candles');
  const [indicators, setIndicators] = useState<IndicatorConfig>(DEFAULT_INDICATORS);
  const [showIndMenu, setShowIndMenu] = useState(false);
  const [priceScaleMode, setPriceScaleMode] = useState<PriceScaleType>('normal');
  const [invertScale, setInvertScale] = useState(false);
  const [timezone, setTimezone] = useState<'Asia/Kolkata' | 'UTC' | 'America/New_York'>('Asia/Kolkata');
  const [layoutCount, setLayoutCount] = useState<1 | 2 | 4 | 8>(1);
  const [multiSymbols, setMultiSymbols] = useState<string[]>([
    'RELIANCE.NS',
    '^NSEI',
    '^NSEBANK',
    'TCS.NS',
    'HDFCBANK.NS',
    'INFY.NS',
    'ICICIBANK.NS',
    'SBIN.NS',
  ]);
  const [multiQuotes, setMultiQuotes] = useState<Record<string, StockQuoteResponse>>({});

  // Compare Overlays
  const [compareInput, setCompareInput] = useState('');
  const [showCompareBox, setShowCompareBox] = useState(false);
  const [compareOverlays, setCompareOverlays] = useState<CompareOverlayData[]>([]);

  // Indicator Templates
  const [templates, setTemplates] = useState<Array<{ name: string; config: IndicatorConfig }>>(() => {
    try {
      const raw = localStorage.getItem(TEMPLATES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Bar Replay
  const [replayActive, setReplayActive] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);

  // Left Drawing Toolbar State
  const [activeTool, setActiveTool] = useState<DrawingToolId>('cursor');
  const [magnetMode, setMagnetMode] = useState<MagnetMode>('off');
  const [stayInDrawingMode, setStayInDrawingMode] = useState(false);
  const [lockAllDrawings, setLockAllDrawings] = useState(false);
  const [hideAllDrawings, setHideAllDrawings] = useState(false);
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [favoriteTools, setFavoriteTools] = useState<DrawingToolId[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY);
      return raw ? JSON.parse(raw) : ['trendline', 'fib_retracement', 'long_pos', 'measure'];
    } catch {
      return ['trendline', 'fib_retracement', 'long_pos', 'measure'];
    }
  });
  const [showFavoritesBar, setShowFavoritesBar] = useState(true);

  // Right Sidebar Widgets
  const [rightTab, setRightTab] = useState<RightWidgetTab>('ai');
  const [crosshairBar, setCrosshairBar] = useState<Candle | null>(null);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [orders, setOrders] = useState<PaperOrder[]>([]);

  // Live Feed & Latency
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [quote, setQuote] = useState<StockQuoteResponse | null>(null);
  const [isLive, setIsLive] = useState(true);
  const [liveIntervalMs, setLiveIntervalMs] = useState<300 | 1000 | 3000>(300);
  const [lastUpdated, setLastUpdated] = useState('');
  const [lastLatencyMs, setLastLatencyMs] = useState(0);
  const inFlightFetchRef = useRef(false);

  // AI & Live Gemini 3.8
  const [analyzing, setAnalyzing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<AiStockAnalysis | null>(null);
  const [liveAiStatus, setLiveAiStatus] = useState<'idle' | 'connecting' | 'connected' | 'closed' | 'error'>('idle');
  const [liveAiVerdict, setLiveAiVerdict] = useState('');
  const liveAiCtrlRef = useRef<LiveStockAdvisorController | null>(null);
  const lastAiTickSentAtRef = useRef(0);

  // MongoDB Atlas Trading Journal
  const [journalItems, setJournalItems] = useState<SavedTradingRecord[]>([]);
  const [loadingJournal, setLoadingJournal] = useState(false);
  const [savingMongo, setSavingMongo] = useState(false);
  const [mongoNotice, setMongoNotice] = useState('');
  const [mongoUiStatus, setMongoUiStatus] = useState<'syncing' | 'synced' | 'error'>('syncing');

  const activeTf = useMemo(() => TIMEFRAMES.find((t) => t.id === tfId) || TIMEFRAMES[1], [tfId]);

  // Alt+I shortcut for Invert Scale
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setInvertScale((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const lastLatencyMsRef = useRef<number>(0);
  const lastCandleSyncRef = useRef<number>(0);

  const syncCandlesToMongo = useCallback((q: StockQuoteResponse, interval: string, force = false) => {
    const now = Date.now();
    if (!force && now - lastCandleSyncRef.current < 15000) return;
    lastCandleSyncRef.current = now;
    fetch(apiUrl('/api/stock-journal?mode=candles'), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quote: q, interval }),
    }).catch(() => {});
  }, []);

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
        if (dataSource === 'mongodb' || selectedChartDate !== todayIstDate) {
          const dateParam = onlySelectedDate && selectedChartDate ? `&date=${encodeURIComponent(selectedChartDate)}` : '';
          const resp = await fetch(
            apiUrl(
              `/api/stock-journal?mode=candles&symbol=${encodeURIComponent(
                targetSymbol
              )}&interval=${encodeURIComponent(interval)}${dateParam}`
            )
          );
          const data = await resp.json().catch(() => null);
          if (Array.isArray(data?.availableDates)) setAvailableDates(data.availableDates);
          if ((!resp.ok || !data?.quote?.candles?.length) && Array.isArray(data?.availableDates) && data.availableDates.length > 0) {
            const latestDate = data.availableDates[data.availableDates.length - 1];
            if (latestDate && latestDate !== selectedChartDate) {
              setSelectedChartDate(latestDate);
              return;
            }
          }
          if (!resp.ok || !data?.quote?.candles?.length) {
            throw new Error(
              data?.error || `No stored MongoDB candles for ${targetSymbol} on ${selectedChartDate} (${interval}).`
            );
          }
          setQuote(data.quote as StockQuoteResponse);
          setLastLatencyMs(Math.round(performance.now() - t0));
          setLastUpdated(
            data.updatedAt
              ? new Date(data.updatedAt).toLocaleTimeString('en-IN', { hour12: false })
              : 'MongoDB'
          );
          return;
        }

        const resp = await fetch(
          apiUrl(
            `/api/stock-quote?symbol=${encodeURIComponent(targetSymbol)}&interval=${encodeURIComponent(
              interval
            )}&range=${encodeURIComponent(range)}&_t=${Date.now()}`
          ),
          { cache: 'no-store' }
        );
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data || !Array.isArray(data.candles)) {
          // Automatic fallback to MongoDB stored chart if Live API fails/rate-limits
          const fb = await fetch(
            apiUrl(
              `/api/stock-journal?mode=candles&symbol=${encodeURIComponent(
                targetSymbol
              )}&interval=${encodeURIComponent(interval)}`
            )
          ).then((r) => (r.ok ? r.json() : null)).catch(() => null);
          if (fb?.quote?.candles?.length) {
            setQuote(fb.quote as StockQuoteResponse);
            if (!silent) {
              setQuoteError('Live API unavailable — showing stored MongoDB chart history.');
            }
            return;
          }
          throw new Error(data?.error || `HTTP ${resp.status} — Could not fetch ${targetSymbol}`);
        }
        setQuote(data as StockQuoteResponse);
        setMultiQuotes((prev) => ({ ...prev, [targetSymbol]: data as StockQuoteResponse }));
        syncCandlesToMongo(data as StockQuoteResponse, interval, !silent);
        lastLatencyMsRef.current = Math.round(performance.now() - t0);
        setLastLatencyMs(lastLatencyMsRef.current);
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
    [dataSource, syncCandlesToMongo]
  );

  useEffect(() => {
    fetchStock(symbol, activeTf.interval, activeTf.range, false);
  }, [symbol, activeTf.interval, activeTf.range, fetchStock]);

  // Fetch extra panes when Multi-Chart Layout > 1
  useEffect(() => {
    if (layoutCount === 1) return;
    const needed = multiSymbols.slice(0, layoutCount);
    needed.forEach((sym) => {
      if (!multiQuotes[sym]) {
        fetch(
          apiUrl(
            `/api/stock-quote?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(
              activeTf.interval
            )}&range=${encodeURIComponent(activeTf.range)}`
          )
        )
          .then((r) => r.json())
          .then((d) => {
            if (d?.candles) setMultiQuotes((prev) => ({ ...prev, [sym]: d }));
          })
          .catch(() => {});
      }
    });
  }, [layoutCount, multiSymbols, activeTf.interval, activeTf.range, multiQuotes]);

  // Real-time polling (0.3s / 1s / 3s) — disabled when viewing stored MongoDB History
  useEffect(() => {
    if (!isLive || replayActive || dataSource === 'mongodb') return;
    const id = window.setInterval(() => {
      fetchStock(symbol, activeTf.interval, activeTf.range, true);
    }, liveIntervalMs);
    return () => window.clearInterval(id);
  }, [isLive, replayActive, dataSource, liveIntervalMs, symbol, activeTf.interval, activeTf.range, fetchStock]);

  // Bar Replay playback timer
  const totalCandles = quote?.candles?.length || 0;
  useEffect(() => {
    if (!replayActive || !replayPlaying || totalCandles === 0) return;
    const id = window.setInterval(() => {
      setReplayIndex((idx) => {
        if (idx >= totalCandles) {
          setReplayPlaying(false);
          return totalCandles;
        }
        return idx + 1;
      });
    }, 450);
    return () => window.clearInterval(id);
  }, [replayActive, replayPlaying, totalCandles]);

  const visibleCandles = useMemo(() => {
    let raw = quote?.candles || [];
    if (onlySelectedDate && selectedChartDate && raw.length > 0) {
      const filtered = raw.filter(
        (c) =>
          new Date(c.ts * 1000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) ===
          selectedChartDate
      );
      if (filtered.length > 1) {
        raw = filtered;
      } else {
        // On weekends/holidays when selected date has 0 or 1 flat candle, show latest trading day in raw
        const latestDay = new Date(raw[raw.length - 1].ts * 1000).toLocaleDateString('en-CA', {
          timeZone: 'Asia/Kolkata',
        });
        const latestFiltered = raw.filter(
          (c) =>
            new Date(c.ts * 1000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) ===
            latestDay
        );
        if (latestFiltered.length > 0) raw = latestFiltered;
      }
    }
    if (!replayActive || replayIndex <= 0) return raw;
    return raw.slice(0, Math.min(raw.length, replayIndex));
  }, [quote, onlySelectedDate, selectedChartDate, replayActive, replayIndex]);

  // Enrich visible candles for subcharts & instant signals
  const chartData = useMemo(() => {
    if (visibleCandles.length === 0) return [];
    const closes = visibleCandles.map((c) => c.close);
    const ema9 = calcEma(closes, 9);
    const ema20 = calcEma(closes, 20);
    const rsi14 = calcRsi(closes, 14);
    const vwapArr = calcVwap(visibleCandles);
    const macd = calcMacd(closes);

    return visibleCandles.map((c, idx) => {
      const d = new Date(c.ts * 1000);
      const timeLabel =
        activeTf.interval === '1d' || activeTf.interval === '1wk'
          ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
          : d.toLocaleTimeString('en-IN', {
              timeZone: timezone,
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            });
      return {
        ...c,
        time: timeLabel,
        ema9: ema9[idx],
        ema20: ema20[idx],
        vwap: vwapArr[idx],
        rsi: rsi14[idx],
        macd: macd.macdLine[idx],
        macdSignal: macd.signalLine[idx],
        macdHist: macd.hist[idx],
      };
    });
  }, [visibleCandles, activeTf.interval, timezone]);

  const latestMetrics = useMemo(() => {
    if (!quote || chartData.length === 0) return null;
    const last = chartData[chartData.length - 1];
    const price = replayActive ? last.close : quote.regularMarketPrice || last.close;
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
  }, [quote, chartData, replayActive]);

  // Evaluate Price & RSI Alerts live on every tick
  useEffect(() => {
    if (!latestMetrics || alerts.length === 0) return;
    setAlerts((prev) =>
      prev.map((a) => {
        if (!a.active || a.symbol !== symbol) return a;
        const hit =
          (a.condition === 'price_above' && latestMetrics.price >= a.targetPrice) ||
          (a.condition === 'price_below' && latestMetrics.price <= a.targetPrice) ||
          (a.condition === 'rsi_above_70' && (latestMetrics.rsi ?? 50) >= 70) ||
          (a.condition === 'rsi_below_30' && (latestMetrics.rsi ?? 50) <= 30);
        if (hit) {
          showToast({
            type: 'info',
            title: `Alert Triggered: ${a.symbol}`,
            message: `${a.condition.replace(/_/g, ' ')} @ ₹${latestMetrics.price.toFixed(2)}`,
          });
          return {
            ...a,
            active: false,
            triggeredAt: new Date().toLocaleTimeString('en-IN', { hour12: false }),
          };
        }
        return a;
      })
    );
  }, [latestMetrics, symbol, alerts.length, showToast]);

  // Instant <1ms 6-Strategy & 18-Sub-Strategy Auto-Selector
  const strategyEngine = useMemo<StrategyEngineOutput | null>(() => {
    if (!quote || visibleCandles.length < 5) return null;
    return evaluateIntradayStrategies({
      candles: visibleCandles,
      previousClose: quote.previousClose,
      dayHigh: quote.dayHigh,
      dayLow: quote.dayLow,
    });
  }, [quote, visibleCandles]);

  const instantSignal = useMemo<AiStockAnalysis | null>(() => {
    if (!strategyEngine) return null;
    const b = strategyEngine.best;
    return {
      strategyName: b.strategyName,
      subStrategy: b.subStrategy,
      bias: b.bias,
      confidence: b.confidence,
      entryZone: b.entryZone,
      stopLoss: b.stopLoss,
      target1: b.target1,
      target2: b.target2,
      riskReward: b.riskReward,
      supports: b.supports,
      resistances: b.resistances,
      reasoning: b.setupDetected,
      caution: b.caution,
    };
  }, [strategyEngine]);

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
          if (s === 'error' && detail) showToast({ type: 'error', title: 'Live AI Error', message: detail });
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
      showToast({ type: 'error', title: 'Gemini API Key Required', message: 'Add key in Settings.' });
      return;
    }
    setAnalyzing(true);
    try {
      const recent = chartData.slice(-20);
      const prompt = `Automatically select the BEST intraday strategy & sub-strategy for this NSE/BSE stock (${analysisStyle}):
Available 6 Strategies:
1. Momentum Trading (Gap and Go | Bull/Bear Flag Continuation | VWAP Trend Ride)
2. Breakout Trading (Horizontal S/R Breakout | Chart Pattern Breakouts | Break and Retest)
3. Scalping (Order Flow Scalp | Bid-Ask Spread Scalp | Micro-Pullback Scalp)
4. Reversal Trading (Parabolic Exhaustion | RSI Divergence Reversal | VWAP Fade)
5. Opening Range Breakout (15m/30m Classic ORB | ORB with VWAP Alignment | Failed ORB)
6. Moving Average Crossover (9/21 EMA Crossover | Triple EMA Ribbon 8/13/21 | 200 EMA Trend Filter)

Symbol: ${quote.symbol} (${quote.shortName}), Timeframe: ${activeTf.label}
Price: ₹${latestMetrics.price.toFixed(2)} (${latestMetrics.changePct.toFixed(2)}%)
Day High/Low: ₹${quote.dayHigh.toFixed(2)} / ₹${quote.dayLow.toFixed(2)}
VWAP: ₹${latestMetrics.vwap}, EMA9: ₹${latestMetrics.ema9 ?? 'N/A'}, EMA20: ₹${latestMetrics.ema20 ?? 'N/A'}, RSI14: ${latestMetrics.rsi ?? 'N/A'}
Top Quant Candidate: ${strategyEngine?.best.strategyName || 'Momentum'} -> ${strategyEngine?.best.subStrategy || ''} (${strategyEngine?.best.fitScore || 0}% fit)
Recent bars: ${recent.slice(-10).map((c) => `${c.time}: ${c.close}`).join(', ')}

Return ONLY valid JSON:
{"strategyName":"...","subStrategy":"...","bias":"Bullish"|"Bearish"|"Sideways","confidence":"High"|"Medium"|"Low","entryZone":"₹...","stopLoss":"₹...","target1":"₹...","target2":"₹...","riskReward":"1:2.0","supports":["₹..."],"resistances":["₹..."],"reasoning":"Why this exact strategy & sub-strategy fits best right now","caution":"Risk trigger & invalidation"}`;

      const { text, model } = await generateHighVolumeText(
        'Indian NSE/BSE technical analyst. Return ONLY valid JSON.',
        prompt
      );
      const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      setAiAnalysis(JSON.parse(cleaned) as AiStockAnalysis);
      showToast({ type: 'success', title: 'AI Analysis Ready', message: `${analysisStyle} via ${model}` });
    } catch (err) {
      showToast({ type: 'error', title: 'AI Analysis Failed', message: (err as Error).message });
    } finally {
      setAnalyzing(false);
    }
  };

  // Compare Overlay Adder
  const handleAddCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = compareInput.trim().toUpperCase();
    if (!raw) return;
    const sym = raw.startsWith('^') || raw.endsWith('.NS') || raw.endsWith('.BO') ? raw : `${raw}.NS`;
    try {
      const r = await fetch(
        apiUrl(`/api/stock-quote?symbol=${encodeURIComponent(sym)}&interval=${activeTf.interval}&range=${activeTf.range}`)
      );
      const d = await r.json();
      if (!r.ok || !Array.isArray(d?.candles)) throw new Error(d?.error || 'Ticker not found');
      const palette = ['#f59e0b', '#ec4899', '#14b8a6', '#a855f7'];
      setCompareOverlays((prev) => [
        ...prev.filter((o) => o.symbol !== sym),
        { symbol: sym, color: palette[prev.length % palette.length], candles: d.candles },
      ]);
      setCompareInput('');
      setShowCompareBox(false);
    } catch (err) {
      showToast({ type: 'error', title: 'Compare Failed', message: (err as Error).message });
    }
  };

  // MongoDB Atlas Journal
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

  // ── Load & Auto-Sync Trading UI State (Drawings, Templates, Alerts, Orders, Layout) to MongoDB Atlas ──
  const uiHydratedRef = useRef(false);
  useEffect(() => {
    let cancelled = false;
    const applyState = (st: any) => {
      if (!st || typeof st !== 'object') return;
      if (st.symbol && !searchParams.get('symbol')) setSymbol(st.symbol);
      if (st.tfId && !searchParams.get('tf')) setTfId(st.tfId);
      if (st.chartStyle) setChartStyle(st.chartStyle);
      if (st.indicators) setIndicators(st.indicators);
      if (st.priceScaleMode) setPriceScaleMode(st.priceScaleMode);
      if (typeof st.invertScale === 'boolean') setInvertScale(st.invertScale);
      if (st.timezone) setTimezone(st.timezone);
      if (st.layoutCount) setLayoutCount(st.layoutCount);
      if (Array.isArray(st.multiSymbols)) setMultiSymbols(st.multiSymbols);
      if (Array.isArray(st.drawings)) setDrawings(st.drawings);
      if (Array.isArray(st.favoriteTools)) setFavoriteTools(st.favoriteTools);
      if (Array.isArray(st.templates)) setTemplates(st.templates);
      if (Array.isArray(st.alerts)) setAlerts(st.alerts);
      if (Array.isArray(st.orders)) setOrders(st.orders);
      if (typeof st.showFavoritesBar === 'boolean') setShowFavoritesBar(st.showFavoritesBar);
      if (st.analysisStyle) setAnalysisStyle(st.analysisStyle);
      if (st.dataSource === 'live' || st.dataSource === 'mongodb') setDataSource(st.dataSource);
      if (st.stocksViewMode === 'terminal' || st.stocksViewMode === 'longterm' || st.stocksViewMode === 'dashboard') {
        setStocksViewMode(st.stocksViewMode);
      }
      if (st.rightTab) setRightTab(st.rightTab);
      if (st.magnetMode) setMagnetMode(st.magnetMode);
      if (typeof st.stayInDrawingMode === 'boolean') setStayInDrawingMode(st.stayInDrawingMode);
      if (typeof st.lockAllDrawings === 'boolean') setLockAllDrawings(st.lockAllDrawings);
      if (typeof st.hideAllDrawings === 'boolean') setHideAllDrawings(st.hideAllDrawings);
      if (typeof st.isLive === 'boolean') setIsLive(st.isLive);
      if (st.liveIntervalMs) setLiveIntervalMs(st.liveIntervalMs);
    };

    try {
      const localRaw = localStorage.getItem(UI_STATE_CACHE_KEY);
      if (localRaw) applyState(JSON.parse(localRaw));
    } catch {
      // ignore
    }

    fetch(apiUrl('/api/stock-journal?mode=ui'))
      .then(async (r) => {
        const json = await r.json().catch(() => null);
        if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
        return json;
      })
      .then((data) => {
        if (cancelled) return;
        if (data?.state) {
          applyState(data.state);
          try {
            localStorage.setItem(UI_STATE_CACHE_KEY, JSON.stringify(data.state));
          } catch {
            // ignore
          }
          setMongoUiStatus('synced');
        } else {
          // Seed initial UI state into MongoDB immediately
          const initialState = {
            symbol,
            tfId,
            chartStyle,
            indicators,
            priceScaleMode,
            invertScale,
            timezone,
            layoutCount,
            multiSymbols,
            drawings,
            favoriteTools,
            templates,
            alerts,
            orders,
            showFavoritesBar,
            analysisStyle,
            dataSource,
            stocksViewMode,
            rightTab,
            magnetMode,
            stayInDrawingMode,
            lockAllDrawings,
            hideAllDrawings,
            isLive,
            liveIntervalMs,
          };
          fetch(apiUrl('/api/stock-journal?mode=ui'), {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ state: initialState }),
          })
            .then((r) => setMongoUiStatus(r.ok ? 'synced' : 'error'))
            .catch(() => setMongoUiStatus('error'));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setMongoUiStatus('error');
          if (!mongoNotice) setMongoNotice((err as Error).message || 'MongoDB UI sync failed.');
        }
      })
      .finally(() => {
        if (!cancelled) uiHydratedRef.current = true;
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  useEffect(() => {
    if (!uiHydratedRef.current) return;
    const state = {
      symbol,
      tfId,
      chartStyle,
      indicators,
      priceScaleMode,
      invertScale,
      timezone,
      layoutCount,
      multiSymbols,
      drawings,
      favoriteTools,
      templates,
      alerts,
      orders,
      showFavoritesBar,
      analysisStyle,
      dataSource,
      stocksViewMode,
      rightTab,
      magnetMode,
      stayInDrawingMode,
      lockAllDrawings,
      hideAllDrawings,
      isLive,
      liveIntervalMs,
    };
    try {
      localStorage.setItem(UI_STATE_CACHE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
    const timer = window.setTimeout(() => {
      setMongoUiStatus('syncing');
      fetch(apiUrl('/api/stock-journal?mode=ui'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state }),
      })
        .then(async (r) => {
          if (!r.ok) {
            const d = await r.json().catch(() => ({}));
            throw new Error(d?.error || `HTTP ${r.status}`);
          }
          setMongoUiStatus('synced');
        })
        .catch((err) => {
          setMongoUiStatus('error');
          setMongoNotice((err as Error).message || 'MongoDB UI sync failed.');
        });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    symbol,
    tfId,
    chartStyle,
    indicators,
    priceScaleMode,
    invertScale,
    timezone,
    layoutCount,
    multiSymbols,
    drawings,
    favoriteTools,
    templates,
    alerts,
    orders,
    showFavoritesBar,
    analysisStyle,
    dataSource,
    stocksViewMode,
    rightTab,
    magnetMode,
    stayInDrawingMode,
    lockAllDrawings,
    hideAllDrawings,
    isLive,
    liveIntervalMs,
  ]);

  const handleSaveToMongo = async () => {
    if (!quote || !latestMetrics || !activeAnalysis) return;
    setSavingMongo(true);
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
      if (!resp.ok) throw new Error(data?.error || `HTTP ${resp.status}`);
      showToast({ type: 'success', title: 'Saved to MongoDB Atlas', message: `${quote.symbol} saved.` });
      await loadMongoJournal();
    } catch (err) {
      showToast({ type: 'error', title: 'MongoDB Save Failed', message: (err as Error).message });
    } finally {
      setSavingMongo(false);
    }
  };

  const handleDeleteMongoRecord = async (id: string) => {
    await fetch(apiUrl(`/api/stock-journal?id=${encodeURIComponent(id)}`), { method: 'DELETE' }).catch(() => {});
    setJournalItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSaveTemplate = () => {
    const name = window.prompt('Indicator Template Name:', 'Intraday Scalping');
    if (!name?.trim()) return;
    const next = [...templates.filter((t) => t.name !== name.trim()), { name: name.trim(), config: indicators }];
    setTemplates(next);
    localStorage.setItem(TEMPLATES_KEY, JSON.stringify(next));
    showToast({ type: 'success', title: 'Template Saved', message: name.trim() });
  };

  const handleShareLink = () => {
    const url = `${window.location.origin}/stocks?symbol=${encodeURIComponent(symbol)}&tf=${encodeURIComponent(tfId)}`;
    navigator.clipboard.writeText(url).catch(() => {});
    showToast({ type: 'success', title: 'Link Copied', message: url });
  };

  return (
    <div className="space-y-3 pb-12 animate-in fade-in duration-200">
      {/* ─── 1. TOP TRADINGVIEW-STYLE TERMINAL BAR ─────────────────────────── */}
      <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-3 shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Symbol Search & Compare */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 font-extrabold text-sm text-slate-900 dark:text-slate-100">
              <TrendingUp className="w-4 h-4 text-emerald-500" />
              <span>Indian Stocks Pro</span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const raw = searchInput.trim().toUpperCase();
                if (!raw) return;
                const norm = raw.startsWith('^') || raw.endsWith('.NS') || raw.endsWith('.BO') ? raw : `${raw}.NS`;
                setSymbol(norm);
              }}
              className="flex items-center gap-1"
            >
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Symbol (RELIANCE, ^NSEI)"
                  className="pl-7 pr-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold w-44"
                />
              </div>
              <button
                type="submit"
                className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
              >
                Go
              </button>
            </form>

            <button
              type="button"
              onClick={() => setShowCompareBox((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Compare
            </button>
          </div>

          {/* Live Speed, Data Source, Replay, Layout, Share */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex flex-wrap max-w-full rounded-xl border border-orange-200 dark:border-orange-900/60 overflow-hidden text-[11px] font-bold">
              {(
                [
                  ['terminal', 'Intraday Terminal'],
                  ['longterm', 'Long-Term Hold'],
                  ['dashboard', 'Live Market Dashboard'],
                ] as const
              ).map(([mId, mLabel]) => (
                <button
                  key={mId}
                  type="button"
                  onClick={() => setStocksViewMode(mId)}
                  className={`px-2.5 py-1.5 transition-colors ${
                    stocksViewMode === mId
                      ? 'bg-orange-500 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-orange-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {mLabel}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setDataSource('live')}
                className={`px-2.5 py-1.5 ${
                  dataSource === 'live' ? 'bg-indigo-600 text-white' : 'text-slate-500'
                }`}
                title="Fetch live market feed & auto-save to MongoDB"
              >
                Live API
              </button>
              <button
                type="button"
                onClick={() => setDataSource('mongodb')}
                className={`px-2.5 py-1.5 ${
                  dataSource === 'mongodb' ? 'bg-emerald-600 text-white' : 'text-slate-500'
                }`}
                title="View stored chart history from MongoDB without calling external API"
              >
                MongoDB History
              </button>
            </div>

            <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px] font-bold">
              <input
                type="date"
                value={selectedChartDate}
                max={todayIstDate}
                onChange={(e) => {
                  const next = e.target.value || todayIstDate;
                  setSelectedChartDate(next);
                  setOnlySelectedDate(true);
                  if (next !== todayIstDate) setDataSource('mongodb');
                }}
                list="stocks-saved-dates"
                className="px-2 py-1 bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none"
                title="View chart for a specific day (stored in MongoDB)"
              />
              {availableDates.length > 0 && (
                <datalist id="stocks-saved-dates">
                  {availableDates.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              )}
              <button
                type="button"
                onClick={() => setOnlySelectedDate((v) => !v)}
                className={`px-2 py-1.5 border-l border-slate-200 dark:border-slate-700 ${
                  onlySelectedDate ? 'bg-indigo-600 text-white' : 'text-slate-500'
                }`}
                title="Show only candles from the selected date"
              >
                {onlySelectedDate ? (selectedChartDate === todayIstDate ? 'Today Only' : 'Day Only') : 'All Days'}
              </button>
              {selectedChartDate !== todayIstDate && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedChartDate(todayIstDate);
                    setOnlySelectedDate(true);
                    setDataSource('live');
                  }}
                  className="px-2 py-1.5 border-l border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-800"
                >
                  Today
                </button>
              )}
            </div>

            <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              <button
                type="button"
                onClick={() => setIsLive((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold ${
                  isLive && !replayActive ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                }`}
              >
                <Radio className={`w-3.5 h-3.5 ${isLive && !replayActive ? 'animate-pulse' : ''}`} />
                {isLive && !replayActive ? `LIVE ${liveIntervalMs === 300 ? '0.3s' : `${liveIntervalMs / 1000}s`}` : 'PAUSED'}
              </button>
              <select
                value={liveIntervalMs}
                onChange={(e) => setLiveIntervalMs(Number(e.target.value) as 300 | 1000 | 3000)}
                className="bg-transparent border-l border-slate-200 dark:border-slate-700 px-1.5 py-1.5 text-[11px] font-bold"
              >
                <option value={300}>0.3s</option>
                <option value={1000}>1s</option>
                <option value={3000}>3s</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!replayActive) {
                  setReplayIndex(Math.max(10, Math.floor(totalCandles * 0.5)));
                  setReplayPlaying(false);
                }
                setReplayActive((v) => !v);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold ${
                replayActive
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-400'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
              title="Bar Replay Backtest"
            >
              <Rewind className="w-3.5 h-3.5" />
              Replay
            </button>

            <div className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold">
              <LayoutGrid className="w-3.5 h-3.5 text-indigo-500" />
              <select
                value={layoutCount}
                onChange={(e) => setLayoutCount(Number(e.target.value) as 1 | 2 | 4 | 8)}
                className="bg-transparent focus:outline-none"
                title="Multi-Chart Layout (1 to 8)"
              >
                <option value={1}>1 Chart</option>
                <option value={2}>2 Charts</option>
                <option value={4}>4 Charts</option>
                <option value={8}>8 Charts</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleShareLink}
              className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              title="Copy Shareable Link"
            >
              <Share2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => fetchStock(symbol, activeTf.interval, activeTf.range, false)}
              className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingQuote ? 'animate-spin text-indigo-500' : ''}`} />
            </button>
          </div>
        </div>

        {/* Compare Box */}
        {showCompareBox && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <form onSubmit={handleAddCompare} className="flex items-center gap-1.5">
              <input
                value={compareInput}
                onChange={(e) => setCompareInput(e.target.value)}
                placeholder="Compare ticker (e.g. ^NSEI, TCS)"
                className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs w-52"
              />
              <button type="submit" className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold">
                Overlay
              </button>
            </form>
            {compareOverlays.map((ov) => (
              <span
                key={ov.symbol}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800"
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: ov.color }} />
                {ov.symbol}
                <button
                  type="button"
                  onClick={() => setCompareOverlays((p) => p.filter((x) => x.symbol !== ov.symbol))}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Second Row: Timeframes, Chart Styles, Indicators & Templates, Scale & Timezone, AI Button */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => {
                  setTfId(tf.id);
                  setAnalysisStyle(tf.mode);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                  tfId === tf.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {tf.label}
              </button>
            ))}

            <select
              value={chartStyle}
              onChange={(e) => setChartStyle(e.target.value as ChartStyleType)}
              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              title="Chart Style"
            >
              {CHART_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowIndMenu((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                <Sliders className="w-3.5 h-3.5 text-indigo-500" />
                Indicators &amp; Templates
              </button>

              {showIndMenu && (
                <div className="absolute left-0 top-full mt-2 w-72 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-3 z-50 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold">Indicators &amp; Patterns</span>
                    <button type="button" onClick={handleSaveTemplate} className="text-[11px] text-indigo-500 font-bold">
                      + Save Template
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['ema9', 'EMA 9'],
                        ['ema20', 'EMA 20'],
                        ['ema50', 'EMA 50'],
                        ['sma20', 'SMA 20'],
                        ['bbands', 'Bollinger (20,2)'],
                        ['vwap', 'VWAP'],
                        ['supertrend', 'SuperTrend'],
                        ['rsi', 'RSI (14) Pane'],
                        ['macd', 'MACD Pane'],
                        ['volume', 'Volume'],
                        ['patterns', 'Candle Patterns'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={indicators[key]}
                          onChange={(e) => setIndicators((p) => ({ ...p, [key]: e.target.checked }))}
                          className="accent-indigo-600"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                  {templates.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                      <div className="text-[10px] font-bold uppercase text-slate-400">Saved Templates</div>
                      <div className="flex flex-wrap gap-1">
                        {templates.map((t) => (
                          <button
                            key={t.name}
                            type="button"
                            onClick={() => {
                              setIndicators(t.config);
                              setShowIndMenu(false);
                            }}
                            className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300 text-[11px] font-semibold"
                          >
                            {t.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <select
              value={priceScaleMode}
              onChange={(e) => setPriceScaleMode(e.target.value as PriceScaleType)}
              className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold"
              title="Y-Axis Price Scale"
            >
              <option value="normal">Regular</option>
              <option value="log">Logarithmic</option>
              <option value="percent">Percent (%)</option>
              <option value="indexed">Indexed 100</option>
            </select>

            <button
              type="button"
              onClick={() => setInvertScale((v) => !v)}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold ${
                invertScale ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
              }`}
              title="Invert Y-Axis (Alt+I)"
            >
              Invert
            </button>

            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value as typeof timezone)}
              className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold"
            >
              <option value="Asia/Kolkata">IST (NSE/BSE)</option>
              <option value="UTC">UTC</option>
              <option value="America/New_York">EST</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-bold">
              {(['Intraday', 'Swing', 'Full Day'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setAnalysisStyle(m)}
                  className={`px-2 py-1 rounded-md ${
                    analysisStyle === m ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300' : 'text-slate-500'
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
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-bold disabled:opacity-50"
            >
              {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Run AI
            </button>
            <button
              type="button"
              onClick={() => {
                setForecastTrigger((c) => c + 1);
                document.getElementById('ai-future-trend-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              disabled={chartData.length < 5}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
              title="Predict future price trend graph and save to MongoDB"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Predict Trend
            </button>
          </div>
        </div>

        {/* Bar Replay Controls */}
        {replayActive && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span className="font-bold text-amber-600 dark:text-amber-400">
              Bar Replay ({replayIndex}/{totalCandles})
            </span>
            <button
              type="button"
              onClick={() => setReplayPlaying((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold inline-flex items-center gap-1"
            >
              {replayPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              {replayPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => setReplayIndex((i) => Math.min(totalCandles, i + 1))}
              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold inline-flex items-center gap-1"
            >
              <SkipForward className="w-3 h-3" /> Step +1
            </button>
            <input
              type="range"
              min={5}
              max={Math.max(5, totalCandles)}
              value={replayIndex}
              onChange={(e) => setReplayIndex(Number(e.target.value))}
              className="flex-1 min-w-[140px] accent-amber-500"
            />
          </div>
        )}
      </div>

      {quoteError && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {quoteError}
        </div>
      )}

      {stocksViewMode === 'longterm' ? (
        <LongTermHoldPanel symbol={symbol} />
      ) : stocksViewMode === 'dashboard' ? (
        <LiveMarketDashboard />
      ) : (
        <>

      {/* ─── 2. TERMINAL BODY: LEFT TOOLBAR + CENTER CANVAS + RIGHT SIDEBAR ── */}
      <div className="flex flex-col lg:flex-row gap-3 items-stretch">
        {/* Left Drawing Toolbar + Center Canvas */}
        <div className="flex-1 min-w-0 flex gap-2.5 items-start">
          <DrawingToolbar
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            magnetMode={magnetMode}
            onCycleMagnet={() =>
              setMagnetMode((m) => (m === 'off' ? 'weak' : m === 'weak' ? 'strong' : 'off'))
            }
            stayInDrawingMode={stayInDrawingMode}
            onToggleStayInMode={() => setStayInDrawingMode((v) => !v)}
            lockAll={lockAllDrawings}
            onToggleLockAll={() => setLockAllDrawings((v) => !v)}
            hideAll={hideAllDrawings}
            onToggleHideAll={() => setHideAllDrawings((v) => !v)}
            onDeleteAll={() => setDrawings([])}
            favoriteTools={favoriteTools}
            onToggleFavorite={(tool) => {
              const next = favoriteTools.includes(tool)
                ? favoriteTools.filter((t) => t !== tool)
                : [...favoriteTools, tool];
              setFavoriteTools(next);
              localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
            }}
            showFavoritesBar={showFavoritesBar}
            onToggleFavoritesBar={() => setShowFavoritesBar((v) => !v)}
          />

          <div className="flex-1 min-w-0 space-y-3">
            {/* Floating Favorite Quick-Access Bar */}
            {showFavoritesBar && favoriteTools.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder shadow-2xs text-[11px]">
                <span className="font-bold text-amber-500 uppercase text-[10px] mr-1">Pinned:</span>
                {favoriteTools.map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    onClick={() => setActiveTool(ft)}
                    className={`px-2 py-0.5 rounded-lg font-semibold capitalize ${
                      activeTool === ft
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {ft.replace(/_/g, ' ')}
                  </button>
                ))}
                {lastUpdated && (
                  <span className="ml-auto text-[10px] text-slate-400">
                    {lastUpdated} ({lastLatencyMs}ms)
                  </span>
                )}
              </div>
            )}

            {/* Multi-Chart Grid or Single Pro Chart */}
            {layoutCount === 1 ? (
              visibleCandles.length === 0 ? (
                <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl h-[440px] flex items-center justify-center text-xs text-slate-400">
                  {loadingQuote ? 'Loading NSE/BSE candles...' : 'No chart data.'}
                </div>
              ) : (
                <ProCandlestickChart
                  candles={visibleCandles}
                  symbol={quote?.symbol || symbol}
                  shortName={quote?.shortName}
                  isIntraday={activeTf.interval !== '1d' && activeTf.interval !== '1wk'}
                  chartStyle={chartStyle}
                  indicators={indicators}
                  priceScaleMode={priceScaleMode}
                  invertScale={invertScale}
                  timezone={timezone}
                  compareOverlays={compareOverlays}
                  activeTool={activeTool}
                  magnetMode={magnetMode}
                  stayInDrawingMode={stayInDrawingMode}
                  lockAllDrawings={lockAllDrawings}
                  hideAllDrawings={hideAllDrawings}
                  drawings={drawings}
                  onAddDrawing={(d) => setDrawings((prev) => [...prev, d])}
                  onToolComplete={() => setActiveTool('cursor')}
                  onQuickOrder={(side, price) => {
                    setOrders((prev) => [
                      {
                        id: `ord-${Date.now()}`,
                        symbol: quote?.symbol || symbol,
                        side,
                        orderType: 'Market',
                        qty: 10,
                        entryPrice: price,
                        createdAt: new Date().toLocaleTimeString('en-IN', { hour12: false }),
                      },
                      ...prev,
                    ]);
                    setRightTab('orders');
                    showToast({ type: 'success', title: `Paper ${side}`, message: `10 ${symbol} @ ₹${price.toFixed(2)}` });
                  }}
                  onCrosshairData={setCrosshairBar}
                />
              )
            ) : (
              <div
                className={`grid gap-3 ${
                  layoutCount === 2
                    ? 'grid-cols-1 md:grid-cols-2'
                    : layoutCount === 4
                    ? 'grid-cols-1 md:grid-cols-2'
                    : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
                }`}
              >
                {multiSymbols.slice(0, layoutCount).map((sym, idx) => {
                  const q = idx === 0 ? quote : multiQuotes[sym];
                  return (
                    <div key={`${sym}-${idx}`} className="space-y-1">
                      <div className="flex items-center justify-between px-1">
                        <select
                          value={sym}
                          onChange={(e) => {
                            const next = [...multiSymbols];
                            next[idx] = e.target.value;
                            setMultiSymbols(next);
                          }}
                          className="text-[11px] font-bold bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-0.5"
                        >
                          {POPULAR_INDIAN_TICKERS.map((t) => (
                            <option key={t.symbol} value={t.symbol}>
                              {t.label} ({t.symbol})
                            </option>
                          ))}
                        </select>
                      </div>
                      {q?.candles?.length ? (
                        <ProCandlestickChart
                          candles={q.candles}
                          symbol={q.symbol}
                          isIntraday={activeTf.interval !== '1d' && activeTf.interval !== '1wk'}
                          chartStyle={chartStyle}
                          indicators={indicators}
                          priceScaleMode={priceScaleMode}
                          invertScale={invertScale}
                          timezone={timezone}
                          activeTool="cursor"
                          magnetMode="off"
                          stayInDrawingMode={false}
                          lockAllDrawings={true}
                          hideAllDrawings={true}
                          drawings={[]}
                          onAddDrawing={() => {}}
                          onToolComplete={() => {}}
                          height={layoutCount === 8 ? 220 : 280}
                          compact
                        />
                      ) : (
                        <div className="h-[240px] rounded-2xl bg-white dark:bg-darkCard border border-slate-200 dark:border-slate-800 flex items-center justify-center text-xs text-slate-400">
                          Loading {sym}...
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Stackable Indicator Panes: RSI(14) & MACD */}
            {chartData.length > 0 && (indicators.rsi || indicators.macd) && (
              <div className={`grid gap-3 ${indicators.rsi && indicators.macd ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                {indicators.rsi && (
                  <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-3.5">
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-amber-500" />
                      RSI (14) — {latestMetrics?.rsi ?? '--'}
                    </div>
                    <div className="h-28 w-full">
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
                          <Line type="monotone" dataKey="rsi" stroke="#f59e0b" strokeWidth={1.8} dot={false} />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {indicators.macd && (
                  <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-3.5">
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                      MACD (12, 26, 9)
                    </div>
                    <div className="h-28 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={chartData}>
                          <XAxis dataKey="time" hide />
                          <YAxis tick={{ fontSize: 10 }} width={34} />
                          <ReferenceLine y={0} stroke="#64748b" strokeDasharray="2 2" />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#0f172a',
                              border: '1px solid #334155',
                              borderRadius: '8px',
                              fontSize: '11px',
                              color: '#f8fafc',
                            }}
                          />
                          <Bar dataKey="macdHist" fill="rgba(99, 102, 241, 0.4)" />
                          <Line type="monotone" dataKey="macd" stroke="#0ea5e9" strokeWidth={1.5} dot={false} />
                          <Line type="monotone" dataKey="macdSignal" stroke="#f59e0b" strokeWidth={1.5} dot={false} />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Widget Sidebar */}
        <div className="w-full lg:w-80 shrink-0">
          <TerminalRightSidebar
            activeTab={rightTab}
            onChangeTab={setRightTab}
            symbol={quote?.symbol || symbol}
            watchlist={POPULAR_INDIAN_TICKERS}
            onSelectSymbol={setSymbol}
            currentPrice={latestMetrics?.price || 0}
            dayHigh={quote?.dayHigh || 0}
            dayLow={quote?.dayLow || 0}
            vwap={latestMetrics?.vwap || 0}
            rsi={latestMetrics?.rsi ?? null}
            crosshairBar={crosshairBar}
            alerts={alerts}
            onAddAlert={(a) => setAlerts((p) => [a, ...p])}
            onToggleAlert={(id) =>
              setAlerts((p) => p.map((a) => (a.id === id ? { ...a, active: !a.active } : a)))
            }
            onDeleteAlert={(id) => setAlerts((p) => p.filter((a) => a.id !== id))}
            drawings={drawings}
            onToggleDrawingHidden={(id) =>
              setDrawings((p) => p.map((d) => (d.id === id ? { ...d, hidden: !d.hidden } : d)))
            }
            onToggleDrawingLocked={(id) =>
              setDrawings((p) => p.map((d) => (d.id === id ? { ...d, locked: !d.locked } : d)))
            }
            onDeleteDrawing={(id) => setDrawings((p) => p.filter((d) => d.id !== id))}
            orders={orders}
            onPlaceOrder={(o) =>
              setOrders((p) => [
                { ...o, id: `ord-${Date.now()}`, createdAt: new Date().toLocaleTimeString('en-IN') },
                ...p,
              ])
            }
            onCloseOrder={(id) => setOrders((p) => p.filter((o) => o.id !== id))}
            tradeAction={tradeAction}
            strategyEngine={strategyEngine}
            analysisSummary={activeAnalysis}
            liveAiStatus={liveAiStatus}
            liveAiVerdict={liveAiVerdict}
            onToggleLiveAi={toggleLiveAiStream}
            onSaveMongo={handleSaveToMongo}
            savingMongo={savingMongo}
          />
        </div>
      </div>

      {/* ─── 2B. AI FUTURE TREND FORECAST GRAPH (STORED IN MONGODB) ────────── */}
      <div id="ai-future-trend-panel">
        <AiFutureTrendPanel
          symbol={quote?.symbol || symbol}
          interval={tfId}
          candles={chartData}
          externalTriggerCount={forecastTrigger}
        />
      </div>

      {/* ─── 3. MONGODB ATLAS TRADING JOURNAL ──────────────────────────────── */}
      <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-500" />
              MongoDB Atlas Trading History ({journalItems.length})
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  mongoUiStatus === 'synced'
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : mongoUiStatus === 'syncing'
                    ? 'bg-indigo-500/15 text-indigo-500'
                    : 'bg-rose-500/15 text-rose-500'
                }`}
              >
                {mongoUiStatus === 'synced'
                  ? 'UI Synced ✓'
                  : mongoUiStatus === 'syncing'
                  ? 'Syncing...'
                  : 'Sync Error'}
              </span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Stores only trading &amp; full-day market analyses via server `.env` (`MONGODB_URI`).
            </p>
          </div>
          <button
            type="button"
            onClick={loadMongoJournal}
            disabled={loadingJournal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingJournal ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {mongoNotice && (
          <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300">
            {mongoNotice}
          </div>
        )}

        {journalItems.length === 0 ? (
          <p className="text-xs text-slate-400 py-3 text-center">
            No trading analyses saved in MongoDB Atlas yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {journalItems.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 space-y-1.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-extrabold">
                      {item.symbol} · ₹{item.price.toFixed(2)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {item.tradeDate} · {item.analysisStyle} · {item.timeframe}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        item.bias === 'Bullish'
                          ? 'bg-emerald-500/15 text-emerald-600'
                          : item.bias === 'Bearish'
                          ? 'bg-rose-500/15 text-rose-600'
                          : 'bg-amber-500/15 text-amber-600'
                      }`}
                    >
                      {item.bias}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteMongoRecord(item.id)}
                      className="p-1 text-slate-400 hover:text-rose-500"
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
        </>
      )}

      {/* ─── HANDS-FREE BACKGROUND AUTOMATION HUB ── */}
      <AutomationHubCard />
    </div>
  );
};
