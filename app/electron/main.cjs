const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { createClient } = require('@supabase/supabase-js');

/**
 * Load .env strictly inside the Electron Main Process (Node.js).
 * Secrets are NEVER passed to the React renderer or bundled into dist/.
 */
function loadEnvFile() {
  const candidates = [
    path.join(app.getPath('userData'), '.env'),
    path.join(__dirname, '../.env'),
    path.join(__dirname, '../../.env'),
  ];
  const env = {};
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!env[key] && val) env[key] = val;
    }
  }
  return env;
}

function getSecrets() {
  const fileEnv = loadEnvFile();
  const get = (...keys) => {
    for (const k of keys) {
      if (process.env[k]) return process.env[k];
      if (fileEnv[k]) return fileEnv[k];
    }
    return '';
  };
  return {
    supabaseUrl: get('SUPABASE_URL', 'VITE_SUPABASE_URL'),
    supabaseAnonKey: get('SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY'),
    supabaseUserId: get('SUPABASE_USER_ID', 'VITE_SUPABASE_USER_ID', 'USER_ID'),
    geminiApiKey: get('GEMINI_API_KEY', 'VITE_GEMINI_API_KEY'),
  };
}

function getSupabaseClient() {
  const { supabaseUrl, supabaseAnonKey } = getSecrets();
  if (!supabaseUrl || !supabaseAnonKey) return null;
  return createClient(supabaseUrl, supabaseAnonKey);
}

async function callGeminiMain(prompt) {
  const { geminiApiKey } = getSecrets();
  if (!geminiApiKey) throw new Error('GEMINI_API_KEY is not set in .env');
  const models = ['gemini-2.0-flash', 'gemini-1.5-flash'];
  let lastErr = 'Gemini request failed';

  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.35 },
        }),
      }
    );
    if (res.ok) {
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) return text;
    } else {
      lastErr = `Gemini (${model}) HTTP ${res.status}`;
    }
  }
  throw new Error(lastErr);
}

function registerIpc() {
  // Only expose boolean readiness — never secret strings
  ipcMain.handle('env:status', () => {
    const s = getSecrets();
    return {
      hasSupabase: Boolean(s.supabaseUrl && s.supabaseAnonKey),
      hasUserId: Boolean(s.supabaseUserId),
      hasGemini: Boolean(s.geminiApiKey),
    };
  });

  ipcMain.handle('mistakes:fetch', async (_e, userIdOverride) => {
    const client = getSupabaseClient();
    const uid = (userIdOverride || getSecrets().supabaseUserId || '').trim();
    if (!client || !uid) {
      throw new Error('Supabase .env or User ID missing.');
    }
    const [mRes, sRes, tRes] = await Promise.all([
      client.from('mistake_logs').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
      client.from('gate_subjects').select('id, name, color').eq('user_id', uid),
      client.from('gate_topics').select('id, subject_id, topic_name').eq('user_id', uid),
    ]);
    if (mRes.error) throw new Error(mRes.error.message);
    if (sRes.error) throw new Error(sRes.error.message);
    return { mistakes: mRes.data || [], subjects: sRes.data || [], topics: tRes.data || [] };
  });

  ipcMain.handle('mistakes:upsert', async (_e, { item, userIdOverride }) => {
    const client = getSupabaseClient();
    const uid = (userIdOverride || getSecrets().supabaseUserId || '').trim();
    if (!client || !uid) return { ok: false };
    const { error } = await client.from('mistake_logs').upsert({ ...item, user_id: uid });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

  ipcMain.handle('mistakes:delete', async (_e, { id, userIdOverride }) => {
    const client = getSupabaseClient();
    const uid = (userIdOverride || getSecrets().supabaseUserId || '').trim();
    if (!client || !uid) return { ok: false };
    const { error } = await client.from('mistake_logs').delete().eq('id', id).eq('user_id', uid);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

  ipcMain.handle('ai:quiz', async (_e, mistakes) => {
    const sample = (mistakes || []).slice(0, 10).map((m) => ({
      title: m.title,
      category: m.category,
      rule: m.fix_note || '',
    }));
    const prompt = `You are a strict GATE CS/DA exam coach. Based ONLY on these student mistakes, generate 5 challenging MCQ questions that specifically test whether the student has fixed these exact traps.
Return STRICT JSON array (no markdown fences) with objects:
[{"question": "...", "options": ["A", "B", "C", "D"], "correctIndex": 0, "explanation": "...", "sourceMistake": "..."}]

Mistakes:
${JSON.stringify(sample, null, 2)}`;
    const raw = await callGeminiMain(prompt);
    return JSON.parse(raw.replace(/```json|```/g, '').trim());
  });

  ipcMain.handle('ai:extractTrap', async (_e, rawNote) => {
    const prompt = `Analyze this student's wrong question or mistake note for GATE CS/DA and extract:
1. "title": crisp 1-line summary of the mistake/trap
2. "category": exact one of ["Conceptual Gap", "Silly / Calculation", "Formula Forgotten", "Time Pressure"]
3. "fix_note": clear 1-2 line "Rule to Remember" so they never repeat this mistake.

Return STRICT JSON object (no markdown fences):
{"title": "...", "category": "...", "fix_note": "..."}

Input:
${rawNote}`;
    const raw = await callGeminiMain(prompt);
    return JSON.parse(raw.replace(/```json|```/g, '').trim());
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 940,
    minHeight: 620,
    title: 'Mistake Studio Pro',
    backgroundColor: '#090d16',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
