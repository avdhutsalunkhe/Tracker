export interface Candle {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type ChartStyleType =
  | 'candles'
  | 'hollow'
  | 'bars'
  | 'line'
  | 'area'
  | 'baseline'
  | 'heikin_ashi'
  | 'renko'
  | 'line_break'
  | 'kagi'
  | 'pnf';

export interface IndicatorConfig {
  ema9: boolean;
  ema20: boolean;
  ema50: boolean;
  sma20: boolean;
  bbands: boolean;
  vwap: boolean;
  supertrend: boolean;
  rsi: boolean;
  macd: boolean;
  volume: boolean;
  patterns: boolean;
}

export const DEFAULT_INDICATORS: IndicatorConfig = {
  ema9: true,
  ema20: true,
  ema50: false,
  sma20: false,
  bbands: false,
  vwap: true,
  supertrend: false,
  rsi: true,
  macd: false,
  volume: true,
  patterns: true,
};

export function dedupeSortCandles(candles: Candle[]): Candle[] {
  const sorted = [...candles].sort((a, b) => a.ts - b.ts);
  const out: Candle[] = [];
  let last = -1;
  for (const c of sorted) {
    if (c.ts > last) {
      out.push(c);
      last = c.ts;
    }
  }
  return out;
}

export function toHeikinAshi(candles: Candle[]): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const haOpen = i === 0 ? (c.open + c.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    out.push({
      ts: c.ts,
      open: Number(haOpen.toFixed(2)),
      high: Number(haHigh.toFixed(2)),
      low: Number(haLow.toFixed(2)),
      close: Number(haClose.toFixed(2)),
      volume: c.volume,
    });
  }
  return out;
}

export function toRenko(candles: Candle[]): Candle[] {
  if (candles.length === 0) return [];
  const avgRange =
    candles.reduce((s, c) => s + Math.max(0.01, c.high - c.low), 0) / candles.length;
  const brickSize = Math.max(avgRange * 0.6, candles[0].close * 0.0025);
  const out: Candle[] = [];
  let ref = candles[0].close;

  for (const c of candles) {
    const diff = c.close - ref;
    if (Math.abs(diff) >= brickSize) {
      const dir = diff > 0 ? 1 : -1;
      const open = ref;
      const close = ref + dir * Math.floor(Math.abs(diff) / brickSize) * brickSize;
      out.push({
        ts: c.ts,
        open: Number(open.toFixed(2)),
        high: Number(Math.max(open, close).toFixed(2)),
        low: Number(Math.min(open, close).toFixed(2)),
        close: Number(close.toFixed(2)),
        volume: c.volume,
      });
      ref = close;
    } else {
      out.push({
        ts: c.ts,
        open: Number(ref.toFixed(2)),
        high: Number(Math.max(ref, c.close).toFixed(2)),
        low: Number(Math.min(ref, c.close).toFixed(2)),
        close: Number(ref.toFixed(2)),
        volume: c.volume,
      });
    }
  }
  return out;
}

export function toLineBreak(candles: Candle[], lines = 3): Candle[] {
  if (candles.length === 0) return [];
  const out: Candle[] = [candles[0]];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const recent = out.slice(-lines);
    const maxH = Math.max(...recent.map((r) => Math.max(r.open, r.close)));
    const minL = Math.min(...recent.map((r) => Math.min(r.open, r.close)));
    const prev = out[out.length - 1];
    if (c.close > maxH) {
      out.push({ ts: c.ts, open: prev.close, high: c.close, low: prev.close, close: c.close, volume: c.volume });
    } else if (c.close < minL) {
      out.push({ ts: c.ts, open: prev.close, high: prev.close, low: c.close, close: c.close, volume: c.volume });
    }
  }
  return out.length > 0 ? out : candles;
}

export function toKagiOrPnf(candles: Candle[]): Candle[] {
  if (candles.length === 0) return [];
  const reversal = Math.max(candles[0].close * 0.004, 0.5);
  const out: Candle[] = [candles[0]];
  let dir = 1;
  let anchor = candles[0].close;

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    if (dir === 1) {
      if (c.close > anchor) {
        anchor = c.close;
        out.push({ ts: c.ts, open: out[out.length - 1].close, high: anchor, low: out[out.length - 1].close, close: anchor, volume: c.volume });
      } else if (anchor - c.close >= reversal) {
        dir = -1;
        out.push({ ts: c.ts, open: anchor, high: anchor, low: c.close, close: c.close, volume: c.volume });
        anchor = c.close;
      }
    } else {
      if (c.close < anchor) {
        anchor = c.close;
        out.push({ ts: c.ts, open: out[out.length - 1].close, high: out[out.length - 1].close, low: anchor, close: anchor, volume: c.volume });
      } else if (c.close - anchor >= reversal) {
        dir = 1;
        out.push({ ts: c.ts, open: anchor, high: c.close, low: anchor, close: c.close, volume: c.volume });
        anchor = c.close;
      }
    }
  }
  return out.length > 0 ? out : candles;
}

export function transformCandlesForStyle(candles: Candle[], style: ChartStyleType): Candle[] {
  const clean = dedupeSortCandles(candles);
  switch (style) {
    case 'heikin_ashi':
      return toHeikinAshi(clean);
    case 'renko':
      return toRenko(clean);
    case 'line_break':
      return toLineBreak(clean, 3);
    case 'kagi':
    case 'pnf':
      return toKagiOrPnf(clean);
    default:
      return clean;
  }
}

export function calcEma(values: number[], period: number): Array<number | null> {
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

export function calcSma(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = [];
  for (let i = 0; i < values.length; i++) {
    if (i < period - 1) {
      out.push(null);
    } else {
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += values[j];
      out.push(Number((sum / period).toFixed(2)));
    }
  }
  return out;
}

export function calcBollinger(values: number[], period = 20, mult = 2) {
  const mid = calcSma(values, period);
  const upper: Array<number | null> = [];
  const lower: Array<number | null> = [];
  for (let i = 0; i < values.length; i++) {
    const m = mid[i];
    if (m == null || i < period - 1) {
      upper.push(null);
      lower.push(null);
      continue;
    }
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = values[j] - m;
      sq += d * d;
    }
    const std = Math.sqrt(sq / period);
    upper.push(Number((m + mult * std).toFixed(2)));
    lower.push(Number((m - mult * std).toFixed(2)));
  }
  return { upper, mid, lower };
}

export function calcVwap(candles: Candle[]): number[] {
  let cumPV = 0;
  let cumVol = 0;
  return candles.map((c) => {
    const tp = (c.high + c.low + c.close) / 3;
    const vol = c.volume || 0;
    cumPV += tp * vol;
    cumVol += vol;
    return cumVol > 0 ? Number((cumPV / cumVol).toFixed(2)) : Number(c.close.toFixed(2));
  });
}

export function calcRsi(values: number[], period = 14): Array<number | null> {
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

export function calcMacd(values: number[]) {
  const ema12 = calcEma(values, 12);
  const ema26 = calcEma(values, 26);
  const macdLine = values.map((_, i) =>
    ema12[i] != null && ema26[i] != null ? Number(((ema12[i] as number) - (ema26[i] as number)).toFixed(2)) : 0
  );
  const signalLine = calcEma(macdLine, 9);
  const hist = macdLine.map((m, i) =>
    signalLine[i] != null ? Number((m - (signalLine[i] as number)).toFixed(2)) : 0
  );
  return { macdLine, signalLine, hist };
}

export function calcSupertrend(candles: Candle[], period = 10, mult = 3): Array<number | null> {
  if (candles.length < period) return candles.map(() => null);
  const trs: number[] = candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const pc = candles[i - 1].close;
    return Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc));
  });
  const atr = calcSma(trs, period);
  const out: Array<number | null> = [];
  let prevTrend = candles[0].close;
  let up = true;
  for (let i = 0; i < candles.length; i++) {
    const a = atr[i];
    if (a == null) {
      out.push(null);
      continue;
    }
    const hl2 = (candles[i].high + candles[i].low) / 2;
    const upperBand = hl2 + mult * a;
    const lowerBand = hl2 - mult * a;
    if (candles[i].close > prevTrend) up = true;
    else if (candles[i].close < prevTrend) up = false;
    prevTrend = up ? Math.max(lowerBand, prevTrend) : Math.min(upperBand, prevTrend);
    out.push(Number(prevTrend.toFixed(2)));
  }
  return out;
}

export interface DetectedPattern {
  ts: number;
  label: string;
  bullish: boolean;
}

export function detectCandlestickPatterns(candles: Candle[]): DetectedPattern[] {
  const found: DetectedPattern[] = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const p = candles[i - 1];
    const body = Math.abs(c.close - c.open);
    const range = Math.max(0.01, c.high - c.low);
    const upperWick = c.high - Math.max(c.open, c.close);
    const lowerWick = Math.min(c.open, c.close) - c.low;

    if (body / range < 0.12) {
      found.push({ ts: c.ts, label: 'Doji', bullish: c.close >= c.open });
    } else if (lowerWick > body * 2.1 && upperWick < body * 0.5) {
      found.push({ ts: c.ts, label: 'Hammer', bullish: true });
    } else if (upperWick > body * 2.1 && lowerWick < body * 0.5) {
      found.push({ ts: c.ts, label: 'Shooting Star', bullish: false });
    } else if (
      p.close < p.open &&
      c.close > c.open &&
      c.open <= p.close &&
      c.close >= p.open
    ) {
      found.push({ ts: c.ts, label: 'Bull Engulf', bullish: true });
    } else if (
      p.close > p.open &&
      c.close < c.open &&
      c.open >= p.close &&
      c.close <= p.open
    ) {
      found.push({ ts: c.ts, label: 'Bear Engulf', bullish: false });
    }
  }
  // Return latest 12 patterns to keep chart readable
  return found.slice(-12);
}

export function getIndianMarketStatus(): { label: string; tone: 'open' | 'pre' | 'closed' } {
  const now = new Date();
  const istStr = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata', hour12: false });
  const istDate = new Date(istStr);
  const day = istDate.getDay(); // 0=Sun, 6=Sat
  const mins = istDate.getHours() * 60 + istDate.getMinutes();

  if (day === 0 || day === 6) return { label: 'MARKET CLOSED', tone: 'closed' };
  if (mins >= 540 && mins < 555) return { label: 'PRE-MARKET', tone: 'pre' };
  if (mins >= 555 && mins <= 930) return { label: 'NSE OPEN', tone: 'open' };
  return { label: 'MARKET CLOSED', tone: 'closed' };
}
