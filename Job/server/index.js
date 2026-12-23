import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { getQuotaStatus, consumeQuota } from './quota.js';
import { collectFromWhatsAppChannels } from './whatsappCollector.js';
import { matchJobsWithResume } from './geminiMatcher.js';
import { enrichMessagesWithYouTube } from './youtubeHelper.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const RESUME_PATH = path.resolve('resume.md');
const DATA_DIR = path.resolve('data');
const JOBS_FILE = path.join(DATA_DIR, 'jobs.json');

function readResume() {
  if (!fs.existsSync(RESUME_PATH)) return '';
  return fs.readFileSync(RESUME_PATH, 'utf8');
}

function readJobs() {
  if (!fs.existsSync(JOBS_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(JOBS_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function saveJobs(jobs) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(JOBS_FILE, JSON.stringify(jobs, null, 2));
}

function getChannels() {
  return String(process.env.WA_CHANNELS || 'Latest Off-Campus Jobs,KN Academy Campus JOBS,Last Moment Tuitions')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

app.get('/api/status', (_req, res) => {
  res.json({
    quota: getQuotaStatus(),
    channels: getChannels(),
    hasGeminiKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
  });
});

app.get('/api/resume', (_req, res) => {
  res.json({ markdown: readResume() });
});

app.post('/api/resume', (req, res) => {
  const markdown = String(req.body?.markdown || '');
  fs.writeFileSync(RESUME_PATH, markdown, 'utf8');
  res.json({ ok: true });
});

app.get('/api/jobs', (_req, res) => {
  res.json({ jobs: readJobs() });
});

app.delete('/api/jobs/:id', (req, res) => {
  const next = readJobs().filter((j) => j.id !== req.params.id);
  saveJobs(next);
  res.json({ ok: true, jobs: next });
});

app.post('/api/collect-whatsapp', async (req, res) => {
  try {
    const currentQuota = getQuotaStatus();
    if (currentQuota.remaining <= 0) {
      return res.status(400).json({
        error: `Daily WhatsApp limit reached (${currentQuota.used}/${currentQuota.limit} requests used today).`,
        quota: currentQuota,
      });
    }

    const customChannels = Array.isArray(req.body?.channels) && req.body.channels.length
      ? req.body.channels
      : getChannels();

    const rawBatches = await collectFromWhatsAppChannels(customChannels);
    const quota = consumeQuota();
    const batches = rawBatches.length ? await enrichMessagesWithYouTube(rawBatches) : [];
    const resumeMd = readResume();
    const matched = batches.length ? await matchJobsWithResume(batches, resumeMd) : [];
    const merged = [...matched, ...readJobs()];
    saveJobs(merged);

    res.json({ ok: true, quota, addedCount: matched.length, jobs: merged });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'WhatsApp collection failed', quota: getQuotaStatus() });
  }
});

app.post('/api/analyze-text', async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim();
    const channel = String(req.body?.channel || 'Manual Paste').trim();
    if (!text) return res.status(400).json({ error: 'Paste WhatsApp job text first.' });

    const batches = await enrichMessagesWithYouTube([{ channel, messages: [text] }]);
    const matched = await matchJobsWithResume(batches, readResume());
    const merged = [...matched, ...readJobs()];
    saveJobs(merged);
    res.json({ ok: true, addedCount: matched.length, jobs: merged });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'AI analysis failed' });
  }
});

const port = Number(process.env.PORT || 4050);
app.listen(port, () => {
  console.log(`WhatsApp Job AI Matcher backend running at http://localhost:${port}`);
});
