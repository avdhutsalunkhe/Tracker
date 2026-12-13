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

// ─── Agentic Multimodal Runner (PDF text + Screenshots -> Docs + Actions) ───
export interface AgentImagePart {
  name: string;
  mimeType: string;
  dataBase64: string;
}

export type AgentActionType =
  | 'add_task'
  | 'add_habit'
  | 'add_timetable_block'
  | 'add_mistake'
  | 'add_flashcard';

export interface AgentActionItem {
  id: string;
  type: AgentActionType;
  label: string;
  payload: Record<string, any>;
}

export interface AgentPlanResult {
  model: string;
  agentReasoning: string[];
  documentationMarkdown: string;
  actions: AgentActionItem[];
}

export async function runGeminiMultimodalAgent(params: {
  goal: string;
  pdfTexts: Array<{ name: string; text: string }>;
  images: AgentImagePart[];
  subjectNames: string[];
}): Promise<AgentPlanResult> {
  const client = createGeminiClient('v1beta');
  const todayIso = new Date().toISOString().slice(0, 10);

  const pdfContext = params.pdfTexts
    .map((p, i) => `### PDF ${i + 1}: ${p.name}\n${p.text.slice(0, 14000)}`)
    .join('\n\n---\n\n')
    .slice(0, 28000);

  const systemInstruction =
    'You are an autonomous Agentic AI Productivity & Study Assistant. ' +
    'Analyze the user goal, any attached PDF text, and any attached screenshots/images. ' +
    'Return ONLY valid JSON (no markdown fences) matching this exact schema:\n' +
    '{\n' +
    '  "agentReasoning": ["step 1 observation...", "step 2 plan..."],\n' +
    '  "documentationMarkdown": "# Title\\n\\n## Overview\\n...\\n## Key Concepts & Formulas\\n...\\n## Action Plan\\n...",\n' +
    '  "actions": [\n' +
    '    {"type":"add_task","label":"Short label","payload":{"title":"[09:00] Task title","priority":"High|Medium|Low","date":"' +
    todayIso +
    '"}},\n' +
    '    {"type":"add_habit","label":"Short label","payload":{"title":"Habit title","time_slot":"Morning|Afternoon|Evening|Anytime"}},\n' +
    '    {"type":"add_timetable_block","label":"Short label","payload":{"title":"Block title","start_time":"09:00","end_time":"10:30","day_type":"All Days","category":"Fixed|Rest|Commute|Personal"}},\n' +
    '    {"type":"add_mistake","label":"Short label","payload":{"title":"Mistake title","category":"Conceptual Gap|Silly / Calculation|Formula Forgotten|Time Pressure","fix_note":"Why it happened & fix","subjectName":"One of available subjects"}},\n' +
    '    {"type":"add_flashcard","label":"Short label","payload":{"front_prompt":"Question/Term","back_answer":"Concise answer/formula","subjectName":"One of available subjects"}}\n' +
    '  ]\n' +
    '}\n' +
    'Rules:\n' +
    '1. Generate thorough, well-formatted Markdown documentation in `documentationMarkdown`.\n' +
    '2. Only include `actions` that genuinely fulfill the user goal or extract concrete tasks, schedules, mistakes, or flashcards from the files.\n' +
    `3. Available subjects: ${params.subjectNames.join(', ') || 'General'}.`;

  const userPrompt = [
    `User Goal: ${params.goal.trim() || 'Analyze the uploaded files, produce complete structured Markdown documentation, and automate relevant tasks/flashcards.'}`,
    pdfContext ? `\nExtracted PDF Content (Local Only):\n${pdfContext}` : '',
    params.images.length > 0
      ? `\nAttached Screenshots (${params.images.length}): ${params.images.map((im) => im.name).join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const parseResult = (rawText: string, model: string): AgentPlanResult | null => {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      const actions: AgentActionItem[] = Array.isArray(parsed.actions)
        ? parsed.actions
            .filter((a: any) => a && typeof a.type === 'string' && a.payload)
            .map((a: any, idx: number) => ({
              id: `act-${Date.now()}-${idx}`,
              type: a.type as AgentActionType,
              label: String(a.label || a.payload?.title || a.payload?.front_prompt || a.type),
              payload: a.payload || {},
            }))
        : [];
      return {
        model,
        agentReasoning: Array.isArray(parsed.agentReasoning)
          ? parsed.agentReasoning.map(String)
          : ['Analyzed uploaded local inputs and generated documentation & action plan.'],
        documentationMarkdown:
          typeof parsed.documentationMarkdown === 'string' && parsed.documentationMarkdown.trim()
            ? parsed.documentationMarkdown.trim()
            : cleaned,
        actions,
      };
    } catch {
      return null;
    }
  };

  let lastErr: unknown = null;

  // 1. Try Gemini v1beta models.generateContent (supports both PDF text & inline screenshots)
  const geminiModels = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
  for (const model of geminiModels) {
    try {
      const parts: any[] = [{ text: `${systemInstruction}\n\n${userPrompt}` }];
      for (const img of params.images) {
        parts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.dataBase64,
          },
        });
      }
      const resp = await client.models.generateContent({
        model,
        contents: [{ role: 'user', parts }],
      });
      const text = resp.text?.trim() || '';
      if (text) {
        const parsed = parseResult(text, model);
        if (parsed) return parsed;
      }
    } catch (err) {
      lastErr = err;
    }
  }

  // 2. Try Gemini Interactions API (high-RPD Gemma 4 / Gemini Flash Lite)
  for (const model of ['gemma-4-31b-it', 'gemma-4-26b-a4b-it', 'gemini-3.5-flash-lite']) {
    try {
      const inputPayload: any =
        params.images.length > 0
          ? [
              { type: 'text', text: `${systemInstruction}\n\n${userPrompt}` },
              ...params.images.map((img) => ({
                type: 'image',
                data: img.dataBase64,
                mime_type: img.mimeType,
              })),
            ]
          : `${systemInstruction}\n\n${userPrompt}`;

      const interaction = await client.interactions.create({
        model,
        input: inputPayload,
        store: false,
      });
      const text = interaction.output_text?.trim() || '';
      if (text) {
        const parsed = parseResult(text, model);
        if (parsed) return parsed;
      }
    } catch (err) {
      lastErr = err;
    }
  }

  // 3. Groq automatic fallback if Gemini hits 429/503 rate limits
  const groqKey = ((import.meta.env.VITE_GROQ_API_KEY as string | undefined) || '').trim();
  if (groqKey) {
    const groqModels =
      params.images.length > 0
        ? ['meta-llama/llama-4-scout-17b-16e-instruct']
        : ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'llama-3.3-70b-versatile'];

    for (const gModel of groqModels) {
      try {
        const contentPayload: any =
          params.images.length > 0
            ? [
                { type: 'text', text: `${systemInstruction}\n\n${userPrompt}` },
                ...params.images.map((img) => ({
                  type: 'image_url',
                  image_url: { url: `data:${img.mimeType};base64,${img.dataBase64}` },
                })),
              ]
            : `${systemInstruction}\n\n${userPrompt}`;

        const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${groqKey}`,
          },
          body: JSON.stringify({
            model: gModel,
            messages: [{ role: 'user', content: contentPayload }],
            temperature: 0.25,
            max_tokens: 2200,
          }),
        });
        if (resp.ok) {
          const data = await resp.json();
          const text = String(data?.choices?.[0]?.message?.content || '').trim();
          if (text) {
            const parsed = parseResult(text, `groq:${gModel}`);
            if (parsed) return parsed;
          }
        }
      } catch (err) {
        lastErr = err;
      }
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('AI Agent could not process the files (429/503 quota). Please try again in a few seconds.');
}
