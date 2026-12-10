export default async function handler(req: any, res: any) {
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

    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      rawSymbol
    )}?interval=${encodeURIComponent(safeInterval)}&range=${encodeURIComponent(safeRange)}`;

    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TrackerApp/1.0)',
        Accept: 'application/json',
      },
    });

    if (!resp.ok) {
      res.status(502).json({ error: `Market data upstream error (${resp.status})` });
      return;
    }

    const json = await resp.json();
    const result = json?.chart?.result?.[0];
    if (!result) {
      const errDesc = json?.chart?.error?.description || 'Ticker not found.';
      res.status(404).json({ error: errDesc });
      return;
    }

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

    res.status(200).json({
      symbol: meta.symbol || rawSymbol,
      shortName: meta.shortName || meta.longName || rawSymbol,
      currency: meta.currency || 'INR',
      exchangeName: meta.exchangeName || 'NSE',
      regularMarketPrice: meta.regularMarketPrice ?? candles[candles.length - 1]?.close ?? 0,
      previousClose: meta.chartPreviousClose ?? meta.previousClose ?? 0,
      dayHigh: meta.regularMarketDayHigh ?? Math.max(...candles.map((c) => c.high), 0),
      dayLow: meta.regularMarketDayLow ?? Math.min(...candles.map((c) => c.low), 0),
      candles,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load stock quote.' });
  }
}
