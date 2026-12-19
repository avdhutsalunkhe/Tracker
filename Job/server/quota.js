import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve('data');
const QUOTA_FILE = path.join(DATA_DIR, 'quota.json');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export function getDailyLimit() {
  const n = Number(process.env.WA_DAILY_LIMIT || 6);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 6) : 6;
}

export function getQuotaStatus() {
  ensureDir();
  const today = todayStr();
  const limit = getDailyLimit();
  try {
    if (fs.existsSync(QUOTA_FILE)) {
      const raw = JSON.parse(fs.readFileSync(QUOTA_FILE, 'utf8'));
      if (raw.date === today) {
        const used = Number(raw.used || 0);
        return { date: today, used, limit, remaining: Math.max(0, limit - used) };
      }
    }
  } catch {
    // ignore corrupt quota file
  }
  return { date: today, used: 0, limit, remaining: limit };
}

export function consumeQuota() {
  const status = getQuotaStatus();
  if (status.remaining <= 0) {
    throw new Error(`Daily WhatsApp limit reached (${status.used}/${status.limit} requests used today).`);
  }
  ensureDir();
  const next = { date: status.date, used: status.used + 1 };
  fs.writeFileSync(QUOTA_FILE, JSON.stringify(next, null, 2));
  return {
    date: status.date,
    used: next.used,
    limit: status.limit,
    remaining: Math.max(0, status.limit - next.used),
  };
}
