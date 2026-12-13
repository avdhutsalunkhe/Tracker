import {
  Candle,
  calcEma,
  calcVwap,
  calcRsi,
  calcBollinger,
} from './stockIndicators';

export type IntradayStrategyId =
  | 'momentum'
  | 'breakout'
  | 'scalping'
  | 'reversal'
  | 'orb'
  | 'ma_crossover'
  | 'first_hour_wick';

export interface StrategyEvaluation {
  id: IntradayStrategyId;
  strategyName: string;
  subStrategy: string;
  fitScore: number; // 0-100
  action: 'BUY' | 'SELL' | 'HOLD';
  bias: 'Bullish' | 'Bearish' | 'Sideways';
  confidence: 'High' | 'Medium' | 'Low';
  entryZone: string;
  stopLoss: string;
  target1: string;
  target2: string;
  riskReward: string;
  holdTime: string;
  winRateProfile: string;
  setupDetected: string;
  executionRule: string;
  caution: string;
  supports: string[];
  resistances: string[];
}

export interface StrategyEngineOutput {
  best: StrategyEvaluation;
  ranked: StrategyEvaluation[];
}

export function evaluateIntradayStrategies(params: {
  candles: Candle[];
  previousClose?: number;
  dayHigh?: number;
  dayLow?: number;
}): StrategyEngineOutput | null {
  const { candles } = params;
  if (!candles || candles.length < 5) return null;

  const closes = candles.map((c) => c.close);
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const price = last.close;

  const prevClose = params.previousClose || candles[0].open;
  const dayHigh = params.dayHigh || Math.max(...candles.map((c) => c.high));
  const dayLow = params.dayLow || Math.min(...candles.map((c) => c.low));

  const ema8 = calcEma(closes, 8);
  const ema9 = calcEma(closes, 9);
  const ema13 = calcEma(closes, 13);
  const ema20 = calcEma(closes, 20);
  const ema21 = calcEma(closes, 21);
  const ema200 = calcEma(closes, 200);
  const vwapArr = calcVwap(candles);
  const rsiArr = calcRsi(closes, 14);
  const bb = calcBollinger(closes, 20, 2);

  const i = candles.length - 1;
  const vwap = vwapArr[i] ?? price;
  const rsi = rsiArr[i] ?? 50;
  const e8 = ema8[i] ?? price;
  const e9 = ema9[i] ?? price;
  const e13 = ema13[i] ?? price;
  const e20 = ema20[i] ?? price;
  const e21 = ema21[i] ?? price;
  const e200 = ema200[i] ?? price;
  const bbUpper = bb.upper[i] ?? dayHigh;
  const bbLower = bb.lower[i] ?? dayLow;

  // Volume surge calculation
  const recentVols = candles.slice(-20).map((c) => c.volume || 0);
  const avgVol = recentVols.reduce((s, v) => s + v, 0) / Math.max(1, recentVols.length);
  const volRatio = avgVol > 0 ? (last.volume || 0) / avgVol : 1;

  // Gap %
  const gapPct = prevClose > 0 ? ((candles[0].open - prevClose) / prevClose) * 100 : 0;

  // Pivot levels
  const pivot = (dayHigh + dayLow + price) / 3;
  const r1 = 2 * pivot - dayLow;
  const r2 = pivot + (dayHigh - dayLow);
  const s1 = 2 * pivot - dayHigh;
  const s2 = pivot - (dayHigh - dayLow);
  const supports = [`₹${s1.toFixed(2)}`, `₹${s2.toFixed(2)}`];
  const resistances = [`₹${r1.toFixed(2)}`, `₹${r2.toFixed(2)}`];

  const atrProxy = Math.max((dayHigh - dayLow) * 0.22, price * 0.0035);

  const buildLevels = (action: 'BUY' | 'SELL' | 'HOLD', rrMult: number) => {
    const slDist = atrProxy;
    const t1Dist = atrProxy * rrMult * 0.65;
    const t2Dist = atrProxy * rrMult;
    const sl = action === 'SELL' ? price + slDist : price - slDist;
    const t1 = action === 'SELL' ? price - t1Dist : price + t1Dist;
    const t2 = action === 'SELL' ? price - t2Dist : price + t2Dist;
    return {
      entryZone: `₹${(price - atrProxy * 0.12).toFixed(2)} - ₹${(price + atrProxy * 0.12).toFixed(2)}`,
      stopLoss: `₹${sl.toFixed(2)}`,
      target1: `₹${t1.toFixed(2)}`,
      target2: `₹${t2.toFixed(2)}`,
      riskReward: `1:${rrMult.toFixed(1)}`,
    };
  };

  // ── 1. MOMENTUM TRADING ─────────────────────────────────────────────────────
  const aboveVwap = price >= vwap;
  const trendUp = aboveVwap && e9 > e20;
  const trendDown = !aboveVwap && e9 < e20;
  const nearVwap = Math.abs(price - vwap) / Math.max(1, vwap) < 0.004;

  let momScore = 35;
  let momSub = 'VWAP Trend Ride';
  if (Math.abs(gapPct) >= 2.5 && volRatio >= 1.3) {
    momScore = 88;
    momSub = 'Gap and Go';
  } else if (volRatio >= 1.4 && (trendUp || trendDown)) {
    momScore = 82;
    momSub = 'Bull/Bear Flag Continuation';
  } else if (nearVwap && (trendUp || trendDown)) {
    momScore = 76;
    momSub = 'VWAP Trend Ride';
  } else if (trendUp || trendDown) {
    momScore = 64;
  }
  const momAction: 'BUY' | 'SELL' | 'HOLD' = trendUp ? 'BUY' : trendDown ? 'SELL' : 'HOLD';
  const momEval: StrategyEvaluation = {
    id: 'momentum',
    strategyName: 'Momentum Trading',
    subStrategy: momSub,
    fitScore: momScore,
    action: momAction,
    bias: momAction === 'BUY' ? 'Bullish' : momAction === 'SELL' ? 'Bearish' : 'Sideways',
    confidence: momScore >= 80 ? 'High' : momScore >= 60 ? 'Medium' : 'Low',
    ...buildLevels(momAction, 2.5),
    holdTime: 'Minutes to 1–2 hrs',
    winRateProfile: '45–55% WR · 1:2 to 1:4 R:R',
    setupDetected: `Gap ${gapPct >= 0 ? '+' : ''}${gapPct.toFixed(2)}%, Vol ${volRatio.toFixed(1)}x avg, Price ${aboveVwap ? 'above' : 'below'} VWAP (₹${vwap.toFixed(2)}).`,
    executionRule:
      momSub === 'Gap and Go'
        ? 'Enter on first pullback to VWAP/pre-market level or opening candle break.'
        : momSub === 'Bull/Bear Flag Continuation'
        ? 'Enter on flag trendline break with volume surge; SL below flag.'
        : 'Enter on VWAP bounce with engulfing/hammer confirmation.',
    caution: 'Exit immediately if volume dries up or price loses VWAP.',
    supports,
    resistances,
  };

  // ── 2. BREAKOUT TRADING ─────────────────────────────────────────────────────
  const lookback = candles.slice(-22, -1);
  const boxHigh = lookback.length ? Math.max(...lookback.map((c) => c.high)) : dayHigh;
  const boxLow = lookback.length ? Math.min(...lookback.map((c) => c.low)) : dayLow;
  const brokeUp = price > boxHigh;
  const brokeDown = price < boxLow;
  const tightRangePct = boxHigh > 0 ? ((boxHigh - boxLow) / boxHigh) * 100 : 0;

  let brkScore = 30;
  let brkSub = 'Horizontal S/R Breakout';
  if ((brokeUp || brokeDown) && volRatio >= 1.5) {
    brkScore = 90;
    brkSub = 'Horizontal Support/Resistance Breakout';
  } else if (brokeUp || brokeDown) {
    brkScore = 72;
    brkSub = 'Break and Retest (Conservative)';
  } else if (tightRangePct < 0.8) {
    brkScore = 66;
    brkSub = 'Chart Pattern Breakout (Triangle/Channel)';
  }
  const brkAction: 'BUY' | 'SELL' | 'HOLD' = brokeUp ? 'BUY' : brokeDown ? 'SELL' : 'HOLD';
  const brkEval: StrategyEvaluation = {
    id: 'breakout',
    strategyName: 'Breakout Trading',
    subStrategy: brkSub,
    fitScore: brkScore,
    action: brkAction,
    bias: brkAction === 'BUY' ? 'Bullish' : brkAction === 'SELL' ? 'Bearish' : 'Sideways',
    confidence: brkScore >= 80 ? 'High' : brkScore >= 60 ? 'Medium' : 'Low',
    ...buildLevels(brkAction, 3.0),
    holdTime: '15 mins to several hrs',
    winRateProfile: '40–50% WR · 1:3+ R:R',
    setupDetected: `Range ₹${boxLow.toFixed(2)}–₹${boxHigh.toFixed(2)} (${tightRangePct.toFixed(2)}% width), Vol ${volRatio.toFixed(1)}x.`,
    executionRule:
      brkSub === 'Break and Retest (Conservative)'
        ? 'Wait for pullback to broken level + rejection wick before entry.'
        : 'Enter on decisive close beyond barrier with >= 1.5x volume.',
    caution: 'Beware fakeouts if breakout lacks >= 1.5x relative volume.',
    supports,
    resistances,
  };

  // ── 3. SCALPING ─────────────────────────────────────────────────────────────
  const microBull =
    candles.length >= 3 &&
    prev.close < prev.open &&
    last.close > prev.high &&
    e9 > e20;
  const microBear =
    candles.length >= 3 &&
    prev.close > prev.open &&
    last.close < prev.low &&
    e9 < e20;

  let scalpScore = 40;
  let scalpSub = 'Bid-Ask Spread Scalping';
  if (microBull || microBear) {
    scalpScore = 84;
    scalpSub = 'Micro-Pullback Scalping';
  } else if (volRatio >= 1.2 && tightRangePct < 0.5) {
    scalpScore = 65;
    scalpSub = 'Bid-Ask Spread Scalping';
  }
  const scalpAction: 'BUY' | 'SELL' | 'HOLD' = microBull ? 'BUY' : microBear ? 'SELL' : e9 >= e20 ? 'BUY' : 'SELL';
  const scalpEval: StrategyEvaluation = {
    id: 'scalping',
    strategyName: 'Scalping',
    subStrategy: scalpSub,
    fitScore: scalpScore,
    action: scalpAction,
    bias: scalpAction === 'BUY' ? 'Bullish' : 'Bearish',
    confidence: scalpScore >= 80 ? 'High' : 'Medium',
    ...buildLevels(scalpAction, 1.0),
    holdTime: 'Seconds to 3 mins',
    winRateProfile: '65–80% WR · ~1:1 R:R',
    setupDetected: `Micro-pullback ${microBull ? 'bullish trigger' : microBear ? 'bearish trigger' : 'oscillation'}, Vol ${volRatio.toFixed(1)}x.`,
    executionRule:
      scalpSub === 'Micro-Pullback Scalping'
        ? 'Enter on break of single pullback candle high/low; book on next push.'
        : 'Place limit orders near bid/ask spread with strict 1-tick/tight SL.',
    caution: 'Keep stops ultra-tight; never let a scalp turn into a swing loss.',
    supports,
    resistances,
  };

  // ── 4. REVERSAL (PULLBACK) TRADING ──────────────────────────────────────────
  const outsideUpperBb = price > bbUpper || rsi >= 72;
  const outsideLowerBb = price < bbLower || rsi <= 28;
  const vwapDistPct = Math.abs(price - vwap) / Math.max(1, vwap) * 100;

  let revScore = 30;
  let revSub = 'VWAP Fade / Mean Reversion';
  let revAction: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
  if (outsideUpperBb && volRatio >= 1.3) {
    revScore = 86;
    revSub = 'Parabolic Exhaustion (Climax Top)';
    revAction = 'SELL';
  } else if (outsideLowerBb && volRatio >= 1.3) {
    revScore = 86;
    revSub = 'Parabolic Exhaustion (Climax Bottom)';
    revAction = 'BUY';
  } else if (rsi >= 68 || rsi <= 32) {
    revScore = 74;
    revSub = 'RSI Divergence Reversal';
    revAction = rsi >= 68 ? 'SELL' : 'BUY';
  } else if (vwapDistPct > 1.2) {
    revScore = 62;
    revSub = 'VWAP Fade / Mean Reversion';
    revAction = price > vwap ? 'SELL' : 'BUY';
  }
  const revEval: StrategyEvaluation = {
    id: 'reversal',
    strategyName: 'Reversal (Pullback)',
    subStrategy: revSub,
    fitScore: revScore,
    action: revAction,
    bias: revAction === 'BUY' ? 'Bullish' : revAction === 'SELL' ? 'Bearish' : 'Sideways',
    confidence: revScore >= 80 ? 'High' : revScore >= 60 ? 'Medium' : 'Low',
    ...buildLevels(revAction, 1.8),
    holdTime: '5 mins to 1 hr',
    winRateProfile: '50% WR · 1:1.5 to 1:2 R:R',
    setupDetected: `RSI(14) at ${rsi.toFixed(1)}, Price ${vwapDistPct.toFixed(2)}% from VWAP, BB [${bbLower.toFixed(1)}–${bbUpper.toFixed(1)}].`,
    executionRule: 'Wait for rejection wick / engulfing candle at extreme, target 9 EMA or VWAP.',
    caution: 'Counter-trend: never catch a falling knife without confirmation candle.',
    supports,
    resistances,
  };

  // ── 5. OPENING RANGE BREAKOUT (ORB) ─────────────────────────────────────────
  const orbSlice = candles.slice(0, Math.min(6, candles.length));
  const orbHigh = Math.max(...orbSlice.map((c) => c.high));
  const orbLow = Math.min(...orbSlice.map((c) => c.low));
  const orbLong = price > orbHigh && price > vwap;
  const orbShort = price < orbLow && price < vwap;
  const orbFakeoutShort = prev.high > orbHigh && price < orbHigh;

  let orbScore = 35;
  let orbSub = '15m / 30m Classic ORB';
  let orbAction: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
  if (orbLong || orbShort) {
    orbScore = 85;
    orbSub = 'ORB with VWAP Alignment';
    orbAction = orbLong ? 'BUY' : 'SELL';
  } else if (orbFakeoutShort) {
    orbScore = 78;
    orbSub = 'Failed ORB (Fakeout)';
    orbAction = 'SELL';
  } else if (price > orbHigh || price < orbLow) {
    orbScore = 65;
    orbSub = '15m / 30m Classic ORB';
    orbAction = price > orbHigh ? 'BUY' : 'SELL';
  }
  const orbEval: StrategyEvaluation = {
    id: 'orb',
    strategyName: 'Opening Range Breakout',
    subStrategy: orbSub,
    fitScore: orbScore,
    action: orbAction,
    bias: orbAction === 'BUY' ? 'Bullish' : orbAction === 'SELL' ? 'Bearish' : 'Sideways',
    confidence: orbScore >= 80 ? 'High' : orbScore >= 60 ? 'Medium' : 'Low',
    ...buildLevels(orbAction, 2.5),
    holdTime: '30 mins to full session',
    winRateProfile: '50% WR · 1:2 to 1:3 R:R',
    setupDetected: `ORB Range ₹${orbLow.toFixed(2)}–₹${orbHigh.toFixed(2)}, VWAP ₹${vwap.toFixed(2)}.`,
    executionRule:
      orbSub === 'ORB with VWAP Alignment'
        ? 'Trade breakouts only when aligned with VWAP direction.'
        : orbSub === 'Failed ORB (Fakeout)'
        ? 'Short re-entry inside ORB targeting opposite range end.'
        : 'Enter on break of opening range high/low with stop inside range.',
    caution: 'Avoid ORB entries during low-volume midday chop.',
    supports,
    resistances,
  };

  // ── 6. MOVING AVERAGE CROSSOVER ─────────────────────────────────────────────
  const prevE9 = ema9[Math.max(0, i - 1)] ?? e9;
  const prevE21 = ema21[Math.max(0, i - 1)] ?? e21;
  const freshCrossUp = prevE9 <= prevE21 && e9 > e21;
  const freshCrossDown = prevE9 >= prevE21 && e9 < e21;
  const ribbonBull = e8 > e13 && e13 > e21;
  const ribbonBear = e8 < e13 && e13 < e21;
  const above200 = price >= e200;

  let maScore = 40;
  let maSub = '9 EMA / 21 EMA Dynamic Crossover';
  let maAction: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
  if ((freshCrossUp && above200) || (freshCrossDown && !above200)) {
    maScore = 88;
    maSub = '200 EMA / VWAP Trend Filter Crossover';
    maAction = freshCrossUp ? 'BUY' : 'SELL';
  } else if (ribbonBull || ribbonBear) {
    maScore = 79;
    maSub = 'Triple EMA Ribbon (8 / 13 / 21)';
    maAction = ribbonBull ? 'BUY' : 'SELL';
  } else if (e9 !== e21) {
    maScore = 60;
    maSub = '9 EMA / 21 EMA Dynamic Crossover';
    maAction = e9 > e21 ? 'BUY' : 'SELL';
  }
  const maEval: StrategyEvaluation = {
    id: 'ma_crossover',
    strategyName: 'MA Crossover',
    subStrategy: maSub,
    fitScore: maScore,
    action: maAction,
    bias: maAction === 'BUY' ? 'Bullish' : maAction === 'SELL' ? 'Bearish' : 'Sideways',
    confidence: maScore >= 80 ? 'High' : maScore >= 60 ? 'Medium' : 'Low',
    ...buildLevels(maAction, 2.2),
    holdTime: '30 mins to several hrs',
    winRateProfile: '40% WR · High R:R in trends',
    setupDetected: `EMA 8/13/21: ${e8.toFixed(1)}/${e13.toFixed(1)}/${e21.toFixed(1)} (${
      ribbonBull ? 'Bull Ribbon' : ribbonBear ? 'Bear Ribbon' : 'Mixed'
    }), 200 EMA ₹${e200.toFixed(1)}.`,
    executionRule: 'Enter when EMA 8/13/21 fan cleanly in alignment with 200 EMA & VWAP.',
    caution: 'Skip crossovers in flat sideways chop to avoid whipsaws.',
    supports,
    resistances,
  };

  // ── 7. FIRST-HOUR WICK REJECTION (9:15–10:15 AM ROOF / FLOOR) ─────────────
  // Aggregate 9:15–10:15 IST candles into the first 1-hour candle
  const istMinsOf = (tsSec: number) => {
    const parts = new Date(tsSec * 1000)
      .toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
      })
      .split(':');
    return Number(parts[0] || 0) * 60 + Number(parts[1] || 0);
  };
  const fhCandles = candles.filter((c) => {
    const m = istMinsOf(c.ts);
    return m >= 555 && m < 615; // 09:15 (555) to 10:15 (615)
  });
  const firstHourSet = fhCandles.length > 0 ? fhCandles : candles.slice(0, Math.min(12, candles.length));
  const fhOpen = firstHourSet[0].open;
  const fhClose = firstHourSet[firstHourSet.length - 1].close;
  const fhHigh = Math.max(...firstHourSet.map((c) => c.high));
  const fhLow = Math.min(...firstHourSet.map((c) => c.low));
  const fhBodyTop = Math.max(fhOpen, fhClose);
  const fhBodyBottom = Math.min(fhOpen, fhClose);
  const fhBody = fhBodyTop - fhBodyBottom;
  const fhRange = Math.max(0.05, fhHigh - fhLow);
  const upperWick = fhHigh - fhBodyTop;
  const lowerWick = fhBodyBottom - fhLow;
  const isDojiIndecision = fhBody < fhRange * 0.08 && upperWick > 0 && lowerWick > 0;
  const roofValid = !isDojiIndecision && upperWick > fhRange * 0.05;
  const floorValid = !isDojiIndecision && lowerWick > fhRange * 0.05;

  let fhScore = 58;
  let fhAction: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
  let fhSub = '9:15–10:15 Roof & Floor Zone Watch';
  let fhSetup = `Roof: ₹${fhBodyTop.toFixed(1)}–₹${fhHigh.toFixed(1)} | Floor: ₹${fhLow.toFixed(1)}–₹${fhBodyBottom.toFixed(1)}.`;
  let fhEntry = `Roof ₹${fhBodyTop.toFixed(2)} / Floor ₹${fhBodyBottom.toFixed(2)}`;
  let fhSl = `Outside zone (₹${fhHigh.toFixed(2)} / ₹${fhLow.toFixed(2)})`;
  let fhT1 = '1:2 Risk-Reward';
  let fhT2 = '1:2.5 Risk-Reward';

  const prevIsRed = prev.close < prev.open;
  const prevIsGreen = prev.close > prev.open;
  const roofTouched = roofValid && prev.high >= fhBodyTop && prev.low <= fhHigh;
  const floorTouched = floorValid && prev.low <= fhBodyBottom && prev.high >= fhLow;

  if (isDojiIndecision) {
    fhScore = 30;
    fhSub = 'Indecision Doji (No Body) — Skip';
    fhSetup = 'First-hour candle has negligible body with wicks on both sides; rules advise skipping.';
  } else if (roofTouched && prevIsRed && last.close < prev.low) {
    fhScore = 91;
    fhAction = 'SELL';
    fhSub = 'Roof Wick Rejection + Bearish Confirmation';
    const slPrice = fhHigh + Math.max(0.5, fhRange * 0.05);
    const risk = Math.max(0.5, slPrice - last.close);
    fhEntry = `₹${last.close.toFixed(2)}`;
    fhSl = `₹${slPrice.toFixed(2)}`;
    fhT1 = `₹${(last.close - risk * 2).toFixed(2)}`;
    fhT2 = `₹${(last.close - risk * 2.5).toFixed(2)}`;
    fhSetup = `Red signal in Roof (₹${fhBodyTop.toFixed(1)}–₹${fhHigh.toFixed(1)}) confirmed below ₹${prev.low.toFixed(2)}.`;
  } else if (floorTouched && prevIsGreen && last.close > prev.high) {
    fhScore = 91;
    fhAction = 'BUY';
    fhSub = 'Floor Wick Rejection + Bullish Confirmation';
    const slPrice = fhLow - Math.max(0.5, fhRange * 0.05);
    const risk = Math.max(0.5, last.close - slPrice);
    fhEntry = `₹${last.close.toFixed(2)}`;
    fhSl = `₹${slPrice.toFixed(2)}`;
    fhT1 = `₹${(last.close + risk * 2).toFixed(2)}`;
    fhT2 = `₹${(last.close + risk * 2.5).toFixed(2)}`;
    fhSetup = `Green signal in Floor (₹${fhLow.toFixed(1)}–₹${fhBodyBottom.toFixed(1)}) confirmed above ₹${prev.high.toFixed(2)}.`;
  } else if ((roofValid && price >= fhBodyTop && price <= fhHigh) || (floorValid && price >= fhLow && price <= fhBodyBottom)) {
    fhScore = 76;
    fhSub = price >= fhBodyTop ? 'Price in Roof Zone — Wait for Red Confirmation' : 'Price in Floor Zone — Wait for Green Confirmation';
  }

  const fhEval: StrategyEvaluation = {
    id: 'first_hour_wick',
    strategyName: '1st-Hour Wick (9:15–10:15)',
    subStrategy: fhSub,
    fitScore: fhScore,
    action: fhAction,
    bias: fhAction === 'BUY' ? 'Bullish' : fhAction === 'SELL' ? 'Bearish' : 'Sideways',
    confidence: fhScore >= 85 ? 'High' : fhScore >= 70 ? 'Medium' : 'Low',
    entryZone: fhEntry,
    stopLoss: fhSl,
    target1: fhT1,
    target2: fhT2,
    riskReward: '1:2.0',
    holdTime: '30 mins – 2 hrs',
    winRateProfile: '40%+ WR profitable at 1:2 RR',
    setupDetected: fhSetup,
    executionRule:
      'Mark 9:15–10:15 upper wick (Roof) & lower wick (Floor). On 5m, wait for big signal candle + next candle close beyond it; SL outside wick, Target ≥ 2x risk.',
    caution: 'Skip if candle has no wick on that side or is an indecision doji; never skip the stop loss on trending days.',
    supports: floorValid ? [`₹${fhLow.toFixed(1)}–₹${fhBodyBottom.toFixed(1)} (1H Floor)`, ...supports.slice(0, 1)] : supports,
    resistances: roofValid ? [`₹${fhBodyTop.toFixed(1)}–₹${fhHigh.toFixed(1)} (1H Roof)`, ...resistances.slice(0, 1)] : resistances,
  };

  const ranked = [momEval, brkEval, scalpEval, revEval, orbEval, maEval, fhEval].sort(
    (a, b) => b.fitScore - a.fitScore
  );

  return {
    best: ranked[0],
    ranked,
  };
}
