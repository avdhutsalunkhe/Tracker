import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  createChart,
  createSeriesMarkers,
  CandlestickSeries,
  BarSeries,
  LineSeries,
  AreaSeries,
  BaselineSeries,
  HistogramSeries,
  ColorType,
  CrosshairMode,
  PriceScaleMode,
  UTCTimestamp,
  IChartApi,
  ISeriesApi,
} from 'lightweight-charts';
import { useTheme } from '../../context/ThemeContext';
import {
  Candle,
  ChartStyleType,
  IndicatorConfig,
  transformCandlesForStyle,
  calcEma,
  calcSma,
  calcBollinger,
  calcVwap,
  calcSupertrend,
  detectCandlestickPatterns,
  getIndianMarketStatus,
} from '../../lib/stockIndicators';
import {
  DrawingToolId,
  ChartDrawing,
  DrawingAnchor,
  MagnetMode,
} from './DrawingToolbar';
import { Maximize2, Minimize2, Camera } from 'lucide-react';

export type PriceScaleType = 'normal' | 'log' | 'percent' | 'indexed';

export interface CompareOverlayData {
  symbol: string;
  color: string;
  candles: Candle[];
}

interface ProCandlestickChartProps {
  candles: Candle[];
  symbol: string;
  shortName?: string;
  isIntraday: boolean;
  chartStyle: ChartStyleType;
  indicators: IndicatorConfig;
  priceScaleMode: PriceScaleType;
  invertScale: boolean;
  timezone: 'Asia/Kolkata' | 'UTC' | 'America/New_York';
  compareOverlays?: CompareOverlayData[];
  activeTool: DrawingToolId;
  magnetMode: MagnetMode;
  stayInDrawingMode: boolean;
  lockAllDrawings: boolean;
  hideAllDrawings: boolean;
  drawings: ChartDrawing[];
  onAddDrawing: (d: ChartDrawing) => void;
  onToolComplete: () => void;
  onQuickOrder?: (side: 'BUY' | 'SELL', price: number) => void;
  onCrosshairData?: (bar: Candle | null) => void;
  height?: number;
  compact?: boolean;
}

export const ProCandlestickChart: React.FC<ProCandlestickChartProps> = ({
  candles,
  symbol,
  shortName,
  isIntraday,
  chartStyle,
  indicators,
  priceScaleMode,
  invertScale,
  timezone,
  compareOverlays = [],
  activeTool,
  magnetMode,
  stayInDrawingMode,
  lockAllDrawings,
  hideAllDrawings,
  drawings,
  onAddDrawing,
  onToolComplete,
  onQuickOrder,
  onCrosshairData,
  height = 420,
  compact = false,
}) => {
  const { theme } = useTheme();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<any> | null>(null);
  const lastSymbolTfRef = useRef<string>('');
  const savedRangeRef = useRef<{ from: number; to: number } | null>(null);
  const prevLenRef = useRef<number>(0);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoverBar, setHoverBar] = useState<Candle | null>(null);
  const [renderTick, setRenderTick] = useState(0);

  // Active drawing draft state
  const [draftPoints, setDraftPoints] = useState<DrawingAnchor[]>([]);
  const [cursorAnchor, setCursorAnchor] = useState<DrawingAnchor | null>(null);
  const isBrushingRef = useRef(false);

  const transformed = useMemo(
    () => transformCandlesForStyle(candles, chartStyle),
    [candles, chartStyle]
  );

  const marketStatus = useMemo(() => getIndianMarketStatus(), []);
  const latestBar = transformed.length > 0 ? transformed[transformed.length - 1] : null;
  const activeBar = hoverBar || latestBar;

  const indicatorReadouts = useMemo(() => {
    if (transformed.length === 0) return null;
    const closes = transformed.map((c) => c.close);
    const ema9 = calcEma(closes, 9);
    const ema20 = calcEma(closes, 20);
    const vwap = calcVwap(transformed);
    return {
      ema9: ema9[ema9.length - 1],
      ema20: ema20[ema20.length - 1],
      vwap: vwap[vwap.length - 1],
    };
  }, [transformed]);

  // Fullscreen handler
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

  // Snapshot PNG export
  const handleSnapshot = () => {
    if (!chartRef.current) return;
    try {
      const canvas: HTMLCanvasElement = (chartRef.current as any).takeScreenshot();
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${symbol}_${chartStyle}_${new Date().toISOString().slice(0, 10)}.png`;
      a.click();
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      setTimeout(() => {
        if (containerRef.current && chartRef.current) {
          chartRef.current.applyOptions({
            width: containerRef.current.clientWidth,
            height: document.fullscreenElement ? window.innerHeight - 100 : height,
          });
          chartRef.current.timeScale().fitContent();
          setRenderTick((t) => t + 1);
        }
      }, 60);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [height]);

  // Build / rebuild chart
  useEffect(() => {
    const container = containerRef.current;
    if (!container || transformed.length === 0) return;
    const isDark = theme === 'dark';

    const scaleModeMap: Record<PriceScaleType, PriceScaleMode> = {
      normal: PriceScaleMode.Normal,
      log: PriceScaleMode.Logarithmic,
      percent: PriceScaleMode.Percentage,
      indexed: PriceScaleMode.IndexedTo100,
    };

    const curKey = `${symbol}|${isIntraday}`;
    const isSameSymbolTf = lastSymbolTfRef.current === curKey;
    const prevLen = isSameSymbolTf ? prevLenRef.current : 0;
    if (isSameSymbolTf && chartRef.current) {
      try {
        const curRange = chartRef.current.timeScale().getVisibleLogicalRange();
        if (curRange) {
          const delta = Math.max(0, transformed.length - prevLen);
          const wasAtLiveEdge = prevLen > 0 && curRange.to >= prevLen - 2;
          savedRangeRef.current = wasAtLiveEdge && delta > 0
            ? { from: curRange.from + delta, to: curRange.to + delta }
            : { from: curRange.from, to: curRange.to };
        }
      } catch {
        // ignore
      }
    } else {
      savedRangeRef.current = null;
      lastSymbolTfRef.current = curKey;
    }
    prevLenRef.current = transformed.length;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: document.fullscreenElement ? window.innerHeight - 100 : height,
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        mouseWheel: true,
        pinch: true,
        axisPressedMouseMove: { time: true, price: true },
        axisDoubleClickReset: { time: true, price: true },
      },
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0f172a' : '#ffffff' },
        textColor: isDark ? '#94a3b8' : '#475569',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.06)' },
        horzLines: { color: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.06)' },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: {
        borderColor: isDark ? '#1e293b' : '#e2e8f0',
        mode: scaleModeMap[priceScaleMode],
        invertScale,
        autoScale: true,
        scaleMargins: { top: 0.08, bottom: indicators.volume ? 0.22 : 0.08 },
      },
      timeScale: {
        borderColor: isDark ? '#1e293b' : '#e2e8f0',
        timeVisible: isIntraday,
        secondsVisible: true,
        tickMarkFormatter: (time: UTCTimestamp) => {
          const d = new Date(Number(time) * 1000);
          if (isIntraday) {
            return d.toLocaleTimeString('en-IN', {
              timeZone: timezone,
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            });
          }
          return d.toLocaleDateString('en-IN', {
            timeZone: timezone,
            day: '2-digit',
            month: 'short',
          });
        },
      },
      localization: {
        locale: 'en-IN',
        priceFormatter: (p: number) =>
          priceScaleMode === 'percent'
            ? `${p.toFixed(2)}%`
            : `₹${p.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        timeFormatter: (time: UTCTimestamp) => {
          const d = new Date(Number(time) * 1000);
          return d.toLocaleString('en-IN', {
            timeZone: timezone,
            day: '2-digit',
            month: 'short',
            ...(isIntraday ? { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false } : {}),
          });
        },
      },
    });

    chartRef.current = chart;

    // 1. Main Series based on Chart Style
    let mainSeries: ISeriesApi<any>;
    if (chartStyle === 'bars') {
      mainSeries = chart.addSeries(BarSeries, {
        upColor: '#10b981',
        downColor: '#ef4444',
      });
      mainSeries.setData(
        transformed.map((b) => ({
          time: b.ts as UTCTimestamp,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      );
    } else if (chartStyle === 'line') {
      mainSeries = chart.addSeries(LineSeries, { color: '#6366f1', lineWidth: 2 });
      mainSeries.setData(
        transformed.map((b) => ({ time: b.ts as UTCTimestamp, value: b.close }))
      );
    } else if (chartStyle === 'area') {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: '#6366f1',
        topColor: 'rgba(99, 102, 241, 0.3)',
        bottomColor: 'rgba(99, 102, 241, 0.0)',
      });
      mainSeries.setData(
        transformed.map((b) => ({ time: b.ts as UTCTimestamp, value: b.close }))
      );
    } else if (chartStyle === 'baseline') {
      const baseVal = transformed[0]?.open || 0;
      mainSeries = chart.addSeries(BaselineSeries, {
        baseValue: { type: 'price', price: baseVal },
        topLineColor: '#10b981',
        topFillColor1: 'rgba(16, 185, 129, 0.25)',
        topFillColor2: 'rgba(16, 185, 129, 0.0)',
        bottomLineColor: '#ef4444',
        bottomFillColor1: 'rgba(239, 68, 68, 0.0)',
        bottomFillColor2: 'rgba(239, 68, 68, 0.25)',
      });
      mainSeries.setData(
        transformed.map((b) => ({ time: b.ts as UTCTimestamp, value: b.close }))
      );
    } else {
      const isHollow = chartStyle === 'hollow';
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: isHollow ? 'transparent' : '#10b981',
        downColor: '#ef4444',
        borderVisible: true,
        borderUpColor: '#10b981',
        borderDownColor: '#ef4444',
        wickUpColor: '#10b981',
        wickDownColor: '#ef4444',
      });
      mainSeries.setData(
        transformed.map((b) => ({
          time: b.ts as UTCTimestamp,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      );
    }
    mainSeriesRef.current = mainSeries;

    // 2. Candlestick Pattern Markers
    if (indicators.patterns && chartStyle !== 'line' && chartStyle !== 'area') {
      const patterns = detectCandlestickPatterns(transformed);
      if (patterns.length > 0) {
        createSeriesMarkers(
          mainSeries,
          patterns.map((p) => ({
            time: p.ts as UTCTimestamp,
            position: p.bullish ? 'belowBar' : 'aboveBar',
            color: p.bullish ? '#10b981' : '#ef4444',
            shape: p.bullish ? 'arrowUp' : 'arrowDown',
            text: p.label,
          }))
        );
      }
    }

    // 3. Volume Histogram
    if (indicators.volume) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
      });
      chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      volSeries.setData(
        transformed.map((b) => ({
          time: b.ts as UTCTimestamp,
          value: b.volume,
          color:
            b.close >= b.open ? 'rgba(16, 185, 129, 0.32)' : 'rgba(239, 68, 68, 0.32)',
        }))
      );
    }

    // 4. Overlay Indicators
    const closes = transformed.map((c) => c.close);

    const addLineOverlay = (vals: Array<number | null>, color: string, lineStyle = 0) => {
      const s = chart.addSeries(LineSeries, {
        color,
        lineWidth: 1.5 as any,
        lineStyle,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      s.setData(
        transformed
          .map((b, i) => (vals[i] != null ? { time: b.ts as UTCTimestamp, value: vals[i] as number } : null))
          .filter((x): x is { time: UTCTimestamp; value: number } => x !== null)
      );
    };

    if (indicators.ema9) addLineOverlay(calcEma(closes, 9), '#0ea5e9');
    if (indicators.ema20) addLineOverlay(calcEma(closes, 20), '#f59e0b');
    if (indicators.ema50) addLineOverlay(calcEma(closes, 50), '#ec4899');
    if (indicators.sma20) addLineOverlay(calcSma(closes, 20), '#14b8a6');
    if (indicators.vwap) addLineOverlay(calcVwap(transformed), '#a855f7', 2);
    if (indicators.supertrend) addLineOverlay(calcSupertrend(transformed), '#22c55e', 1);
    if (indicators.bbands) {
      const bb = calcBollinger(closes, 20, 2);
      addLineOverlay(bb.upper, 'rgba(99, 102, 241, 0.6)');
      addLineOverlay(bb.lower, 'rgba(99, 102, 241, 0.6)');
    }

    // 5. Compare Symbol Overlays (scaled to primary asset start price for relative comparison)
    if (compareOverlays.length > 0 && transformed.length > 0) {
      const basePrimary = transformed[0].close || 1;
      for (const ov of compareOverlays) {
        if (ov.candles.length === 0) continue;
        const baseOv = ov.candles[0].close || 1;
        const s = chart.addSeries(LineSeries, {
          color: ov.color,
          lineWidth: 2,
          priceLineVisible: false,
        });
        s.setData(
          ov.candles.map((c) => ({
            time: c.ts as UTCTimestamp,
            value: Number(((c.close / baseOv) * basePrimary).toFixed(2)),
          }))
        );
      }
    }

    if (savedRangeRef.current) {
      try {
        chart.timeScale().setVisibleLogicalRange(savedRangeRef.current);
      } catch {
        chart.timeScale().fitContent();
      }
    } else {
      chart.timeScale().fitContent();
    }

    const barMap = new Map<number, Candle>();
    transformed.forEach((b) => barMap.set(b.ts, b));

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoverBar(null);
        onCrosshairData?.(null);
        return;
      }
      const found = barMap.get(Number(param.time)) || null;
      setHoverBar(found);
      onCrosshairData?.(found);
    });

    chart.timeScale().subscribeVisibleTimeRangeChange(() => {
      setRenderTick((t) => t + 1);
    });

    const handleResize = () => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
        setRenderTick((t) => t + 1);
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
    };
  }, [
    transformed,
    theme,
    isIntraday,
    chartStyle,
    indicators,
    priceScaleMode,
    invertScale,
    timezone,
    compareOverlays,
    height,
  ]);

  // Helper: Convert pointer event -> (ts, price) with optional OHLC Magnet snap
  const pointerToAnchor = useCallback(
    (clientX: number, clientY: number): DrawingAnchor | null => {
      const container = containerRef.current;
      const chart = chartRef.current;
      const series = mainSeriesRef.current;
      if (!container || !chart || !series || transformed.length === 0) return null;

      const rect = container.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      const timeVal = chart.timeScale().coordinateToTime(x);
      const rawPrice = series.coordinateToPrice(y);
      if (rawPrice == null) return null;
      let priceVal = Number(rawPrice);

      let ts = timeVal != null ? Number(timeVal) : transformed[transformed.length - 1].ts;

      if (magnetMode !== 'off') {
        let nearest = transformed[0];
        let minDiff = Math.abs(nearest.ts - ts);
        for (const c of transformed) {
          const d = Math.abs(c.ts - ts);
          if (d < minDiff) {
            minDiff = d;
            nearest = c;
          }
        }
        const candidates = [nearest.open, nearest.high, nearest.low, nearest.close];
        let bestP = candidates[0];
        let bestDist = Math.abs(bestP - priceVal);
        for (const cp of candidates) {
          const dist = Math.abs(cp - priceVal);
          if (dist < bestDist) {
            bestDist = dist;
            bestP = cp;
          }
        }
        if (magnetMode === 'strong' || bestDist / Math.max(1, priceVal) < 0.015) {
          priceVal = bestP;
          ts = nearest.ts;
        }
      }

      return { ts, price: Number(priceVal.toFixed(2)) };
    },
    [transformed, magnetMode]
  );

  // Convert (ts, price) -> SVG (x, y)
  const anchorToPixel = useCallback(
    (a: DrawingAnchor): { x: number; y: number } | null => {
      const chart = chartRef.current;
      const series = mainSeriesRef.current;
      if (!chart || !series) return null;
      const x = chart.timeScale().timeToCoordinate(a.ts as UTCTimestamp);
      const y = series.priceToCoordinate(a.price as any);
      if (x == null || y == null) return null;
      return { x: Number(x), y: Number(y) };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [renderTick, transformed]
  );

  const isSingleClickTool = (t: DrawingToolId) =>
    t === 'horizontal' ||
    t === 'vertical' ||
    t === 'cross_line' ||
    t === 'text' ||
    t === 'callout' ||
    t === 'price_label' ||
    t === 'arrow';

  const isFreehandTool = (t: DrawingToolId) => t === 'brush' || t === 'highlighter';

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === 'cursor' || lockAllDrawings) return;
    const anchor = pointerToAnchor(e.clientX, e.clientY);
    if (!anchor) return;

    if (isFreehandTool(activeTool)) {
      isBrushingRef.current = true;
      setDraftPoints([anchor]);
      return;
    }

    if (isSingleClickTool(activeTool)) {
      let labelText = '';
      if (activeTool === 'text' || activeTool === 'callout') {
        labelText = window.prompt('Enter annotation text:', 'Key Level') || 'Note';
      }
      onAddDrawing({
        id: `drw-${Date.now()}`,
        tool: activeTool,
        name: `${activeTool.replace('_', ' ')} @ ₹${anchor.price}`,
        points: [anchor],
        color: '#6366f1',
        text: labelText,
      });
      if (!stayInDrawingMode) onToolComplete();
      return;
    }

    if (draftPoints.length === 0) {
      setDraftPoints([anchor]);
      setCursorAnchor(anchor);
    } else {
      const nextPoints = [...draftPoints, anchor];
      const required = activeTool === 'elliott_wave' ? 5 : activeTool === 'abcd' ? 4 : 2;
      if (nextPoints.length >= required) {
        if (activeTool !== 'measure') {
          onAddDrawing({
            id: `drw-${Date.now()}`,
            tool: activeTool,
            name: `${activeTool.replace('_', ' ')} (${nextPoints.length} pts)`,
            points: nextPoints,
            color:
              activeTool === 'long_pos'
                ? '#10b981'
                : activeTool === 'short_pos'
                ? '#ef4444'
                : '#0ea5e9',
          });
        }
        setDraftPoints([]);
        setCursorAnchor(null);
        if (!stayInDrawingMode && activeTool !== 'measure') onToolComplete();
      } else {
        setDraftPoints(nextPoints);
      }
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === 'cursor') return;
    const anchor = pointerToAnchor(e.clientX, e.clientY);
    if (!anchor) return;
    if (isBrushingRef.current && isFreehandTool(activeTool)) {
      setDraftPoints((prev) => [...prev, anchor]);
    } else if (draftPoints.length > 0) {
      setCursorAnchor(anchor);
    }
  };

  const handleSvgPointerUp = () => {
    if (isBrushingRef.current && isFreehandTool(activeTool) && draftPoints.length > 1) {
      onAddDrawing({
        id: `drw-${Date.now()}`,
        tool: activeTool,
        name: activeTool === 'highlighter' ? 'Highlighter Stroke' : 'Brush Stroke',
        points: draftPoints,
        color: activeTool === 'highlighter' ? 'rgba(250, 204, 21, 0.45)' : '#f59e0b',
      });
      isBrushingRef.current = false;
      setDraftPoints([]);
      if (!stayInDrawingMode) onToolComplete();
    }
  };

  const renderDrawingSvg = (d: ChartDrawing, isDraft = false) => {
    if (d.hidden) return null;
    const pts = d.points.map(anchorToPixel).filter((p): p is { x: number; y: number } => p !== null);
    if (pts.length === 0) return null;
    const p1 = pts[0];
    const p2 = pts[pts.length - 1];

    if (d.tool === 'horizontal') {
      return (
        <g key={d.id}>
          <line x1={0} x2="100%" y1={p1.y} y2={p1.y} stroke={d.color} strokeWidth={1.5} strokeDasharray="4 4" />
          <text x={8} y={p1.y - 4} fill={d.color} fontSize={10} fontWeight="bold">
            ₹{d.points[0].price.toFixed(2)}
          </text>
        </g>
      );
    }

    if (d.tool === 'vertical') {
      return <line key={d.id} x1={p1.x} x2={p1.x} y1={0} y2="100%" stroke={d.color} strokeWidth={1.5} strokeDasharray="4 4" />;
    }

    if (d.tool === 'cross_line') {
      return (
        <g key={d.id}>
          <line x1={0} x2="100%" y1={p1.y} y2={p1.y} stroke={d.color} strokeWidth={1.2} strokeDasharray="3 3" />
          <line x1={p1.x} x2={p1.x} y1={0} y2="100%" stroke={d.color} strokeWidth={1.2} strokeDasharray="3 3" />
        </g>
      );
    }

    if (d.tool === 'text' || d.tool === 'callout' || d.tool === 'price_label' || d.tool === 'arrow') {
      const label =
        d.tool === 'price_label'
          ? `₹${d.points[0].price.toFixed(2)}`
          : d.tool === 'arrow'
          ? '▲'
          : d.text || 'Note';
      return (
        <g key={d.id}>
          <rect x={p1.x - 4} y={p1.y - 16} width={Math.max(48, label.length * 7)} height={18} rx={4} fill="#4f46e5" />
          <text x={p1.x + 2} y={p1.y - 3} fill="#ffffff" fontSize={10} fontWeight="bold">
            {label}
          </text>
        </g>
      );
    }

    if (d.tool === 'brush' || d.tool === 'highlighter') {
      const poly = pts.map((p) => `${p.x},${p.y}`).join(' ');
      return (
        <polyline
          key={d.id}
          points={poly}
          fill="none"
          stroke={d.color}
          strokeWidth={d.tool === 'highlighter' ? 12 : 2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    }

    if (pts.length < 2) return null;

    if (d.tool === 'rect' || d.tool === 'gann_box' || d.tool === 'price_range' || d.tool === 'date_range') {
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const w = Math.abs(p2.x - p1.x);
      const h = Math.abs(p2.y - p1.y);
      const pDiff = d.points[1].price - d.points[0].price;
      const pct = d.points[0].price > 0 ? (pDiff / d.points[0].price) * 100 : 0;
      return (
        <g key={d.id}>
          <rect x={x} y={y} width={w} height={h} fill="rgba(99, 102, 241, 0.14)" stroke={d.color} strokeWidth={1.5} />
          <text x={x + 6} y={y + 14} fill={d.color} fontSize={10} fontWeight="bold">
            {pDiff >= 0 ? '+' : ''}₹{pDiff.toFixed(2)} ({pct.toFixed(2)}%)
          </text>
        </g>
      );
    }

    if (d.tool === 'circle') {
      const r = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      return <circle key={d.id} cx={p1.x} cy={p1.y} r={r} fill="rgba(14, 165, 233, 0.12)" stroke={d.color} strokeWidth={1.5} />;
    }

    if (d.tool === 'fib_retracement' || d.tool === 'fib_extension') {
      const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
      const xLeft = Math.min(p1.x, p2.x);
      const xRight = Math.max(p1.x, p2.x);
      return (
        <g key={d.id}>
          {levels.map((lvl) => {
            const y = p1.y + (p2.y - p1.y) * lvl;
            const priceLvl = d.points[0].price + (d.points[1].price - d.points[0].price) * (1 - lvl);
            return (
              <g key={lvl}>
                <line x1={xLeft} x2={Math.max(xRight, xLeft + 120)} y1={y} y2={y} stroke="#f59e0b" strokeWidth={1} strokeDasharray="3 3" />
                <text x={xLeft + 4} y={y - 3} fill="#f59e0b" fontSize={9} fontWeight="bold">
                  {(lvl * 100).toFixed(1)}% (₹{priceLvl.toFixed(2)})
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    if (d.tool === 'long_pos' || d.tool === 'short_pos') {
      const x = Math.min(p1.x, p2.x);
      const w = Math.max(80, Math.abs(p2.x - p1.x));
      const isLong = d.tool === 'long_pos';
      const rewardH = Math.max(24, Math.abs(p2.y - p1.y));
      const riskH = rewardH * 0.5;
      return (
        <g key={d.id}>
          <rect
            x={x}
            y={isLong ? p1.y - rewardH : p1.y}
            width={w}
            height={rewardH}
            fill="rgba(16, 185, 129, 0.22)"
            stroke="#10b981"
          />
          <rect
            x={x}
            y={isLong ? p1.y : p1.y - riskH}
            width={w}
            height={riskH}
            fill="rgba(239, 68, 68, 0.22)"
            stroke="#ef4444"
          />
          <text x={x + 6} y={p1.y - 4} fill="#ffffff" fontSize={10} fontWeight="bold">
            {isLong ? 'LONG 1:2 R:R' : 'SHORT 1:2 R:R'}
          </text>
        </g>
      );
    }

    if (d.tool === 'measure') {
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const w = Math.abs(p2.x - p1.x);
      const h = Math.abs(p2.y - p1.y);
      const diff = d.points[1].price - d.points[0].price;
      const pct = d.points[0].price > 0 ? (diff / d.points[0].price) * 100 : 0;
      return (
        <g key={d.id}>
          <rect x={x} y={y} width={w} height={h} fill="rgba(14, 165, 233, 0.18)" stroke="#0ea5e9" strokeDasharray="4 2" />
          <rect x={x + 4} y={y + 4} width={155} height={20} rx={5} fill="#0f172a" />
          <text x={x + 10} y={y + 17} fill="#38bdf8" fontSize={10} fontWeight="bold">
            {diff >= 0 ? '+' : ''}₹{diff.toFixed(2)} ({pct.toFixed(2)}%)
          </text>
        </g>
      );
    }

    // Default: Trend line / Ray / Channel / Multi-point Pattern polyline
    const polyPts = pts.map((p) => `${p.x},${p.y}`).join(' ');
    return (
      <g key={d.id}>
        <polyline
          points={polyPts}
          fill="none"
          stroke={d.color}
          strokeWidth={isDraft ? 1.5 : 2}
          strokeDasharray={isDraft ? '4 4' : undefined}
        />
        {pts.map((pt, idx) => (
          <circle key={idx} cx={pt.x} cy={pt.y} r={3.5} fill={d.color} />
        ))}
      </g>
    );
  };

  const candleDelta = activeBar ? activeBar.close - activeBar.open : 0;
  const candlePct = activeBar && activeBar.open > 0 ? (candleDelta / activeBar.open) * 100 : 0;

  return (
    <div
      ref={wrapperRef}
      className="relative bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl p-3 sm:p-4 shadow-xs space-y-2"
    >
      {/* Top-Left Chart Legend & Quick Paper Buy/Sell */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-mono">
          <span className="font-sans font-extrabold text-xs text-slate-900 dark:text-slate-100">
            {symbol}
          </span>
          {!compact && shortName && (
            <span className="font-sans text-[10px] text-slate-400 hidden sm:inline">
              {shortName}
            </span>
          )}
          <span
            className={`font-sans text-[9px] font-bold px-1.5 py-0.5 rounded ${
              marketStatus.tone === 'open'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : marketStatus.tone === 'pre'
                ? 'bg-amber-500/15 text-amber-600'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
            }`}
          >
            {marketStatus.label}
          </span>
          {activeBar && (
            <>
              <span className="text-indigo-500 font-bold">
                {new Date(activeBar.ts * 1000).toLocaleString('en-IN', {
                  timeZone: timezone,
                  day: '2-digit',
                  month: 'short',
                  ...(isIntraday ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
                })}
              </span>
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
                  {candleDelta.toFixed(2)} / {candlePct.toFixed(2)}%)
                </span>
              </span>
              <span>
                <span className="text-slate-400">Vol </span>
                <span className="font-bold">{activeBar.volume.toLocaleString('en-IN')}</span>
              </span>
            </>
          )}
          {!compact && indicatorReadouts && (
            <span className="hidden md:inline text-[10px] text-slate-400">
              {indicators.ema9 && `EMA9: ${indicatorReadouts.ema9 ?? '--'} `}
              {indicators.ema20 && `EMA20: ${indicatorReadouts.ema20 ?? '--'} `}
              {indicators.vwap && `VWAP: ${indicatorReadouts.vwap ?? '--'}`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {onQuickOrder && activeBar && (
            <>
              <button
                type="button"
                onClick={() => onQuickOrder('BUY', activeBar.close)}
                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-extrabold shadow-2xs"
                title="One-Click Paper Buy"
              >
                BUY ₹{activeBar.close.toFixed(0)}
              </button>
              <button
                type="button"
                onClick={() => onQuickOrder('SELL', activeBar.close)}
                className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-extrabold shadow-2xs"
                title="One-Click Paper Sell"
              >
                SELL ₹{activeBar.close.toFixed(0)}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleSnapshot}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
            title="Download Chart Snapshot (PNG)"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Chart'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Chart + Interactive SVG Drawing Layer */}
      <div
        className="relative w-full rounded-xl overflow-hidden border border-slate-100 dark:border-slate-800"
        style={{ height: isFullscreen ? 'calc(100vh - 100px)' : `${height}px` }}
      >
        <div ref={containerRef} className="w-full h-full" />

        {/* Dedicated Zoom In / Zoom Out / Fit Controls */}
        <div className="absolute bottom-8 right-16 z-20 inline-flex items-center gap-1 rounded-xl bg-slate-900/80 text-white border border-slate-700/80 backdrop-blur-xs p-1 text-[11px] font-bold shadow-md">
          <button
            type="button"
            onClick={() => {
              const ts = chartRef.current?.timeScale();
              const r = ts?.getVisibleLogicalRange();
              if (!ts || !r) return;
              const span = r.to - r.from;
              const delta = Math.max(2, span * 0.2);
              const next = { from: r.from + delta, to: r.to };
              if (next.to - next.from >= 5) {
                savedRangeRef.current = next;
                ts.setVisibleLogicalRange(next);
              }
            }}
            title="Zoom In"
            className="w-6 h-6 rounded-lg hover:bg-slate-700 flex items-center justify-center"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => {
              const ts = chartRef.current?.timeScale();
              const r = ts?.getVisibleLogicalRange();
              if (!ts || !r) return;
              const span = r.to - r.from;
              const delta = Math.max(2, span * 0.25);
              const next = { from: r.from - delta, to: r.to + delta * 0.2 };
              savedRangeRef.current = next;
              ts.setVisibleLogicalRange(next);
            }}
            title="Zoom Out"
            className="w-6 h-6 rounded-lg hover:bg-slate-700 flex items-center justify-center"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => {
              savedRangeRef.current = null;
              chartRef.current?.timeScale().fitContent();
            }}
            title="Reset Zoom (Fit All)"
            className="px-1.5 h-6 rounded-lg hover:bg-slate-700 text-[10px]"
          >
            Fit
          </button>
        </div>

        {!hideAllDrawings && (
          <svg
            className={`absolute inset-0 w-full h-full ${
              activeTool === 'cursor' ? 'pointer-events-none' : 'cursor-crosshair pointer-events-auto'
            }`}
            onPointerDown={handleSvgPointerDown}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
          >
            {drawings.map((d) => renderDrawingSvg(d, false))}
            {draftPoints.length > 0 &&
              renderDrawingSvg(
                {
                  id: 'draft',
                  tool: activeTool,
                  name: 'Draft',
                  points: cursorAnchor ? [...draftPoints, cursorAnchor] : draftPoints,
                  color: '#38bdf8',
                },
                true
              )}
          </svg>
        )}
      </div>
    </div>
  );
};
