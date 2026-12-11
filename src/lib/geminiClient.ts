import { GoogleGenAI } from '@google/genai';

export function getGeminiApiKey(): string {
  try {
    return (
      (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) ||
      localStorage.getItem('avdhut_gemini_key_v1') ||
      ''
    ).trim();
  } catch {
    return '';
  }
}

export function createGeminiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Gemini API key not found. Add it in Settings -> AI Keys.');
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
  });
}

/**
 * Quota-aware text generation:
 * Uses high-RPD models first (gemma-4-31b-it: 14.4K RPD, gemini-3.5-flash-lite: 500 RPD,
 * gemini-3.1-flash-lite: 500 RPD) and reserves gemini-3.8-flash (20 RPD) for deepReasoning
 * or last-resort fallback.
 */
export async function generateHighVolumeText(
  systemPrompt: string,
  userPrompt: string,
  opts?: { deepReasoning?: boolean; maxTokens?: number }
): Promise<{ text: string; model: string }> {
  const client = createGeminiClient();
  const models = opts?.deepReasoning
    ? ['gemini-3.8-flash', 'gemma-4-31b-it', 'gemini-3.5-flash-lite']
    : ['gemma-4-31b-it', 'gemma-4-26b-a4b-it', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];

  const fullInput = systemPrompt ? `${systemPrompt}\n\n${userPrompt}` : userPrompt;

  let lastErr: unknown = null;
  for (const model of models) {
    try {
      const interaction = await client.interactions.create({
        model,
        input: fullInput,
        store: false,
      });
      const text = interaction.output_text?.trim();
      if (text) return { text, model };
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('All Gemini models failed or hit quota.');
}

// ─── Embeddings & Semantic Search (gemini-embedding-2: 100 RPM, 1K RPD) ───────
export interface SemanticIndexItem {
  id: string;
  kind: 'topic' | 'mistake' | 'flashcard' | 'document';
  title: string;
  text: string;
  subtitle?: string;
}

interface CachedEmbeddingEntry {
  hash: string;
  vector: number[];
}

const EMBED_CACHE_KEY = 'avdhut_gemini_embeddings_v1';

function quickHash(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return `${s.length}:${h}`;
}

function loadEmbedCache(): Record<string, CachedEmbeddingEntry> {
  try {
    const raw = localStorage.getItem(EMBED_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveEmbedCache(cache: Record<string, CachedEmbeddingEntry>): void {
  try {
    // Keep cache bounded to last 350 items
    const keys = Object.keys(cache);
    if (keys.length > 350) {
      const trimmed: Record<string, CachedEmbeddingEntry> = {};
      for (const k of keys.slice(-350)) trimmed[k] = cache[k];
      localStorage.setItem(EMBED_CACHE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(EMBED_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota
  }
}

export async function embedText(text: string): Promise<number[]> {
  const client = createGeminiClient();
  const clean = text.slice(0, 6000).trim();
  if (!clean) return [];

  for (const model of ['gemini-embedding-2', 'gemini-embedding-001']) {
    try {
      const res = await client.models.embedContent({
        model,
        contents: clean,
      });
      const vec = res.embeddings?.[0]?.values;
      if (Array.isArray(vec) && vec.length > 0) return vec;
    } catch {
      // try next embedding model
    }
  }
  throw new Error('Could not generate embedding.');
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export async function searchSemanticItems(
  query: string,
  items: SemanticIndexItem[],
  topK = 8,
  onProgress?: (done: number, total: number) => void
): Promise<Array<{ item: SemanticIndexItem; score: number }>> {
  const queryVec = await embedText(query);
  const cache = loadEmbedCache();
  let cacheDirty = false;

  const results: Array<{ item: SemanticIndexItem; score: number }> = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const content = `${item.title}\n${item.text}`.slice(0, 2500);
    const h = quickHash(content);
    let vec = cache[item.id]?.hash === h ? cache[item.id].vector : null;

    if (!vec) {
      vec = await embedText(content);
      cache[item.id] = { hash: h, vector: vec };
      cacheDirty = true;
    }

    results.push({ item, score: cosineSimilarity(queryVec, vec) });
    if (onProgress) onProgress(i + 1, items.length);
  }

  if (cacheDirty) saveEmbedCache(cache);
  return results.sort((a, b) => b.score - a.score).slice(0, topK);
}

// ─── Smart Study Priority Router (Decision / High-Quota) ─────────────────────
export interface StudyScheduleDecision {
  summary: string;
  recommendedOrder: Array<{
    title: string;
    category: 'Revision' | 'Task' | 'Mistake Review';
    suggestedMinutes: number;
    reason: string;
  }>;
}

export async function prioritizeScheduleWithAI(params: {
  overdueRevisions: Array<{ name: string; subject: string; stage: string }>;
  pendingTasks: Array<{ title: string; priority: string }>;
  unresolvedMistakesCount: number;
  freeMinutes: number;
}): Promise<StudyScheduleDecision> {
  const prompt = `You are a GATE CS/DA study priority router.
Free time available: ${params.freeMinutes} minutes.
Overdue/Due Revisions (${params.overdueRevisions.length}):
${params.overdueRevisions.slice(0, 12).map((r) => `- ${r.name} (${r.subject}, ${r.stage})`).join('\n') || 'None'}

Pending Today Tasks (${params.pendingTasks.length}):
${params.pendingTasks.slice(0, 12).map((t) => `- ${t.title} [${t.priority}]`).join('\n') || 'None'}

Unresolved Mistakes: ${params.unresolvedMistakesCount}

Return ONLY valid JSON matching:
{
  "summary": "1-2 sentence strategy for this study window",
  "recommendedOrder": [
    { "title": "...", "category": "Revision" | "Task" | "Mistake Review", "suggestedMinutes": 30, "reason": "..." }
  ]
}
Fit total suggestedMinutes roughly within ${params.freeMinutes} minutes.`;

  const { text } = await generateHighVolumeText(
    'Respond with strictly valid JSON only, no markdown fences.',
    prompt
  );

  const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned) as StudyScheduleDecision;
  return parsed;
}

// ─── Studio AI Voice TTS (gemini-3.8-flash-tts / gemini-3.8-flash-lite-tts) ──
export async function generateStudioSpeech(
  text: string,
  voice: 'achernar' | 'aoede' | 'charon' | 'fenrir' | 'kore' | 'puck' = 'kore'
): Promise<{ audioUrl: string; model: string }> {
  const client = createGeminiClient('v1beta');
  const clipped = text.replace(/[#*_`]/g, '').slice(0, 3000).trim();
  if (!clipped) throw new Error('No text provided for speech synthesis.');

  let lastErr: unknown = null;
  for (const model of ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts']) {
    try {
      const interaction = await client.interactions.create({
        model,
        input: `Read clearly in an engaging study-podcast tone:\n\n${clipped}`,
        response_modalities: ['audio'],
        generation_config: {
          speech_config: [{ voice, language: 'en-US' }],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (audio?.data) {
        const mime = audio.mime_type || 'audio/wav';
        const byteChars = atob(audio.data);
        const byteNumbers = new Uint8Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) {
          byteNumbers[i] = byteChars.charCodeAt(i);
        }
        const blob = new Blob([byteNumbers], { type: mime });
        return { audioUrl: URL.createObjectURL(blob), model };
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Studio TTS failed or daily quota (10 RPD) reached.');
}
