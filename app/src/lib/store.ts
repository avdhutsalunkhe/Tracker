import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppConfig, GateSubject, MistakeCategory, MistakeLog, QuizQuestion } from '../types';

const CONFIG_KEY = 'mistake_studio_config_v1';
const LOCAL_MISTAKES_KEY = 'mistake_studio_logs_v1';
const LOCAL_SUBJECTS_KEY = 'mistake_studio_subjects_v1';

export function loadConfig(): AppConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    supabaseUrl: '',
    supabaseAnonKey: '',
    userId: '',
    geminiApiKey: '',
  };
}

export function saveConfig(cfg: AppConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
}

export function loadLocalMistakes(): MistakeLog[] {
  try {
    const raw = localStorage.getItem(LOCAL_MISTAKES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalMistakes(list: MistakeLog[]): void {
  localStorage.setItem(LOCAL_MISTAKES_KEY, JSON.stringify(list));
}

export function loadLocalSubjects(): GateSubject[] {
  try {
    const raw = localStorage.getItem(LOCAL_SUBJECTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalSubjects(list: GateSubject[]): void {
  localStorage.setItem(LOCAL_SUBJECTS_KEY, JSON.stringify(list));
}

export function getClient(cfg: AppConfig): SupabaseClient | null {
  if (!cfg.supabaseUrl.trim() || !cfg.supabaseAnonKey.trim()) return null;
  return createClient(cfg.supabaseUrl.trim(), cfg.supabaseAnonKey.trim());
}

export async function fetchFromSupabase(cfg: AppConfig): Promise<{
  mistakes: MistakeLog[];
  subjects: GateSubject[];
}> {
  const client = getClient(cfg);
  if (!client || !cfg.userId.trim()) {
    throw new Error('Configure Supabase URL, Anon Key, and User ID in Settings.');
  }
  const [mRes, sRes] = await Promise.all([
    client
      .from('mistake_logs')
      .select('*')
      .eq('user_id', cfg.userId.trim())
      .order('created_at', { ascending: false }),
    client
      .from('gate_subjects')
      .select('id, name, color')
      .eq('user_id', cfg.userId.trim()),
  ]);
  if (mRes.error) throw new Error(mRes.error.message);
  if (sRes.error) throw new Error(sRes.error.message);

  const mistakes = (mRes.data || []) as MistakeLog[];
  const subjects = (sRes.data || []) as GateSubject[];
  saveLocalMistakes(mistakes);
  saveLocalSubjects(subjects);
  return { mistakes, subjects };
}

export async function upsertMistakeRemote(cfg: AppConfig, item: MistakeLog): Promise<void> {
  const client = getClient(cfg);
  if (!client || !cfg.userId.trim()) return;
  const payload = { ...item, user_id: cfg.userId.trim() };
  const { error } = await client.from('mistake_logs').upsert(payload);
  if (error) throw new Error(error.message);
}

export async function deleteMistakeRemote(cfg: AppConfig, id: string): Promise<void> {
  const client = getClient(cfg);
  if (!client || !cfg.userId.trim()) return;
  const { error } = await client
    .from('mistake_logs')
    .delete()
    .eq('id', id)
    .eq('user_id', cfg.userId.trim());
  if (error) throw new Error(error.message);
}

async function callGemini(apiKey: string, prompt: string): Promise<string> {
  if (!apiKey.trim()) throw new Error('Add your Gemini API Key in Settings first.');
  const models = ['gemini-2.0-flash', 'gemini-1.5-flash'];
  let lastErr = 'Gemini request failed';

  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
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

export async function generateMistakeQuiz(
  apiKey: string,
  mistakes: MistakeLog[]
): Promise<QuizQuestion[]> {
  const sample = mistakes.slice(0, 10).map((m) => ({
    title: m.title,
    category: m.category,
    rule: m.fix_note || '',
  }));

  const prompt = `You are a strict GATE CS/DA exam coach. Based ONLY on these student mistakes, generate 5 challenging MCQ questions that specifically test whether the student has fixed these exact traps.
Return STRICT JSON array (no markdown fences) with objects:
[{"question": "...", "options": ["A", "B", "C", "D"], "correctIndex": 0, "explanation": "...", "sourceMistake": "..."}]

Mistakes:
${JSON.stringify(sample, null, 2)}`;

  const raw = await callGemini(apiKey, prompt);
  const cleaned = raw.replace(/```json|```/g, '').trim();
  return JSON.parse(cleaned) as QuizQuestion[];
}

export async function extractTrapWithAi(
  apiKey: string,
  rawNote: string
): Promise<{ title: string; category: MistakeCategory; fix_note: string }> {
  const prompt = `Analyze this student's wrong question or mistake note for GATE CS/DA and extract:
1. "title": crisp 1-line summary of the mistake/trap
2. "category": exact one of ["Conceptual Gap", "Silly / Calculation", "Formula Forgotten", "Time Pressure"]
3. "fix_note": clear 1-2 line "Rule to Remember" so they never repeat this mistake.

Return STRICT JSON object (no markdown fences):
{"title": "...", "category": "...", "fix_note": "..."}

Input:
${rawNote}`;

  const raw = await callGemini(apiKey, prompt);
  const cleaned = raw.replace(/```json|```/g, '').trim();
  return JSON.parse(cleaned);
}
