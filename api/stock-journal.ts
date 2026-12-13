import { MongoClient, ObjectId } from 'mongodb';

let cachedClientPromise: Promise<MongoClient> | null = null;

function sanitizeMongoUri(raw: string): string {
  const m = raw.match(/^(mongodb(?:\+srv)?:\/\/)([^:]+):(.+)@([^@/]+.*)$/i);
  if (!m) return raw;
  const [, proto, user, pass, rest] = m;
  const safePass = pass.includes('%40') ? pass : encodeURIComponent(pass);
  return `${proto}${encodeURIComponent(decodeURIComponent(user))}:${safePass}@${rest}`;
}

function getMongoClient(): Promise<MongoClient> {
  const rawUri = (process.env.MONGODB_URI || '').trim();
  if (!rawUri) {
    throw new Error('MONGODB_URI is not set in .env / Vercel Environment Variables.');
  }
  const uri = sanitizeMongoUri(rawUri);
  if (!cachedClientPromise) {
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000,
      autoSelectFamily: false,
    });
    cachedClientPromise = client.connect().catch((err) => {
      cachedClientPromise = null;
      throw err;
    });
  }
  return cachedClientPromise;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri) {
    res.status(503).json({
      error: 'MONGODB_URI is not configured in .env. Add MONGODB_URI to store trading analyses in MongoDB Atlas.',
    });
    return;
  }

  try {
    const client = await getMongoClient();
    const dbName = (process.env.MONGODB_DB || 'tracker_trading').trim();
    const db = client.db(dbName);
    const col = db.collection('trading_analyses');
    const uiCol = db.collection('trading_ui_state');
    const candleCol = db.collection('trading_chart_snapshots');
    const forecastCol = db.collection('trading_ai_forecasts');

    // ── AI Future Trend Forecasts (read/store predicted chart series in MongoDB) ──
    if (String(req.query?.mode || '') === 'forecast') {
      if (req.method === 'GET') {
        const symbol = String(req.query?.symbol || '').trim().toUpperCase();
        const limit = Math.min(Number(req.query?.limit || 10), 30);
        const filter = symbol ? { symbol } : {};
        const items = await forecastCol.find(filter).sort({ createdAt: -1 }).limit(limit).toArray();
        res.status(200).json({ ok: true, items });
        return;
      }

      if (req.method === 'POST') {
        const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
        const symbol = String(body.symbol || '').trim().toUpperCase();
        if (!symbol) {
          res.status(400).json({ error: 'symbol is required' });
          return;
        }
        const doc = {
          symbol,
          interval: String(body.interval || '5m'),
          currentPrice: Number(body.currentPrice || 0),
          targetPrice: Number(body.targetPrice || 0),
          trend: String(body.trend || 'Sideways'),
          confidence: Number(body.confidence || 70),
          reasoning: String(body.reasoning || '').slice(0, 600),
          points: Array.isArray(body.points) ? body.points.slice(0, 40) : [],
          createdAt: new Date().toISOString(),
        };
        const result = await forecastCol.insertOne(doc);
        res.status(201).json({ ok: true, item: { ...doc, _id: result.insertedId } });
        return;
      }
    }

    // ── Chart Candle History Sync (read/store OHLCV candles in MongoDB Atlas) ──
    if (String(req.query?.mode || '') === 'candles') {
      if (req.method === 'GET') {
        const symbol = String(req.query?.symbol || '').trim().toUpperCase();
        const interval = String(req.query?.interval || '5m').trim();
        if (!symbol) {
          const list = await candleCol
            .find({}, { projection: { symbol: 1, interval: 1, shortName: 1, regularMarketPrice: 1, updatedAt: 1, candleCount: 1 } })
            .sort({ updatedAt: -1 })
            .limit(30)
            .toArray();
          res.status(200).json({ snapshots: list });
          return;
        }
        const doc = await candleCol.findOne({ key: `${symbol}::${interval}` });
        const reqDate = String(req.query?.date || '').trim();
        const allCandles: any[] = Array.isArray(doc?.quote?.candles) ? doc.quote.candles : [];
        const toIstDate = (ts: number) =>
          new Date(ts * 1000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
        const availableDates = Array.from(new Set(allCandles.map((c) => toIstDate(Number(c.ts))))).sort().reverse();

        if (reqDate && doc?.quote) {
          const dayCandles = allCandles.filter((c) => toIstDate(Number(c.ts)) === reqDate);
          res.status(200).json({
            quote: { ...doc.quote, candles: dayCandles },
            updatedAt: doc.updatedAt || null,
            availableDates,
          });
          return;
        }
        res.status(200).json({ quote: doc?.quote || null, updatedAt: doc?.updatedAt || null, availableDates });
        return;
      }

      if (req.method === 'PUT' || req.method === 'POST') {
        const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
        const quote = body.quote;
        const interval = String(body.interval || '5m').trim();
        if (!quote?.symbol || !Array.isArray(quote.candles)) {
          res.status(400).json({ error: 'quote with symbol and candles is required.' });
          return;
        }
        const symbol = String(quote.symbol).trim().toUpperCase();
        const key = `${symbol}::${interval}`;
        const updatedAt = new Date().toISOString();

        // Merge with existing candles in MongoDB so historical bars accumulate over time
        const existing = await candleCol.findOne({ key });
        const mergedMap = new Map<number, any>();
        if (Array.isArray(existing?.quote?.candles)) {
          for (const c of existing.quote.candles) mergedMap.set(c.ts, c);
        }
        for (const c of quote.candles) mergedMap.set(c.ts, c);
        const mergedCandles = Array.from(mergedMap.values())
          .sort((a, b) => a.ts - b.ts)
          .slice(-1500);

        const mergedQuote = { ...quote, candles: mergedCandles };
        await candleCol.updateOne(
          { key },
          {
            $set: {
              key,
              symbol,
              interval,
              shortName: quote.shortName || symbol,
              regularMarketPrice: quote.regularMarketPrice || 0,
              candleCount: mergedCandles.length,
              quote: mergedQuote,
              updatedAt,
            },
          },
          { upsert: true }
        );
        res.status(200).json({ ok: true, candleCount: mergedCandles.length, updatedAt });
        return;
      }

      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    // ── UI & Workspace State Sync (drawings, templates, alerts, orders, layout) ──
    if (String(req.query?.mode || '') === 'ui') {
      if (req.method === 'GET') {
        const doc = await uiCol.findOne({ key: 'default_trading_ui' });
        res.status(200).json({ state: doc?.state || null, updatedAt: doc?.updatedAt || null });
        return;
      }
      if (req.method === 'PUT' || req.method === 'POST') {
        const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
        const state = body.state || body;
        const updatedAt = new Date().toISOString();
        await uiCol.updateOne(
          { key: 'default_trading_ui' },
          { $set: { key: 'default_trading_ui', state, updatedAt } },
          { upsert: true }
        );
        res.status(200).json({ ok: true, updatedAt });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    if (req.method === 'GET') {
      const symbol = req.query?.symbol ? String(req.query.symbol).trim().toUpperCase() : '';
      const limit = Math.min(100, Math.max(1, Number(req.query?.limit || 30)));
      const filter = symbol ? { symbol } : {};

      const docs = await col
        .find(filter)
        .sort({ createdAt: -1 })
        .limit(limit)
        .toArray();

      res.status(200).json({
        items: docs.map((d) => ({
          id: String(d._id),
          symbol: d.symbol,
          shortName: d.shortName,
          tradeDate: d.tradeDate,
          analysisStyle: d.analysisStyle,
          timeframe: d.timeframe,
          price: d.price,
          dayHigh: d.dayHigh,
          dayLow: d.dayLow,
          vwap: d.vwap,
          rsi: d.rsi,
          bias: d.bias,
          confidence: d.confidence,
          entryZone: d.entryZone,
          stopLoss: d.stopLoss,
          target1: d.target1,
          target2: d.target2,
          riskReward: d.riskReward,
          supports: d.supports || [],
          resistances: d.resistances || [],
          reasoning: d.reasoning,
          caution: d.caution,
          createdAt: d.createdAt,
        })),
      });
      return;
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      if (!body.symbol || !body.bias) {
        res.status(400).json({ error: 'symbol and bias are required.' });
        return;
      }

      const doc = {
        symbol: String(body.symbol).trim().toUpperCase(),
        shortName: String(body.shortName || body.symbol),
        tradeDate: String(body.tradeDate || new Date().toISOString().split('T')[0]),
        analysisStyle: String(body.analysisStyle || 'Full Day'),
        timeframe: String(body.timeframe || '5m'),
        price: Number(body.price || 0),
        dayHigh: Number(body.dayHigh || 0),
        dayLow: Number(body.dayLow || 0),
        vwap: Number(body.vwap || 0),
        rsi: body.rsi != null ? Number(body.rsi) : null,
        bias: String(body.bias),
        confidence: String(body.confidence || 'Medium'),
        entryZone: String(body.entryZone || ''),
        stopLoss: String(body.stopLoss || ''),
        target1: String(body.target1 || ''),
        target2: String(body.target2 || ''),
        riskReward: String(body.riskReward || ''),
        supports: Array.isArray(body.supports) ? body.supports : [],
        resistances: Array.isArray(body.resistances) ? body.resistances : [],
        reasoning: String(body.reasoning || ''),
        caution: String(body.caution || ''),
        createdAt: new Date().toISOString(),
      };

      const result = await col.insertOne(doc);
      res.status(201).json({
        id: String(result.insertedId),
        ...doc,
      });
      return;
    }

    if (req.method === 'DELETE') {
      const id = String(req.query?.id || '').trim();
      if (!id || !ObjectId.isValid(id)) {
        res.status(400).json({ error: 'Valid record id is required.' });
        return;
      }
      await col.deleteOne({ _id: new ObjectId(id) });
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: 'Method not allowed' });
  } catch (err: any) {
    const msg = String(err?.message || 'MongoDB trading journal error.');
    if (/alert number 80|tlsv1 alert internal error|ServerSelectionError/i.test(msg)) {
      res.status(503).json({
        error:
          'MongoDB Atlas blocked the Vercel IP (SSL alert 80). Go to MongoDB Atlas -> Network Access -> Add IP Address -> Allow Access From Anywhere (0.0.0.0/0).',
      });
      return;
    }
    res.status(500).json({ error: msg });
  }
}
