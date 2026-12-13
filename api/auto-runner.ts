import { MongoClient } from 'mongodb';
import nodemailer from 'nodemailer';
import { createClient } from '@supabase/supabase-js';
import { fetchAngelQuote, isAngelConfigured } from './_angelSmartApi.js';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

let cachedClient: Promise<MongoClient> | null = null;

function sanitizeMongoUri(raw: string): string {
  const m = raw.match(/^(mongodb(?:\+srv)?:\/\/)([^:]+):(.+)@([^@/]+.*)$/i);
  if (!m) return raw;
  const [, proto, user, pass, rest] = m;
  const safePass = pass.includes('%40') ? pass : encodeURIComponent(pass);
  return `${proto}${encodeURIComponent(decodeURIComponent(user))}:${safePass}@${rest}`;
}

async function getDb() {
  const rawUri = (process.env.MONGODB_URI || '').trim();
  if (!rawUri) throw new Error('MONGODB_URI is missing in .env');
  if (!cachedClient) {
    const client = new MongoClient(sanitizeMongoUri(rawUri), {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
      autoSelectFamily: false,
    });
    cachedClient = client.connect().catch((err) => {
      cachedClient = null;
      throw err;
    });
  }
  const client = await cachedClient;
  return client.db((process.env.MONGODB_DB || 'tracker_trading').trim() || 'tracker_trading');
}

async function getQuickPrice(symbol: string): Promise<{
  price: number;
  prevClose: number;
  high: number;
  low: number;
  source: string;
} | null> {
  if (isAngelConfigured()) {
    try {
      const q = await fetchAngelQuote(symbol, '5m', '1d');
      if (q && q.regularMarketPrice > 0) {
        return {
          price: q.regularMarketPrice,
          prevClose: q.previousClose,
          high: q.dayHigh,
          low: q.dayLow,
          source: 'angel-smartapi',
        };
      }
    } catch {
      // fall through to Yahoo
    }
  }

  try {
    const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?interval=5m&range=1d&_t=${Date.now()}`;
    const resp = await fetch(url, {
      cache: 'no-store',
      headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    const json: any = await resp.json();
    const meta = json?.chart?.result?.[0]?.meta;
    if (!meta?.regularMarketPrice) return null;
    return {
      price: Number(meta.regularMarketPrice),
      prevClose: Number(meta.chartPreviousClose ?? meta.previousClose ?? meta.regularMarketPrice),
      high: Number(meta.regularMarketDayHigh ?? meta.regularMarketPrice),
      low: Number(meta.regularMarketDayLow ?? meta.regularMarketPrice),
      source: 'yahoo-finance',
    };
  } catch {
    return null;
  }
}

async function sendAutomationEmail(to: string, subject: string, html: string, text: string) {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').replace(/\s+/g, '');
  const from = (process.env.SMTP_FROM || user).trim();

  if (!to || !host || !user || !pass) {
    return { sent: false, reason: 'SMTP env vars or recipient email not configured.' };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
  });

  const info = await transporter.sendMail({
    from: from ? `"Tracker Automation" <${from}>` : user,
    to,
    subject,
    text,
    html,
  });

  return { sent: true, messageId: info.messageId };
}

async function runSupabaseStudyReminders() {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !supabaseKey) {
    return { ok: false, reason: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing.' };
  }

  const sb = createClient(supabaseUrl, supabaseKey);

  // Current IST date & minutes
  const now = new Date();
  const istString = now.toLocaleString('en-CA', { timeZone: 'Asia/Kolkata', hour12: false });
  // en-CA yields YYYY-MM-DD, HH:mm:ss
  const [datePart, timePart = '00:00:00'] = istString.split(',').map((s) => s.trim());
  const todayStr = datePart;
  const [nowH, nowM] = timePart.split(':').map(Number);
  const nowMins = (nowH || 0) * 60 + (nowM || 0);

  // 1. Load users who enabled SMTP email preferences in cloud_state
  const { data: prefsRows, error: prefsErr } = await sb
    .from('cloud_state')
    .select('user_id, value')
    .eq('key', 'smtp_email_prefs');

  if (prefsErr) {
    return { ok: false, reason: prefsErr.message };
  }

  const usersToCheck = (prefsRows || [])
    .map((r: any) => ({
      userId: String(r.user_id),
      prefs: r.value || {},
    }))
    .filter((u) => u.prefs?.enabled && typeof u.prefs?.recipientEmail === 'string' && u.prefs.recipientEmail.includes('@'));

  let sentCount = 0;
  const sentDetails: string[] = [];

  for (const u of usersToCheck) {
    const recipient = String(u.prefs.recipientEmail).trim();

    // Check timed daily_tasks ([HH:mm])
    const { data: tasks } = await sb
      .from('daily_tasks')
      .select('id, title, task_date, completed')
      .eq('user_id', u.userId)
      .eq('task_date', todayStr)
      .eq('completed', false);

    for (const task of tasks || []) {
      const m = String(task.title || '').match(/^\[(\d{1,2}):(\d{2})\]\s*(.*)$/);
      if (!m) continue;
      const schedMins = Number(m[1]) * 60 + Number(m[2]);
      const diff = nowMins - schedMins;
      if (diff < -5 || diff > 20) continue;

      const timeStr = `${m[1].padStart(2, '0')}:${m[2]}`;
      const cleanTitle = (m[3] || task.title).trim();
      const dedupKey = `task_${task.id}_${todayStr}_${timeStr}`;

      const { error: lockErr } = await sb.from('sent_email_logs').insert({
        user_id: u.userId,
        dedup_key: dedupKey,
        email_type: 'task_reminder',
        task_id: String(task.id),
        sent_date: todayStr,
      });
      if (lockErr) continue;

      const subject = `⏰ Task Reminder (${timeStr}): ${cleanTitle}`;
      const html = `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:auto;color:#1e293b">
        <h2 style="color:#c25e1a;margin-bottom:6px">Scheduled Task Reminder</h2>
        <p style="font-size:14px"><b>${cleanTitle}</b></p>
        <p style="font-size:12px;color:#64748b">Scheduled for <b>${timeStr} IST</b> (${todayStr}) · Sent automatically from Supabase DB</p>
      </div>`;
      const text = `Task Reminder (${timeStr} IST): ${cleanTitle}`;

      const res = await sendAutomationEmail(recipient, subject, html, text);
      if (res.sent) {
        sentCount += 1;
        sentDetails.push(`task:${cleanTitle}`);
      } else {
        await sb.from('sent_email_logs').delete().eq('user_id', u.userId).eq('dedup_key', dedupKey);
      }
    }

    // Check allotted_slots for today
    const { data: slots } = await sb
      .from('allotted_slots')
      .select('id, title, start_time, end_time, slot_type, completed')
      .eq('user_id', u.userId)
      .eq('slot_date', todayStr)
      .eq('completed', false);

    for (const slot of slots || []) {
      const [sh, sm] = String(slot.start_time || '').split(':').map(Number);
      if (Number.isNaN(sh) || Number.isNaN(sm)) continue;
      const schedMins = sh * 60 + sm;
      const diff = nowMins - schedMins;
      if (diff < -5 || diff > 20) continue;

      const dedupKey = `slot_${slot.id}_${todayStr}_${slot.start_time}`;
      const { error: lockErr } = await sb.from('sent_email_logs').insert({
        user_id: u.userId,
        dedup_key: dedupKey,
        email_type: 'task_reminder',
        task_id: String(slot.id),
        sent_date: todayStr,
      });
      if (lockErr) continue;

      const subject = `📚 Study Block Starting (${slot.start_time}): ${slot.title}`;
      const html = `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:auto;color:#1e293b">
        <h2 style="color:#c25e1a;margin-bottom:6px">Timetable Block Reminder</h2>
        <p style="font-size:14px"><b>${slot.title}</b> (${slot.slot_type})</p>
        <p style="font-size:12px;color:#64748b">${slot.start_time} – ${slot.end_time} IST · Sent automatically from Supabase DB</p>
      </div>`;
      const text = `Study Block (${slot.start_time}–${slot.end_time} IST): ${slot.title}`;

      const res = await sendAutomationEmail(recipient, subject, html, text);
      if (res.sent) {
        sentCount += 1;
        sentDetails.push(`slot:${slot.title}`);
      } else {
        await sb.from('sent_email_logs').delete().eq('user_id', u.userId).eq('dedup_key', dedupKey);
      }
    }
  }

  return { ok: true, checkedUsers: usersToCheck.length, sentCount, sentDetails, istTime: `${todayStr} ${timePart}` };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const requestedTask = String(req.query?.task || req.body?.task || '').trim();
  if (requestedTask === 'study-reminders') {
    try {
      const result = await runSupabaseStudyReminders();
      res.status(result.ok ? 200 : 500).json(result);
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Study reminder runner failed.' });
    }
    return;
  }

  try {
    const db = await getDb();
    const configCol = db.collection('trading_automation_config');
    const logsCol = db.collection('trading_automation_logs');

    // GET ?mode=status -> return saved config + last 15 automation logs
    if (req.method === 'GET' && String(req.query?.mode || '') === 'status') {
      const cfg = (await configCol.findOne({ _id: 'default' as any })) || {
        email: '',
        enableAlerts: true,
        enablePremarket: true,
        enableEodSummary: true,
      };
      const logs = await logsCol.find({}).sort({ createdAt: -1 }).limit(15).toArray();
      res.status(200).json({ ok: true, config: cfg, logs });
      return;
    }

    // PUT / POST with config payload -> save automation preferences
    if (req.method === 'PUT' || (req.method === 'POST' && req.body?.mode === 'saveConfig')) {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const nextCfg = {
        email: String(body.email || '').trim(),
        enableAlerts: body.enableAlerts !== false,
        enablePremarket: body.enablePremarket !== false,
        enableEodSummary: body.enableEodSummary !== false,
        updatedAt: new Date().toISOString(),
      };
      await configCol.updateOne({ _id: 'default' as any }, { $set: nextCfg }, { upsert: true });
      res.status(200).json({ ok: true, config: nextCfg });
      return;
    }

    // Execute background automation (GET cron or POST manual trigger)
    const task = String(req.query?.task || req.body?.task || 'all');
    const cfg: any = (await configCol.findOne({ _id: 'default' as any })) || {};
    const recipient = String(cfg.email || process.env.SMTP_USER || '').trim();

    const uiDoc: any = (await db.collection('trading_ui_state').findOne({ _id: 'default' as any })) || {};
    const uiState = uiDoc?.state || {};
    const alerts: any[] = Array.isArray(uiState.alerts) ? uiState.alerts : [];
    const watchlist: string[] = Array.isArray(uiState.watchlist) && uiState.watchlist.length > 0
      ? uiState.watchlist.slice(0, 6)
      : ['RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS'];
    const paperOrders: any[] = Array.isArray(uiState.paperOrders) ? uiState.paperOrders : [];

    const triggeredAlerts: string[] = [];
    const watchlistSnapshots: Array<{ symbol: string; price: number; pct: number; high: number; low: number; source: string }> = [];

    // 1. Evaluate active Price Alerts in background
    if ((task === 'all' || task === 'alerts') && cfg.enableAlerts !== false) {
      const activeAlerts = alerts.filter((a) => a && a.active && !a.triggered);
      const uniqueSyms = Array.from(new Set(activeAlerts.map((a) => String(a.symbol))));
      const priceMap = new Map<string, number>();

      for (const sym of uniqueSyms.slice(0, 10)) {
        const q = await getQuickPrice(sym);
        if (q) priceMap.set(sym, q.price);
      }

      let alertsChanged = false;
      for (const a of alerts) {
        if (!a?.active || a.triggered) continue;
        const px = priceMap.get(String(a.symbol));
        if (px === undefined) continue;

        const hit =
          (a.condition === 'price_above' && px >= Number(a.value)) ||
          (a.condition === 'price_below' && px <= Number(a.value));

        if (hit) {
          a.triggered = true;
          a.active = false;
          a.triggeredAt = new Date().toISOString();
          alertsChanged = true;
          triggeredAlerts.push(
            `${a.symbol} (${a.condition === 'price_above' ? '>=' : '<='} ₹${a.value}) hit @ ₹${px}`
          );
        }
      }

      if (alertsChanged) {
        await db.collection('trading_ui_state').updateOne(
          { _id: 'default' as any },
          { $set: { 'state.alerts': alerts, updatedAt: new Date().toISOString() } },
          { upsert: true }
        );
      }
    }

    // 2. Watchlist & EOD / Pre-Market Summary
    if (task === 'all' || task === 'premarket' || task === 'eod') {
      for (const sym of watchlist) {
        const q = await getQuickPrice(sym);
        if (!q) continue;
        const pct = q.prevClose > 0 ? Number((((q.price - q.prevClose) / q.prevClose) * 100).toFixed(2)) : 0;
        watchlistSnapshots.push({
          symbol: sym,
          price: q.price,
          pct,
          high: q.high,
          low: q.low,
          source: q.source,
        });
      }
    }

    const recentAnalyses = await db
      .collection('trading_analyses')
      .find({})
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray();

    // 3. Send email if alerts triggered or EOD / Pre-Market summary requested
    let emailResult: { sent: boolean; reason?: string; messageId?: string } = {
      sent: false,
      reason: 'No email condition matched',
    };

    const shouldSendSummary =
      (task === 'premarket' && cfg.enablePremarket !== false) ||
      (task === 'eod' && cfg.enableEodSummary !== false) ||
      task === 'all';

    if (recipient && (triggeredAlerts.length > 0 || shouldSendSummary)) {
      const istNow = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
      const subject =
        triggeredAlerts.length > 0
          ? `🚨 ${triggeredAlerts.length} Stock Alert(s) Triggered — Tracker`
          : `📊 Hands-Free Market & Trading Digest (${istNow})`;

      const rowsHtml = watchlistSnapshots
        .map(
          (w) =>
            `<tr><td style="padding:6px 10px;border-bottom:1px solid #e2e8f0"><b>${w.symbol}</b></td><td style="padding:6px 10px;border-bottom:1px solid #e2e8f0">₹${w.price}</td><td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;color:${
              w.pct >= 0 ? '#16a34a' : '#dc2626'
            }">${w.pct >= 0 ? '+' : ''}${w.pct}%</td><td style="padding:6px 10px;border-bottom:1px solid #e2e8f0">₹${w.low} - ₹${w.high}</td></tr>`
        )
        .join('');

      const alertsHtml =
        triggeredAlerts.length > 0
          ? `<div style="background:#fef2f2;border:1px solid #fecaca;padding:12px;border-radius:8px;margin-bottom:16px"><b>Triggered Alerts:</b><ul>${triggeredAlerts
              .map((t) => `<li>${t}</li>`)
              .join('')}</ul></div>`
          : '';

      const html = `
        <div style="font-family:system-ui,sans-serif;max-width:620px;margin:auto;color:#0f172a">
          <h2 style="color:#4f46e5;margin-bottom:4px">Tracker Hands-Free Automation</h2>
          <p style="font-size:12px;color:#64748b;margin-top:0">Run time: ${istNow} IST · Task: ${task}</p>
          ${alertsHtml}
          <h3 style="margin-bottom:8px">Watchlist Snapshot</h3>
          <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px">
            <thead><tr style="background:#f8fafc;text-align:left"><th style="padding:6px 10px">Symbol</th><th style="padding:6px 10px">Price</th><th style="padding:6px 10px">Change</th><th style="padding:6px 10px">Day Range</th></tr></thead>
            <tbody>${rowsHtml || '<tr><td colspan="4" style="padding:8px">No watchlist quotes fetched.</td></tr>'}</tbody>
          </table>
          <p style="font-size:13px"><b>Paper Orders Logged:</b> ${paperOrders.length} · <b>Saved AI Setups:</b> ${recentAnalyses.length}</p>
        </div>
      `;

      const text = [
        `Tracker Hands-Free Automation (${istNow} IST)`,
        triggeredAlerts.length ? `Triggered Alerts:\n- ${triggeredAlerts.join('\n- ')}` : '',
        watchlistSnapshots.length
          ? `Watchlist:\n${watchlistSnapshots.map((w) => `${w.symbol}: ₹${w.price} (${w.pct}%)`).join('\n')}`
          : '',
        `Paper Orders: ${paperOrders.length} | Saved AI Setups: ${recentAnalyses.length}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      emailResult = await sendAutomationEmail(recipient, subject, html, text);
    }

    const logEntry = {
      task,
      triggeredCount: triggeredAlerts.length,
      triggeredAlerts,
      watchlistCount: watchlistSnapshots.length,
      paperOrdersCount: paperOrders.length,
      emailSent: emailResult.sent,
      emailNote: emailResult.reason || emailResult.messageId || 'Sent',
      createdAt: new Date().toISOString(),
    };

    await logsCol.insertOne(logEntry);

    res.status(200).json({ ok: true, log: logEntry, watchlistSnapshots });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Automation runner failed.' });
  }
}
