import { GateSubject, GateTopic, MistakeCategory, MistakeLog, QuizQuestion } from '../types';

const USER_ID_KEY = 'mistake_studio_user_id_v1';
const LOCAL_MISTAKES_KEY = 'mistake_studio_logs_v1';
const LOCAL_SUBJECTS_KEY = 'mistake_studio_subjects_v1';
const LOCAL_TOPICS_KEY = 'mistake_studio_topics_v1';

export interface EnvStatus {
  hasSupabase: boolean;
  hasUserId: boolean;
  hasGemini: boolean;
}

declare global {
  interface Window {
    mistakeBridge?: {
      getEnvStatus: () => Promise<EnvStatus>;
      fetchMistakes: (userIdOverride?: string) => Promise<{ mistakes: MistakeLog[]; subjects: GateSubject[]; topics?: GateTopic[] }>;
      upsertMistake: (item: MistakeLog, userIdOverride?: string) => Promise<{ ok: boolean }>;
      deleteMistake: (id: string, userIdOverride?: string) => Promise<{ ok: boolean }>;
      generateQuiz: (mistakes: MistakeLog[]) => Promise<QuizQuestion[]>;
      extractTrap: (rawNote: string) => Promise<{ title: string; category: MistakeCategory; fix_note: string }>;
    };
  }
}

export function loadUserIdOverride(): string {
  try {
    return localStorage.getItem(USER_ID_KEY) || '';
  } catch {
    return '';
  }
}

export function saveUserIdOverride(uid: string): void {
  localStorage.setItem(USER_ID_KEY, uid.trim());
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

export function loadLocalTopics(): GateTopic[] {
  try {
    const raw = localStorage.getItem(LOCAL_TOPICS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalTopics(list: GateTopic[]): void {
  localStorage.setItem(LOCAL_TOPICS_KEY, JSON.stringify(list));
}

export async function getEnvStatus(): Promise<EnvStatus> {
  if (!window.mistakeBridge) {
    return { hasSupabase: false, hasUserId: false, hasGemini: false };
  }
  return window.mistakeBridge.getEnvStatus();
}

export async function fetchFromSupabase(userIdOverride?: string): Promise<{
  mistakes: MistakeLog[];
  subjects: GateSubject[];
  topics: GateTopic[];
}> {
  if (!window.mistakeBridge) {
    throw new Error('Secure .env bridge is active inside the Electron desktop app.');
  }
  const res = await window.mistakeBridge.fetchMistakes(userIdOverride || loadUserIdOverride());
  saveLocalMistakes(res.mistakes);
  saveLocalSubjects(res.subjects);
  const topics = res.topics || [];
  saveLocalTopics(topics);
  return { ...res, topics };
}

export async function upsertMistakeRemote(item: MistakeLog, userIdOverride?: string): Promise<void> {
  if (!window.mistakeBridge) return;
  await window.mistakeBridge.upsertMistake(item, userIdOverride || loadUserIdOverride());
}

export async function deleteMistakeRemote(id: string, userIdOverride?: string): Promise<void> {
  if (!window.mistakeBridge) return;
  await window.mistakeBridge.deleteMistake(id, userIdOverride || loadUserIdOverride());
}

export async function generateMistakeQuiz(mistakes: MistakeLog[]): Promise<QuizQuestion[]> {
  if (!window.mistakeBridge) {
    throw new Error('AI Quiz uses secure .env Gemini key inside the Electron app.');
  }
  return window.mistakeBridge.generateQuiz(mistakes);
}

export async function extractTrapWithAi(
  rawNote: string
): Promise<{ title: string; category: MistakeCategory; fix_note: string }> {
  if (!window.mistakeBridge) {
    throw new Error('AI Extractor uses secure .env Gemini key inside the Electron app.');
  }
  return window.mistakeBridge.extractTrap(rawNote);
}
