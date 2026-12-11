import { MongoClient } from 'mongodb';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

let cachedMongoPromise: Promise<MongoClient> | null = null;

function sanitizeMongoUri(raw: string): string {
  const m = raw.match(/^(mongodb(?:\+srv)?:\/\/)([^:]+):(.+)@([^@/]+.*)$/i);
  if (!m) return raw;
  const [, proto, user, pass, rest] = m;
  const safePass = pass.includes('%40') ? pass : encodeURIComponent(pass);
  return `${proto}${encodeURIComponent(decodeURIComponent(user))}:${safePass}@${rest}`;
}

async function getDb() {
  const rawUri = (process.env.MONGODB_URI || '').trim();
  if (!rawUri) return null;
  if (!cachedMongoPromise) {
    const client = new MongoClient(sanitizeMongoUri(rawUri), {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
      autoSelectFamily: false,
    });
    cachedMongoPromise = client.connect().catch((err) => {
      cachedMongoPromise = null;
      throw err;
    });
  }
  const client = await cachedMongoPromise;
  return client.db((process.env.MONGODB_DB || 'tracker_trading').trim() || 'tracker_trading');
}

export interface UniverseCompany {
  symbol: string;
  name: string;
  open: number;
  price: number;
  high: number;
  low: number;
  diff: number;
  pct: number;
  marketState: string;
  delayed: boolean;
  series: Array<{ t: string; p: number }>;
}

async function fetchScreenerSymbols(count: number, offset: number): Promise<Array<{ symbol: string; shortName?: string }>> {
  // Fetch dynamic Indian market universe from Yahoo Finance day_gainers / day_losers / most_actives + region=IN
  const scrIds = ['most_actives', 'day_gainers', 'day_losers'];
  const collected = new Map<string, { symbol: string; shortName?: string }>();

  for (const scrId of scrIds) {
    try {
      const url = `https://query1.finance.yahoo.com/v1/finance/screener/predefined/saved?formatted=false&lang=en-IN&region=IN&scrIds=${scrId}&count=${Math.min(100, count)}&start=${offset}`;
      const resp = await fetch(url, { headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' } });
      if (!resp.ok) continue;
      const data = await resp.json();
      const quotes = data?.finance?.result?.[0]?.quotes || [];
      for (const q of quotes) {
        if (q?.symbol && /\.(NS|BO)$/i.test(q.symbol) && !collected.has(q.symbol)) {
          collected.set(q.symbol, { symbol: q.symbol, shortName: q.shortName || q.longName || q.symbol });
        }
      }
    } catch {
      // continue
    }
  }

  // Also query Yahoo search for broad Indian equities if screener returned few .NS/.BO symbols
  if (collected.size < 25) {
    for (const qTerm of ['NSE', 'NIFTY', 'INDIA', 'BANK', 'TECH', 'PHARMA', 'AUTO', 'ENERGY']) {
      try {
        const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${qTerm}&quotesCount=25&newsCount=0&region=IN&lang=en-IN`;
        const resp = await fetch(url, { headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' } });
        if (!resp.ok) continue;
        const data = await resp.json();
        for (const q of data?.quotes || []) {
          if (q?.symbol && /\.(NS|BO)$/i.test(q.symbol) && !collected.has(q.symbol)) {
            collected.set(q.symbol, { symbol: q.symbol, shortName: q.shortName || q.longName || q.symbol });
          }
        }
      } catch {
        // continue
      }
      if (collected.size >= count) break;
    }
  }

  return Array.from(collected.values()).slice(0, count);
}

async function fetchIntradaySpark(symbol: string, fallbackName?: string): Promise<UniverseCompany | null> {
  try {
    const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?interval=1m&range=1d&_t=${Date.now()}`;
    const resp = await fetch(url, { headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' } });
    if (!resp.ok) return null;
    const json = await resp.json();
    const r = json?.chart?.result?.[0];
    if (!r) return null;

    const meta = r.meta || {};
    const ts: number[] = r.timestamp || [];
    const quote = r.indicators?.quote?.[0] || {};
    const opens: Array<number | null> = quote.open || [];
    const highs: Array<number | null> = quote.high || [];
    const lows: Array<number | null> = quote.low || [];
    const closes: Array<number | null> = quote.close || [];

    const series: Array<{ t: string; p: number }> = [];
    let firstOpen: number | null = null;
    let maxHigh = 0;
    let minLow = Number.POSITIVE_INFINITY;

    for (let i = 0; i < ts.length; i++) {
      const c = closes[i];
      if (c == null || Number.isNaN(c)) continue;
      if (firstOpen === null) firstOpen = opens[i] ?? c;
      const hi = highs[i] ?? c;
      const lo = lows[i] ?? c;
      if (hi > maxHigh) maxHigh = hi;
      if (lo < minLow) minLow = lo;
      const d = new Date(ts[i] * 1000);
      series.push({
        t: d.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }),
        p: Math.round(c * 100) / 100,
      });
    }

    const price = Number(meta.regularMarketPrice ?? series[series.length - 1]?.p ?? 0);
    const open = Number(firstOpen ?? meta.chartPreviousClose ?? price);
    if (!price || !open) return null;

    // Bridge Yahoo 1m bar lag by appending/updating the latest regularMarketPrice tick
    const liveTime = Number(meta.regularMarketTime || 0);
    if (liveTime > 0 && series.length > 0) {
      const liveLabel = new Date(liveTime * 1000).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      const lastPt = series[series.length - 1];
      if (lastPt.t === liveLabel) {
        lastPt.p = Math.round(price * 100) / 100;
      } else {
        series.push({ t: liveLabel, p: Math.round(price * 100) / 100 });
      }
    }

    // Downsample series to max 32 points so MongoDB documents stay KB-sized
    const step = Math.max(1, Math.floor(series.length / 32));
    const compactSeries = series.filter((_, idx) => idx % step === 0 || idx === series.length - 1);
    const diff = Math.round((price - open) * 100) / 100;
    const pct = Math.round(((price - open) / open) * 10000) / 100;

    return {
      symbol: meta.symbol || symbol,
      name: meta.shortName || meta.longName || fallbackName || symbol,
      open: Math.round(open * 100) / 100,
      price: Math.round(price * 100) / 100,
      high: Math.round((meta.regularMarketDayHigh ?? maxHigh ?? price) * 100) / 100,
      low: Math.round((meta.regularMarketDayLow ?? (minLow < Infinity ? minLow : price)) * 100) / 100,
      diff,
      pct,
      marketState: meta.marketState || 'REGULAR',
      delayed: Number(meta.exchangeDataDelayedBy || 0) > 0,
      series: compactSeries,
    };
  } catch {
    return null;
  }
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const mode = String(req.query.mode || 'universe');

  // Mode 1: Long-Term Company Fundamentals + P&L + News
  if (mode === 'fundamentals') {
    const rawSymbol = String(req.query.symbol || 'RELIANCE.NS').trim().toUpperCase();
    try {
      const [sumResp, newsResp] = await Promise.all([
        fetch(
          `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(
            rawSymbol
          )}?modules=price,summaryDetail,financialData,defaultKeyStatistics,assetProfile,incomeStatementHistory`,
          { headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' } }
        ),
        fetch(
          `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
            rawSymbol.replace(/\.(NS|BO)$/i, '')
          )}&quotesCount=0&newsCount=10`,
          { headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' } }
        ),
      ]);

      const sumJson = sumResp.ok ? await sumResp.json() : null;
      const newsJson = newsResp.ok ? await newsResp.json() : null;
      const r = sumJson?.quoteSummary?.result?.[0] || {};
      const priceMod = r.price || {};
      const detail = r.summaryDetail || {};
      const fin = r.financialData || {};
      const stats = r.defaultKeyStatistics || {};
      const profile = r.assetProfile || {};
      const stmts: any[] = r.incomeStatementHistory?.incomeStatementHistory || [];

      const payload = {
        symbol: rawSymbol,
        name: priceMod.longName || priceMod.shortName || rawSymbol,
        sector: profile.sector || 'Indian Equities',
        industry: profile.industry || '',
        summary: (profile.longBusinessSummary || '').slice(0, 900),
        website: profile.website || '',
        currentPrice: fin.currentPrice?.raw ?? priceMod.regularMarketPrice?.raw ?? null,
        marketCap: priceMod.marketCap?.fmt || detail.marketCap?.fmt || '--',
        peRatio: detail.trailingPE?.fmt || stats.forwardPE?.fmt || '--',
        pbRatio: stats.priceToBook?.fmt || '--',
        roe: fin.returnOnEquity?.fmt || '--',
        profitMargin: fin.profitMargins?.fmt || '--',
        debtToEquity: fin.debtToEquity?.fmt || '--',
        dividendYield: detail.dividendYield?.fmt || '--',
        fiftyTwoWeekHigh: detail.fiftyTwoWeekHigh?.raw ?? null,
        fiftyTwoWeekLow: detail.fiftyTwoWeekLow?.raw ?? null,
        revenueGrowth: fin.revenueGrowth?.fmt || '--',
        earningsGrowth: fin.earningsGrowth?.fmt || '--',
        pnlHistory: stmts.slice(0, 4).map((s) => ({
          year: s.endDate?.fmt || '',
          revenue: s.totalRevenue?.fmt || '--',
          grossProfit: s.grossProfit?.fmt || '--',
          operatingIncome: s.operatingIncome?.fmt || '--',
          netIncome: s.netIncome?.fmt || '--',
        })),
        news: (newsJson?.news || []).slice(0, 8).map((n: any) => ({
          title: n.title || '',
          publisher: n.publisher || '',
          link: n.link || '',
          publishedAt: n.providerPublishTime
            ? new Date(n.providerPublishTime * 1000).toISOString()
            : '',
        })),
        fetchedAt: new Date().toISOString(),
      };

      // Save compact KB document in MongoDB
      void (async () => {
        try {
          const db = await getDb();
          if (db) {
            await db.collection('stock_fundamentals_kb').updateOne(
              { symbol: rawSymbol },
              { $set: payload },
              { upsert: true }
            );
          }
        } catch {
          // ignore
        }
      })();

      res.status(200).json(payload);
      return;
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load company fundamentals.' });
      return;
    }
  }

  // Mode 2: Dynamic N-Company Live Intraday Market Universe
  try {
    const limit = Math.min(100, Math.max(10, Number(req.query.limit || 40)));
    const offset = Math.max(0, Number(req.query.offset || 0));
    const searchQ = String(req.query.q || '').trim();

    let targets: Array<{ symbol: string; shortName?: string }> = [];
    if (searchQ) {
      const sUrl = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
        searchQ
      )}&quotesCount=30&newsCount=0&region=IN`;
      const sResp = await fetch(sUrl, { headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' } });
      if (sResp.ok) {
        const sData = await sResp.json();
        targets = (sData?.quotes || [])
          .filter((q: any) => q?.symbol && /\.(NS|BO)$/i.test(q.symbol))
          .map((q: any) => ({ symbol: q.symbol, shortName: q.shortName || q.longName }));
      }
    } else {
      targets = await fetchScreenerSymbols(limit, offset);
    }

    // Fetch live intraday sparks in batches of 10
    const companies: UniverseCompany[] = [];
    for (let i = 0; i < targets.length; i += 10) {
      const batch = targets.slice(i, i + 10);
      const settled = await Promise.all(batch.map((t) => fetchIntradaySpark(t.symbol, t.shortName)));
      for (const item of settled) {
        if (item) companies.push(item);
      }
    }

    // Store compact KB snapshot in MongoDB
    void (async () => {
      try {
        const db = await getDb();
        if (db && companies.length > 0) {
          await db.collection('stock_universe_kb').updateOne(
            { key: 'latest_universe' },
            {
              $set: {
                key: 'latest_universe',
                total: companies.length,
                companies: companies.slice(0, 120),
                updatedAt: new Date().toISOString(),
              },
            },
            { upsert: true }
          );
        }
      } catch {
        // ignore
      }
    })();

    res.status(200).json({
      total: companies.length,
      updatedAt: new Date().toISOString(),
      companies,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load dynamic market universe.' });
  }
}
