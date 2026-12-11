import { MongoClient } from 'mongodb';
import { fetchAngelQuote, isAngelConfigured } from './_angelSmartApi.js';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

let cachedQuoteMongoPromise: Promise<MongoClient> | null = null;

function sanitizeMongoUri(raw: string): string {
  const m = raw.match(/^(mongodb(?:\+srv)?:\/\/)([^:]+):(.+)@([^@/]+.*)$/i);
  if (!m) return raw;
  const [, proto, user, pass, rest] = m;
  const safePass = pass.includes('%40') ? pass : encodeURIComponent(pass);
  return `${proto}${encodeURIComponent(decodeURIComponent(user))}:${safePass}@${rest}`;
}

async function persistQuoteSnapshotToMongo(payload: {
  symbol: string;
  shortName: string;
  exchangeName: string;
  interval: string;
  range: string;
  regularMarketPrice: number;
  previousClose: number;
  dayHigh: number;
  dayLow: number;
  candles: unknown[];
}) {
  const rawUri = (process.env.MONGODB_URI || '').trim();
  if (!rawUri) return;
  try {
    if (!cachedQuoteMongoPromise) {
      const client = new MongoClient(sanitizeMongoUri(rawUri), {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
        autoSelectFamily: false,
      });
      cachedQuoteMongoPromise = client.connect().catch((err) => {
        cachedQuoteMongoPromise = null;
        throw err;
      });
    }
    const client = await cachedQuoteMongoPromise;
    const db = client.db((process.env.MONGODB_DB || 'tracker_trading').trim() || 'tracker_trading');
    await db.collection('stock_market_snapshots').updateOne(
      { symbol: payload.symbol, interval: payload.interval, range: payload.range },
      {
        $set: {
          ...payload,
          candles: payload.candles.slice(-300),
          updatedAt: new Date().toISOString(),
        },
      },
      { upsert: true }
    );
  } catch {
    // non-fatal background snapshot
  }
}

async function fetchYahooChart(symbol: string, interval: string, range: string) {
  const hosts = ['query2.finance.yahoo.com', 'query1.finance.yahoo.com'];
  let lastStatus = 502;
  let lastErrorText = '';

  for (const host of hosts) {
    const url = `https://${host}/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}&_t=${Date.now()}`;

    const resp = await fetch(url, {
      cache: 'no-store',
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'application/json',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cache-Control': 'no-cache',
      },
    });

    if (resp.ok) {
      const json = await resp.json();
      if (json?.chart?.result?.[0]) {
        return { ok: true as const, status: 200, json };
      }
    }

    lastStatus = resp.status;
    lastErrorText = await resp.text().catch(() => '');
  }

  return { ok: false as const, status: lastStatus, errorText: lastErrorText };
}

async function resolveIndianTicker(query: string): Promise<string | null> {
  try {
    const clean = query.replace(/\.(NS|BO)$/i, '');
    const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      clean
    )}&quotesCount=6&newsCount=0`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    const quotes: Array<{ symbol?: string }> = data?.quotes || [];
    const nse = quotes.find((q) => q.symbol?.endsWith('.NS'));
    if (nse?.symbol) return nse.symbol;
    const bse = quotes.find((q) => q.symbol?.endsWith('.BO'));
    return bse?.symbol || null;
  } catch {
    return null;
  }
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const rawSymbol = String(req.query?.symbol || 'RELIANCE.NS').trim().toUpperCase();
    const interval = String(req.query?.interval || '5m').trim();
    const range = String(req.query?.range || '1d').trim();

    if (!rawSymbol) {
      res.status(400).json({ error: 'Symbol is required.' });
      return;
    }

    const allowedIntervals = new Set(['1m', '2m', '5m', '15m', '30m', '60m', '1h', '1d', '1wk']);
    const safeInterval = allowedIntervals.has(interval) ? interval : '5m';
    const allowedRanges = new Set(['1d', '5d', '1mo', '3mo', '6mo', '1y']);
    const safeRange = allowedRanges.has(range) ? range : '1d';

    // Prefer Angel One SmartAPI for true 0-second real-time NSE/BSE ticks when configured
    let angelError: string | undefined;
    if (isAngelConfigured()) {
      try {
        const angelData = await fetchAngelQuote(rawSymbol, safeInterval, safeRange);
        if (angelData && angelData.candles.length > 0) {
          void persistQuoteSnapshotToMongo({
            symbol: angelData.symbol,
            shortName: angelData.shortName,
            exchangeName: angelData.exchangeName,
            interval: safeInterval,
            range: safeRange,
            regularMarketPrice: angelData.regularMarketPrice,
            previousClose: angelData.previousClose,
            dayHigh: angelData.dayHigh,
            dayLow: angelData.dayLow,
            candles: angelData.candles,
          });
          res.status(200).json(angelData);
          return;
        }
        angelError = 'Angel SmartAPI returned 0 candles for this symbol/interval.';
      } catch (err: any) {
        angelError = err?.message || 'Angel SmartAPI error';
      }
    }

    let chartResp = await fetchYahooChart(rawSymbol, safeInterval, safeRange);

    // If symbol not found (e.g. delisted/renamed like TATAMOTORS.NS), try resolving via search
    if (!chartResp.ok && chartResp.status === 404) {
      const resolved = await resolveIndianTicker(rawSymbol);
      if (resolved && resolved !== rawSymbol) {
        chartResp = await fetchYahooChart(resolved, safeInterval, safeRange);
      }
    }

    if (!chartResp.ok) {
      const status = chartResp.status === 404 ? 404 : 502;
      res.status(status).json({
        error:
          status === 404
            ? `Ticker "${rawSymbol}" was not found or may have been renamed on NSE/BSE.`
            : `Market data upstream error (${chartResp.status})`,
      });
      return;
    }

    const result = chartResp.json.chart.result[0];
    const meta = result.meta || {};
    const timestamps: number[] = Array.isArray(result.timestamp) ? result.timestamp : [];
    const quote = result.indicators?.quote?.[0] || {};
    const opens: Array<number | null> = quote.open || [];
    const highs: Array<number | null> = quote.high || [];
    const lows: Array<number | null> = quote.low || [];
    const closes: Array<number | null> = quote.close || [];
    const volumes: Array<number | null> = quote.volume || [];

    const candles = timestamps
      .map((ts, idx) => {
        const close = closes[idx];
        if (close == null || Number.isNaN(close)) return null;
        return {
          ts,
          open: opens[idx] ?? close,
          high: highs[idx] ?? close,
          low: lows[idx] ?? close,
          close,
          volume: volumes[idx] ?? 0,
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);

    // Bridge Yahoo 1m bar lag: if regularMarketPrice + regularMarketTime are newer
    // than the last emitted candle, update or append the live forming bar.
    const livePrice = meta.regularMarketPrice;
    const liveTime = meta.regularMarketTime;
    if (
      typeof livePrice === 'number' &&
      !Number.isNaN(livePrice) &&
      typeof liveTime === 'number' &&
      candles.length > 0 &&
      ['1m', '2m', '5m', '15m', '30m', '60m', '1h'].includes(safeInterval)
    ) {
      const intervalSec =
        safeInterval === '1m'
          ? 60
          : safeInterval === '2m'
          ? 120
          : safeInterval === '5m'
          ? 300
          : safeInterval === '15m'
          ? 900
          : safeInterval === '30m'
          ? 1800
          : 3600;
      const bucketTs = Math.floor(liveTime / intervalSec) * intervalSec;
      const last = candles[candles.length - 1];
      if (bucketTs > last.ts) {
        candles.push({
          ts: bucketTs,
          open: last.close,
          high: Math.max(last.close, livePrice),
          low: Math.min(last.close, livePrice),
          close: livePrice,
          volume: 0,
        });
      } else if (bucketTs === last.ts) {
        last.close = livePrice;
        if (livePrice > last.high) last.high = livePrice;
        if (livePrice < last.low) last.low = livePrice;
      }
    }

    const responsePayload = {
      symbol: meta.symbol || rawSymbol,
      shortName: meta.shortName || meta.longName || rawSymbol,
      currency: meta.currency || 'INR',
      exchangeName: meta.exchangeName || 'NSE',
      source: 'yahoo-finance',
      angelConfigured: isAngelConfigured(),
      ...(angelError ? { angelError } : {}),
      regularMarketPrice: meta.regularMarketPrice ?? candles[candles.length - 1]?.close ?? 0,
      previousClose: meta.chartPreviousClose ?? meta.previousClose ?? 0,
      dayHigh: meta.regularMarketDayHigh ?? Math.max(...candles.map((c) => c.high), 0),
      dayLow: meta.regularMarketDayLow ?? Math.min(...candles.map((c) => c.low), 0),
      candles,
    };

    // Persist API market data snapshot directly into MongoDB (non-blocking)
    void persistQuoteSnapshotToMongo({
      symbol: responsePayload.symbol,
      shortName: responsePayload.shortName,
      exchangeName: responsePayload.exchangeName,
      interval: safeInterval,
      range: safeRange,
      regularMarketPrice: responsePayload.regularMarketPrice,
      previousClose: responsePayload.previousClose,
      dayHigh: responsePayload.dayHigh,
      dayLow: responsePayload.dayLow,
      candles,
    });

    res.status(200).json(responsePayload);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load stock quote.' });
  }
}
