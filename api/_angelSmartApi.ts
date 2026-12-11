import crypto from 'crypto';

const SMARTAPI_BASE = 'https://apiconnect.angelone.in';

export interface AngelCandle {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface AngelQuoteResult {
  symbol: string;
  shortName: string;
  exchangeName: string;
  currency: string;
  regularMarketPrice: number;
  previousClose: number;
  dayHigh: number;
  dayLow: number;
  marketState: string;
  interval: string;
  range: string;
  source: 'angel-smartapi';
  candles: AngelCandle[];
  depth?: {
    buy: Array<{ price: number; quantity: number; orders: number }>;
    sell: Array<{ price: number; quantity: number; orders: number }>;
  };
}

let cachedJwt: string | null = null;
let jwtObtainedAt = 0;
let inFlightLogin: Promise<string> | null = null;
const JWT_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

// Rate-limit safe caches (per Angel SmartAPI limits):
// - loginByPassword: 1 req/sec -> single-flight + 6h JWT cache
// - searchScrip: 1 req/sec -> static map + permanent in-memory cache + single-flight
// - getCandleData: 2 req/sec, 40 req/min, 2000 req/hr -> 30s cache per symbol|interval|range
// - market/v1/quote: 10 req/sec, 500 req/min, 5000 req/hr -> 250ms dedup + single-flight
const CANDLE_CACHE_TTL_MS = 30 * 1000;
const QUOTE_DEDUP_MS = 250;

const tokenCache = new Map<
  string,
  { exchange: 'NSE' | 'BSE'; symboltoken: string; tradingsymbol: string }
>();
const inFlightSearch = new Map<
  string,
  Promise<{ exchange: 'NSE' | 'BSE'; symboltoken: string; tradingsymbol: string } | null>
>();
const candleCache = new Map<string, { fetchedAt: number; candles: AngelCandle[] }>();
const inFlightCandles = new Map<string, Promise<AngelCandle[]>>();
const quoteCache = new Map<string, { fetchedAt: number; data: any }>();
const inFlightQuote = new Map<string, Promise<any>>();

// Pre-resolved NSE tokens (avoids searchScrip 1 req/sec limit for popular stocks & indices)
const KNOWN_TOKENS: Record<string, { exchange: 'NSE' | 'BSE'; symboltoken: string; tradingsymbol: string }> = {
  '^NSEI': { exchange: 'NSE', symboltoken: '99926000', tradingsymbol: 'Nifty 50' },
  'NIFTY50': { exchange: 'NSE', symboltoken: '99926000', tradingsymbol: 'Nifty 50' },
  '^NSEBANK': { exchange: 'NSE', symboltoken: '99926009', tradingsymbol: 'Nifty Bank' },
  'BANKNIFTY': { exchange: 'NSE', symboltoken: '99926009', tradingsymbol: 'Nifty Bank' },
  '^BSESN': { exchange: 'NSE', symboltoken: '99919000', tradingsymbol: 'SENSEX' },
  'RELIANCE.NS': { exchange: 'NSE', symboltoken: '2885', tradingsymbol: 'RELIANCE-EQ' },
  'TCS.NS': { exchange: 'NSE', symboltoken: '11536', tradingsymbol: 'TCS-EQ' },
  'HDFCBANK.NS': { exchange: 'NSE', symboltoken: '1333', tradingsymbol: 'HDFCBANK-EQ' },
  'INFY.NS': { exchange: 'NSE', symboltoken: '1594', tradingsymbol: 'INFY-EQ' },
  'ICICIBANK.NS': { exchange: 'NSE', symboltoken: '4963', tradingsymbol: 'ICICIBANK-EQ' },
  'SBIN.NS': { exchange: 'NSE', symboltoken: '3045', tradingsymbol: 'SBIN-EQ' },
  'BHARTIARTL.NS': { exchange: 'NSE', symboltoken: '10604', tradingsymbol: 'BHARTIARTL-EQ' },
  'ITC.NS': { exchange: 'NSE', symboltoken: '1660', tradingsymbol: 'ITC-EQ' },
  'LT.NS': { exchange: 'NSE', symboltoken: '11483', tradingsymbol: 'LT-EQ' },
  'AXISBANK.NS': { exchange: 'NSE', symboltoken: '5900', tradingsymbol: 'AXISBANK-EQ' },
  'KOTAKBANK.NS': { exchange: 'NSE', symboltoken: '1922', tradingsymbol: 'KOTAKBANK-EQ' },
  'BAJFINANCE.NS': { exchange: 'NSE', symboltoken: '317', tradingsymbol: 'BAJFINANCE-EQ' },
  'MARUTI.NS': { exchange: 'NSE', symboltoken: '10999', tradingsymbol: 'MARUTI-EQ' },
  'SUNPHARMA.NS': { exchange: 'NSE', symboltoken: '3351', tradingsymbol: 'SUNPHARMA-EQ' },
  'TITAN.NS': { exchange: 'NSE', symboltoken: '3506', tradingsymbol: 'TITAN-EQ' },
  'WIPRO.NS': { exchange: 'NSE', symboltoken: '3787', tradingsymbol: 'WIPRO-EQ' },
  'HCLTECH.NS': { exchange: 'NSE', symboltoken: '7229', tradingsymbol: 'HCLTECH-EQ' },
  'ADANIENT.NS': { exchange: 'NSE', symboltoken: '25', tradingsymbol: 'ADANIENT-EQ' },
};

export function isAngelConfigured(): boolean {
  return Boolean(
    process.env.ANGEL_API_KEY?.trim() &&
      process.env.ANGEL_CLIENT_CODE?.trim() &&
      process.env.ANGEL_PIN?.trim() &&
      process.env.ANGEL_TOTP_SECRET?.trim()
  );
}

function base32ToBuffer(base32: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateTotp(secret: string): string {
  const key = base32ToBuffer(secret);
  const epoch = Math.floor(Date.now() / 1000);
  const counter = Math.floor(epoch / 30);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, '0');
}

function smartHeaders(jwt?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-UserType': 'USER',
    'X-SourceID': 'WEB',
    'X-ClientLocalIP': '127.0.0.1',
    'X-ClientPublicIP': '127.0.0.1',
    'X-MACAddress': '00:00:00:00:00:00',
    'X-PrivateKey': (process.env.ANGEL_API_KEY || '').trim(),
  };
  if (jwt) headers.Authorization = `Bearer ${jwt}`;
  return headers;
}

async function getAngelJwt(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedJwt && Date.now() - jwtObtainedAt < JWT_TTL_MS) {
    return cachedJwt;
  }
  if (inFlightLogin) return inFlightLogin;

  inFlightLogin = (async () => {
    try {
      const clientcode = (process.env.ANGEL_CLIENT_CODE || '').trim();
      const password = (process.env.ANGEL_PIN || '').trim();
      const totpSecret = (process.env.ANGEL_TOTP_SECRET || '').trim();
      const totp = generateTotp(totpSecret);

      const resp = await fetch(`${SMARTAPI_BASE}/rest/auth/angelbroking/user/v1/loginByPassword`, {
        method: 'POST',
        headers: smartHeaders(),
        body: JSON.stringify({ clientcode, password, totp }),
      });

      const json: any = await resp.json().catch(() => null);
      const jwt = json?.data?.jwtToken;
      if (!resp.ok || !json?.status || !jwt) {
        cachedJwt = null;
        throw new Error(json?.message || `Angel SmartAPI login failed (HTTP ${resp.status})`);
      }

      cachedJwt = jwt;
      jwtObtainedAt = Date.now();
      return jwt;
    } finally {
      inFlightLogin = null;
    }
  })();

  return inFlightLogin;
}

async function smartPost<T = any>(path: string, body: unknown, retryAuth = true): Promise<T> {
  const jwt = await getAngelJwt(false);
  const resp = await fetch(`${SMARTAPI_BASE}${path}`, {
    method: 'POST',
    headers: smartHeaders(jwt),
    body: JSON.stringify(body),
  });
  const json: any = await resp.json().catch(() => null);

  if (
    retryAuth &&
    (resp.status === 401 ||
      json?.errorcode === 'AG8001' ||
      json?.errorcode === 'AG8002' ||
      /invalid token/i.test(String(json?.message || '')))
  ) {
    const freshJwt = await getAngelJwt(true);
    const retryResp = await fetch(`${SMARTAPI_BASE}${path}`, {
      method: 'POST',
      headers: smartHeaders(freshJwt),
      body: JSON.stringify(body),
    });
    const retryJson: any = await retryResp.json().catch(() => null);
    if (!retryResp.ok || !retryJson?.status) {
      throw new Error(retryJson?.message || `SmartAPI error ${retryResp.status}`);
    }
    return retryJson as T;
  }

  if (!resp.ok || !json?.status) {
    throw new Error(json?.message || `SmartAPI error ${resp.status}`);
  }
  return json as T;
}

async function resolveAngelToken(
  rawSymbol: string
): Promise<{ exchange: 'NSE' | 'BSE'; symboltoken: string; tradingsymbol: string } | null> {
  const upper = rawSymbol.trim().toUpperCase();
  if (KNOWN_TOKENS[upper]) return KNOWN_TOKENS[upper];
  if (tokenCache.has(upper)) return tokenCache.get(upper)!;
  if (inFlightSearch.has(upper)) return inFlightSearch.get(upper)!;

  const p = (async () => {
    try {
      const isBse = upper.endsWith('.BO');
      const exchange: 'NSE' | 'BSE' = isBse ? 'BSE' : 'NSE';
      const clean = upper.replace(/\.(NS|BO)$/i, '');
      const searchQuery = exchange === 'NSE' ? `${clean}-EQ` : clean;

      const json = await smartPost<{
        data?: Array<{ exchange?: string; tradingsymbol?: string; symboltoken?: string }>;
      }>('/rest/secure/angelbroking/order/v1/searchScrip', { exchange, searchscrip: searchQuery });

      const list = Array.isArray(json?.data) ? json.data : [];
      const exactEq = list.find(
        (s) =>
          s.tradingsymbol?.toUpperCase() === `${clean}-EQ` ||
          s.tradingsymbol?.toUpperCase() === clean
      );
      const pick = exactEq || list[0];
      if (!pick?.symboltoken) return null;

      const resolved = {
        exchange,
        symboltoken: String(pick.symboltoken),
        tradingsymbol: String(pick.tradingsymbol || clean),
      };
      tokenCache.set(upper, resolved);
      return resolved;
    } finally {
      inFlightSearch.delete(upper);
    }
  })();

  inFlightSearch.set(upper, p);
  return p;
}

function formatIstDateTime(ms: number): string {
  const ist = new Date(ms + 5.5 * 3600 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function mapInterval(interval: string): { angelInterval: string; sec: number } {
  switch (interval) {
    case '1m':
      return { angelInterval: 'ONE_MINUTE', sec: 60 };
    case '2m':
      return { angelInterval: 'THREE_MINUTE', sec: 180 };
    case '5m':
      return { angelInterval: 'FIVE_MINUTE', sec: 300 };
    case '15m':
      return { angelInterval: 'FIFTEEN_MINUTE', sec: 900 };
    case '30m':
      return { angelInterval: 'THIRTY_MINUTE', sec: 1800 };
    case '60m':
    case '1h':
      return { angelInterval: 'ONE_HOUR', sec: 3600 };
    case '1d':
    case '1wk':
      return { angelInterval: 'ONE_DAY', sec: 86400 };
    default:
      return { angelInterval: 'FIVE_MINUTE', sec: 300 };
  }
}

function getFromMs(range: string, nowMs: number): number {
  const dayMs = 24 * 3600 * 1000;
  switch (range) {
    case '1d':
      return nowMs - 3 * dayMs;
    case '5d':
      return nowMs - 7 * dayMs;
    case '1mo':
      return nowMs - 30 * dayMs;
    case '3mo':
      return nowMs - 90 * dayMs;
    case '6mo':
      return nowMs - 180 * dayMs;
    case '1y':
      return nowMs - 365 * dayMs;
    default:
      return nowMs - 3 * dayMs;
  }
}

async function getCachedCandles(
  resolved: { exchange: 'NSE' | 'BSE'; symboltoken: string },
  interval: string,
  range: string,
  angelInterval: string
): Promise<AngelCandle[]> {
  const key = `${resolved.exchange}:${resolved.symboltoken}:${interval}:${range}`;
  const cached = candleCache.get(key);
  const nowMs = Date.now();
  if (cached && nowMs - cached.fetchedAt < CANDLE_CACHE_TTL_MS) {
    return cached.candles.map((c) => ({ ...c }));
  }
  if (inFlightCandles.has(key)) {
    const res = await inFlightCandles.get(key)!;
    return res.map((c) => ({ ...c }));
  }

  const p = (async () => {
    try {
      const fromdate = formatIstDateTime(getFromMs(range, nowMs));
      const todate = formatIstDateTime(nowMs);
      const candleResp = await smartPost<{
        data?: Array<[string, number, number, number, number, number]>;
      }>('/rest/secure/angelbroking/historical/v1/getCandleData', {
        exchange: resolved.exchange,
        symboltoken: resolved.symboltoken,
        interval: angelInterval,
        fromdate,
        todate,
      });

      const rawBars = Array.isArray(candleResp?.data) ? candleResp.data : [];
      let parsed: AngelCandle[] = rawBars
        .map((row) => {
          const ts = Math.floor(new Date(row[0]).getTime() / 1000);
          if (!Number.isFinite(ts)) return null;
          return {
            ts,
            open: Number(row[1]),
            high: Number(row[2]),
            low: Number(row[3]),
            close: Number(row[4]),
            volume: Number(row[5] || 0),
          };
        })
        .filter((c): c is AngelCandle => c !== null);

      if (range === '1d' && parsed.length > 0) {
        const todayIst = formatIstDateTime(nowMs).slice(0, 10);
        const todayCandles = parsed.filter(
          (c) => formatIstDateTime(c.ts * 1000).slice(0, 10) === todayIst
        );
        if (todayCandles.length > 0) {
          parsed = todayCandles;
        }
      }

      candleCache.set(key, { fetchedAt: Date.now(), candles: parsed });
      return parsed;
    } finally {
      inFlightCandles.delete(key);
    }
  })();

  inFlightCandles.set(key, p);
  const out = await p;
  return out.map((c) => ({ ...c }));
}

async function getFastLiveQuote(resolved: { exchange: 'NSE' | 'BSE'; symboltoken: string }) {
  const key = `${resolved.exchange}:${resolved.symboltoken}`;
  const cached = quoteCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < QUOTE_DEDUP_MS) {
    return cached.data;
  }
  if (inFlightQuote.has(key)) {
    return inFlightQuote.get(key)!;
  }

  const p = (async () => {
    try {
      const quoteResp = await smartPost<{ data?: { fetched?: Array<any> } }>(
        '/rest/secure/angelbroking/market/v1/quote/',
        {
          mode: 'FULL',
          exchangeTokens: { [resolved.exchange]: [resolved.symboltoken] },
        }
      );
      const fetched = quoteResp?.data?.fetched?.[0] || {};
      quoteCache.set(key, { fetchedAt: Date.now(), data: fetched });
      return fetched;
    } finally {
      inFlightQuote.delete(key);
    }
  })();

  inFlightQuote.set(key, p);
  return p;
}

export async function fetchAngelQuote(
  rawSymbol: string,
  interval: string,
  range: string
): Promise<AngelQuoteResult | null> {
  if (!isAngelConfigured()) return null;

  const resolved = await resolveAngelToken(rawSymbol);
  if (!resolved) return null;

  const { angelInterval, sec } = mapInterval(interval);
  const nowMs = Date.now();

  // Parallel: cached historical candles (30s TTL -> <= 2 req/min) + fast live quote (10 req/sec limit)
  const [candles, q] = await Promise.all([
    getCachedCandles(resolved, interval, range, angelInterval),
    getFastLiveQuote(resolved),
  ]);

  const ltp = Number(q.ltp || candles[candles.length - 1]?.close || 0);
  const prevClose = Number(q.close || candles[0]?.open || ltp);
  const dayHigh = Number(q.high || ltp);
  const dayLow = Number(q.low || ltp);

  // Merge live real-time tick into current forming candle
  if (ltp > 0 && sec < 86400) {
    const bucketTs = Math.floor(nowMs / 1000 / sec) * sec;
    const last = candles[candles.length - 1];
    if (!last || bucketTs > last.ts) {
      const openPx = last ? last.close : ltp;
      candles.push({
        ts: bucketTs,
        open: openPx,
        high: Math.max(openPx, ltp),
        low: Math.min(openPx, ltp),
        close: ltp,
        volume: Number(q.lastTradeQty || 0),
      });
    } else if (bucketTs === last.ts) {
      last.close = ltp;
      if (ltp > last.high) last.high = ltp;
      if (ltp < last.low) last.low = ltp;
    }
  }

  return {
    symbol: rawSymbol.trim().toUpperCase(),
    shortName: resolved.tradingsymbol,
    exchangeName: resolved.exchange,
    currency: 'INR',
    regularMarketPrice: ltp,
    previousClose: prevClose,
    dayHigh,
    dayLow,
    marketState: 'REGULAR',
    interval,
    range,
    source: 'angel-smartapi',
    candles,
    depth: q.depth
      ? {
          buy: Array.isArray(q.depth.buy) ? q.depth.buy : [],
          sell: Array.isArray(q.depth.sell) ? q.depth.sell : [],
        }
      : undefined,
  };
}
