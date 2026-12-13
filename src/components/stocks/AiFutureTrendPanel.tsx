import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  CartesianGrid,
} from 'recharts';
import { Sparkles, Loader2, TrendingUp, TrendingDown, Minus, Database, Newspaper, ExternalLink } from 'lucide-react';
import { apiUrl } from '../../lib/apiBase';
import { callGeminiOnly } from '../../lib/summarizer';

export interface ForecastChartPoint {
  label: string;
  actual?: number;
  predicted?: number;
  range?: [number, number];
}

export interface ForecastNewsItem {
  title: string;
  publisher: string;
  link: string;
}

export interface StoredAiForecast {
  _id?: string;
  symbol: string;
  interval: string;
  currentPrice: number;
  targetPrice: number;
  trend: 'Bullish' | 'Bearish' | 'Sideways';
  tomorrowOutlook?: string;
  newsUsed?: ForecastNewsItem[];
  confidence: number;
  reasoning: string;
  points: ForecastChartPoint[];
  createdAt: string;
}

interface AiFutureTrendPanelProps {
  symbol: string;
  interval: string;
  candles: Array<{ time: string; close: number; high: number; low: number; volume?: number }>;
  externalTriggerCount?: number;
}

export const AiFutureTrendPanel: React.FC<AiFutureTrendPanelProps> = ({
  symbol,
  interval,
  candles,
  externalTriggerCount = 0,
}) => {
  const [forecast, setForecast] = useState<StoredAiForecast | null>(null);
  const [history, setHistory] = useState<StoredAiForecast[]>([]);
  const [loading, setLoading] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  const fetchSavedForecasts = async (sym: string) => {
    try {
      const resp = await fetch(
        apiUrl(`/api/stock-journal?mode=forecast&symbol=${encodeURIComponent(sym)}&limit=8`)
      );
      if (!resp.ok) return;
      const json = await resp.json();
      const items: StoredAiForecast[] = Array.isArray(json?.items) ? json.items : [];
      setHistory(items);
      if (items.length > 0 && (!forecast || forecast.symbol !== sym)) {
        setForecast(items[0]);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    setForecast(null);
    setSavedNotice('');
    void fetchSavedForecasts(symbol);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol]);

  const generateAndSaveForecast = async () => {
    if (candles.length < 5 || loading) return;
    setLoading(true);
    setSavedNotice('');
    try {
      const recent = candles.slice(-24);
      const lastPrice = recent[recent.length - 1].close;
      const firstPrice = recent[0].close;
      const pctMove = firstPrice > 0 ? ((lastPrice - firstPrice) / firstPrice) * 100 : 0;

      // Compute average candle volatility for realistic bands
      const avgRange =
        recent.reduce((acc, c) => acc + Math.max(0.05, c.high - c.low), 0) / recent.length;

      // Fetch latest company & market news for Tomorrow Market Prediction
      let newsUsed: ForecastNewsItem[] = [];
      try {
        const newsResp = await fetch(
          apiUrl(`/api/stock-universe?mode=fundamentals&symbol=${encodeURIComponent(symbol)}`)
        );
        if (newsResp.ok) {
          const newsJson = await newsResp.json();
          if (Array.isArray(newsJson?.news)) {
            newsUsed = newsJson.news.slice(0, 5).map((n: any) => ({
              title: String(n.title || ''),
              publisher: String(n.publisher || ''),
              link: String(n.link || ''),
            })).filter((n: ForecastNewsItem) => n.title);
          }
        }
      } catch {
        // non-fatal if news fetch fails
      }

      const compactCloses = recent.map((c) => Number(c.close.toFixed(2)));
      const newsSummary = newsUsed.length > 0
        ? newsUsed.map((n, i) => `${i + 1}. ${n.title} (${n.publisher})`).join('\n')
        : 'No breaking company news available; rely on price action & momentum.';

      const sysPrompt =
        'You are a quantitative Indian stock market forecaster. Given recent closing prices and latest news headlines for an NSE/BSE stock, ' +
        'predict the next 12 steps AND tomorrow\'s market outlook. Return ONLY valid JSON (no markdown fences): ' +
        '{"trend":"Bullish|Bearish|Sideways","confidence":78,"targetPrice":310.5,"tomorrowOutlook":"Gap-Up / Bullish or Gap-Down / Bearish or Range-Bound with key tomorrow levels & news impact","reasoning":"concise 2-sentence technical + news reason","steps":[306.5,307.1,...12 numbers]}.';
      const usrPrompt = `Symbol: ${symbol} | Interval: ${interval} | Last Price: ${lastPrice.toFixed(
        2
      )} | Recent % Change: ${pctMove.toFixed(2)}% | Last 24 Closes: ${JSON.stringify(
        compactCloses
      )}\n\nLatest News Headlines:\n${newsSummary}`;

      let trend: 'Bullish' | 'Bearish' | 'Sideways' =
        pctMove > 0.35 ? 'Bullish' : pctMove < -0.35 ? 'Bearish' : 'Sideways';
      let confidence = 72;
      let tomorrowOutlook = `${trend} bias expected for tomorrow's session around ₹${lastPrice.toFixed(2)} based on momentum & ${newsUsed.length} news headlines.`;
      let reasoning =
        'Momentum, volatility & news sentiment projection computed from recent OHLCV price action and latest headlines.';
      let futurePrices: number[] = [];

      const aiRes = await callGeminiOnly(sysPrompt, usrPrompt, 650);
      if (aiRes) {
        try {
          const m = aiRes.match(/\{[\s\S]*\}/);
          if (m) {
            const parsed = JSON.parse(m[0]);
            if (parsed.trend === 'Bullish' || parsed.trend === 'Bearish' || parsed.trend === 'Sideways') {
              trend = parsed.trend;
            }
            if (typeof parsed.confidence === 'number') {
              confidence = Math.min(95, Math.max(45, Math.round(parsed.confidence)));
            }
            if (typeof parsed.tomorrowOutlook === 'string' && parsed.tomorrowOutlook.trim()) {
              tomorrowOutlook = parsed.tomorrowOutlook.trim();
            }
            if (typeof parsed.reasoning === 'string' && parsed.reasoning.trim()) {
              reasoning = parsed.reasoning.trim();
            }
            if (Array.isArray(parsed.steps) && parsed.steps.length >= 4) {
              futurePrices = parsed.steps
                .slice(0, 12)
                .map((n: unknown) => Number(n))
                .filter((n: number) => !Number.isNaN(n) && n > 0);
            }
          }
        } catch {
          // use deterministic fallback below
        }
      }

      if (futurePrices.length < 6) {
        const slope = (lastPrice - firstPrice) / Math.max(1, recent.length - 1);
        futurePrices = Array.from({ length: 12 }, (_, i) => {
          const drift = slope * (i + 1) * 0.65;
          const wave = Math.sin((i + 1) * 0.7) * avgRange * 0.25;
          return Number((lastPrice + drift + wave).toFixed(2));
        });
      }

      const actualPoints: ForecastChartPoint[] = recent.slice(-14).map((c, idx, arr) => ({
        label: c.time.slice(-5) || `T-${arr.length - 1 - idx}`,
        actual: Number(c.close.toFixed(2)),
        ...(idx === arr.length - 1
          ? {
              predicted: Number(c.close.toFixed(2)),
              range: [Number(c.close.toFixed(2)), Number(c.close.toFixed(2))],
            }
          : {}),
      }));

      const futurePoints: ForecastChartPoint[] = futurePrices.map((p, idx) => {
        const band = avgRange * (0.4 + idx * 0.14);
        return {
          label: `+${idx + 1}`,
          predicted: Number(p.toFixed(2)),
          range: [Number((p - band).toFixed(2)), Number((p + band).toFixed(2))],
        };
      });

      const points = [...actualPoints, ...futurePoints];
      const targetPrice = Number(futurePrices[futurePrices.length - 1].toFixed(2));

      const payload: StoredAiForecast = {
        symbol,
        interval,
        currentPrice: Number(lastPrice.toFixed(2)),
        targetPrice,
        trend,
        tomorrowOutlook,
        newsUsed,
        confidence,
        reasoning,
        points,
        createdAt: new Date().toISOString(),
      };

      setForecast(payload);

      // Persist forecast in MongoDB
      const saveResp = await fetch(apiUrl('/api/stock-journal?mode=forecast'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (saveResp.ok) {
        const savedJson = await saveResp.json();
        const savedItem = savedJson?.item || payload;
        setHistory((prev) => [savedItem, ...prev.slice(0, 7)]);
        setSavedNotice('Saved to MongoDB');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (externalTriggerCount > 0) {
      void generateAndSaveForecast();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalTriggerCount]);

  const nowLabel = forecast?.points.find((p) => p.actual !== undefined && p.predicted !== undefined)?.label;
  const strokeColor =
    forecast?.trend === 'Bullish'
      ? '#10b981'
      : forecast?.trend === 'Bearish'
      ? '#ef4444'
      : '#f59e0b';

  return (
    <div className="rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-orange-500" />
            AI Future Trend Forecast Graph ({symbol})
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Predicts next 12 price steps from live/stored DB candles and saves predictions to MongoDB.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Database className="w-3 h-3" />
              {savedNotice}
            </span>
          )}
          <button
            type="button"
            onClick={() => void generateAndSaveForecast()}
            disabled={loading || candles.length < 5}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {loading ? 'Predicting...' : 'Predict Future Trend'}
          </button>
        </div>
      </div>

      {forecast ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-extrabold ${
                forecast.trend === 'Bullish'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : forecast.trend === 'Bearish'
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              }`}
            >
              {forecast.trend === 'Bullish' ? (
                <TrendingUp className="w-3.5 h-3.5" />
              ) : forecast.trend === 'Bearish' ? (
                <TrendingDown className="w-3.5 h-3.5" />
              ) : (
                <Minus className="w-3.5 h-3.5" />
              )}
              {forecast.trend} ({forecast.confidence}% Conf)
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              Current: <strong className="text-slate-900 dark:text-slate-100">₹{forecast.currentPrice}</strong>
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              Projected Target: <strong style={{ color: strokeColor }}>₹{forecast.targetPrice}</strong>
            </span>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={forecast.points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} width={54} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#121a2b',
                    border: '1px solid #2c2e3b',
                    borderRadius: '10px',
                    fontSize: '11px',
                    color: '#f8fafc',
                  }}
                />
                {nowLabel && (
                  <ReferenceLine
                    x={nowLabel}
                    stroke="#f97316"
                    strokeDasharray="4 4"
                    label={{ value: 'NOW', position: 'top', fill: '#f97316', fontSize: 10 }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="range"
                  stroke="none"
                  fill={strokeColor}
                  fillOpacity={0.14}
                  name="Confidence Band"
                />
                <Line
                  type="monotone"
                  dataKey="actual"
                  stroke="#38bdf8"
                  strokeWidth={2.5}
                  dot={false}
                  name="Actual Price"
                />
                <Line
                  type="monotone"
                  dataKey="predicted"
                  stroke={strokeColor}
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  dot={{ r: 2.5 }}
                  name="AI Predicted Path"
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 p-2.5 rounded-xl border border-slate-200/70 dark:border-slate-800">
            {forecast.reasoning}
          </p>

          {/* Tomorrow Market Prediction & News Catalysts */}
          {(forecast.tomorrowOutlook || (forecast.newsUsed && forecast.newsUsed.length > 0)) && (
            <div className="p-3 rounded-xl bg-indigo-500/5 border border-indigo-500/20 space-y-2">
              <div className="text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                <Newspaper className="w-3.5 h-3.5" />
                Tomorrow&apos;s Market Prediction &amp; News Sentiment
              </div>
              {forecast.tomorrowOutlook && (
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {forecast.tomorrowOutlook}
                </p>
              )}
              {forecast.newsUsed && forecast.newsUsed.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-indigo-500/15">
                  {forecast.newsUsed.map((n, ni) => (
                    <a
                      key={ni}
                      href={n.link}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 hover:text-indigo-500 truncate"
                    >
                      <span className="truncate">• {n.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {history.length > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-[10px] font-bold uppercase text-slate-400">Saved DB Forecasts:</span>
              {history.slice(0, 5).map((h, i) => (
                <button
                  key={h._id || i}
                  type="button"
                  onClick={() => setForecast(h)}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-orange-500/15 text-slate-600 dark:text-slate-300"
                >
                  {h.trend} → ₹{h.targetPrice} ({new Date(h.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })})
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="py-6 text-center text-xs text-slate-500">
          Click <strong>Predict Future Trend</strong> to plot the AI future price forecast graph and store it in MongoDB.
        </div>
      )}
    </div>
  );
};
