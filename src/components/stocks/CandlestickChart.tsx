import React, { useEffect, useRef, useState } from 'react';
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
  CrosshairMode,
  UTCTimestamp,
  IChartApi,
} from 'lightweight-charts';
import { useTheme } from '../../context/ThemeContext';
import { Maximize2, Minimize2 } from 'lucide-react';

export interface OhlcChartBar {
  ts: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ema9?: number | null;
  ema20?: number | null;
  vwap?: number | null;
}

interface CandlestickChartProps {
  bars: OhlcChartBar[];
  symbol: string;
  isIntraday: boolean;
}

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  bars,
  symbol,
  isIntraday,
}) => {
  const { theme } = useTheme();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = async () => {
    const el = wrapperRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      chartRef.current?.timeScale().fitContent();
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      setTimeout(() => {
        if (containerRef.current && chartRef.current) {
          chartRef.current.applyOptions({
            width: containerRef.current.clientWidth,
            height: document.fullscreenElement ? window.innerHeight - 90 : 400,
          });
          chartRef.current.timeScale().fitContent();
        }
      }, 60);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const [showEma9, setShowEma9] = useState(true);
  const [showEma20, setShowEma20] = useState(true);
  const [showVwap, setShowVwap] = useState(true);

  const [hoverBar, setHoverBar] = useState<OhlcChartBar | null>(null);

  const latestBar = bars.length > 0 ? bars[bars.length - 1] : null;
  const activeBar = hoverBar || latestBar;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || bars.length === 0) return;

    const isDark = theme === 'dark';

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 400,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0f172a' : '#ffffff' },
        textColor: isDark ? '#94a3b8' : '#475569',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.06)' },
        horzLines: { color: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.06)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: isDark ? '#1e293b' : '#e2e8f0',
        scaleMargins: { top: 0.08, bottom: 0.22 },
      },
      timeScale: {
        borderColor: isDark ? '#1e293b' : '#e2e8f0',
        timeVisible: isIntraday,
        secondsVisible: false,
      },
      localization: {
        locale: 'en-IN',
        priceFormatter: (p: number) => `₹${p.toFixed(2)}`,
      },
    });

    chartRef.current = chart;

    // Deduplicate & sort timestamps strictly ascending (required by lightweight-charts)
    const uniqueBars: OhlcChartBar[] = [];
    let lastTs = -1;
    for (const b of [...bars].sort((a, b) => a.ts - b.ts)) {
      if (b.ts > lastTs) {
        uniqueBars.push(b);
        lastTs = b.ts;
      }
    }

    // 1. Candlestick Series
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#ef4444',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#ef4444',
    });

    candleSeries.setData(
      uniqueBars.map((b) => ({
        time: b.ts as UTCTimestamp,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );

    // 2. Volume Histogram Series (bottom 20%)
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });
    volumeSeries.setData(
      uniqueBars.map((b) => ({
        time: b.ts as UTCTimestamp,
        value: b.volume,
        color:
          b.close >= b.open
            ? 'rgba(16, 185, 129, 0.35)'
            : 'rgba(239, 68, 68, 0.35)',
      }))
    );

    // 3. EMA 9 Overlay
    if (showEma9) {
      const ema9Series = chart.addSeries(LineSeries, {
        color: '#0ea5e9',
        lineWidth: 1.5 as any,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      ema9Series.setData(
        uniqueBars
          .filter((b) => b.ema9 != null)
          .map((b) => ({ time: b.ts as UTCTimestamp, value: b.ema9 as number }))
      );
    }

    // 4. EMA 20 Overlay
    if (showEma20) {
      const ema20Series = chart.addSeries(LineSeries, {
        color: '#f59e0b',
        lineWidth: 1.5 as any,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      ema20Series.setData(
        uniqueBars
          .filter((b) => b.ema20 != null)
          .map((b) => ({ time: b.ts as UTCTimestamp, value: b.ema20 as number }))
      );
    }

    // 5. VWAP Overlay
    if (showVwap) {
      const vwapSeries = chart.addSeries(LineSeries, {
        color: '#a855f7',
        lineWidth: 2 as any,
        lineStyle: 2, // Dashed
        priceLineVisible: false,
        lastValueVisible: false,
      });
      vwapSeries.setData(
        uniqueBars
          .filter((b) => b.vwap != null)
          .map((b) => ({ time: b.ts as UTCTimestamp, value: b.vwap as number }))
      );
    }

    chart.timeScale().fitContent();

    // Crosshair hover readout
    const barByTs = new Map<number, OhlcChartBar>();
    uniqueBars.forEach((b) => barByTs.set(b.ts, b));

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoverBar(null);
        return;
      }
      const ts = Number(param.time);
      const found = barByTs.get(ts);
      setHoverBar(found || null);
    });

    const handleResize = () => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
      chartRef.current = null;
    };
  }, [bars, theme, isIntraday, showEma9, showEma20, showVwap]);

  const candleDelta = activeBar ? activeBar.close - activeBar.open : 0;
  const candlePct = activeBar && activeBar.open > 0 ? (candleDelta / activeBar.open) * 100 : 0;

  return (
    <div
      ref={wrapperRef}
      className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-4 shadow-xs space-y-3"
    >
      {/* Top OHLCV Legend & Indicator Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
          <span className="font-sans font-extrabold text-xs text-slate-900 dark:text-slate-100">
            {symbol}
          </span>
          {activeBar && (
            <>
              <span>
                <span className="text-slate-400">O </span>
                <span className="font-bold">₹{activeBar.open.toFixed(2)}</span>
              </span>
              <span>
                <span className="text-slate-400">H </span>
                <span className="font-bold text-emerald-500">₹{activeBar.high.toFixed(2)}</span>
              </span>
              <span>
                <span className="text-slate-400">L </span>
                <span className="font-bold text-rose-500">₹{activeBar.low.toFixed(2)}</span>
              </span>
              <span>
                <span className="text-slate-400">C </span>
                <span
                  className={`font-bold ${
                    candleDelta >= 0 ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  ₹{activeBar.close.toFixed(2)} ({candleDelta >= 0 ? '+' : ''}
                  {candlePct.toFixed(2)}%)
                </span>
              </span>
              <span>
                <span className="text-slate-400">Vol </span>
                <span className="font-bold">{activeBar.volume.toLocaleString('en-IN')}</span>
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setShowEma9((v) => !v)}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
              showEma9
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-600 dark:text-sky-400'
                : 'border-slate-200 dark:border-slate-700 text-slate-400'
            }`}
          >
            EMA 9
          </button>
          <button
            type="button"
            onClick={() => setShowEma20((v) => !v)}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
              showEma20
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-400'
                : 'border-slate-200 dark:border-slate-700 text-slate-400'
            }`}
          >
            EMA 20
          </button>
          <button
            type="button"
            onClick={() => setShowVwap((v) => !v)}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
              showVwap
                ? 'bg-purple-500/15 border-purple-500/40 text-purple-600 dark:text-purple-400'
                : 'border-slate-200 dark:border-slate-700 text-slate-400'
            }`}
          >
            VWAP
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Chart'}
          >
            {isFullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* TradingView Lightweight Candlestick Canvas */}
      <div
        ref={containerRef}
        className="w-full h-[400px] rounded-xl overflow-hidden border border-slate-100 dark:border-slate-800"
      />
    </div>
  );
};
