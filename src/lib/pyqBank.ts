import { pullCloudState, pushCloudState } from './cloudSync';

export interface PyqBankItem {
  id: string;
  year: string;
  subject: string;
  topic: string;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  sourceTitle?: string;
  createdAt: string;
}

const PYQ_BANK_KEY = 'avdhut_pyq_bank_v1';

export function loadPyqBank(): PyqBankItem[] {
  try {
    const raw = localStorage.getItem(PYQ_BANK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePyqItemsToBank(items: PyqBankItem[], userId?: string): PyqBankItem[] {
  const existing = loadPyqBank();
  const seen = new Set(existing.map((q) => q.question.trim().toLowerCase()));
  const fresh = items.filter((q) => q.question.trim() && !seen.has(q.question.trim().toLowerCase()));
  const next = [...fresh, ...existing];
  try {
    localStorage.setItem(PYQ_BANK_KEY, JSON.stringify(next));
  } catch {
    // ignore quota
  }
  if (userId) {
    pushCloudState(userId, 'pyq_question_bank', next, 400);
  }
  return next;
}

export function deletePyqFromBank(id: string, userId?: string): PyqBankItem[] {
  const next = loadPyqBank().filter((q) => q.id !== id);
  try {
    localStorage.setItem(PYQ_BANK_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  if (userId) {
    pushCloudState(userId, 'pyq_question_bank', next, 400);
  }
  return next;
}

export async function syncPyqBankFromCloud(userId?: string): Promise<PyqBankItem[]> {
  const local = loadPyqBank();
  if (!userId) return local;
  const remote = await pullCloudState<PyqBankItem[]>(userId, 'pyq_question_bank');
  if (!Array.isArray(remote)) return local;

  const map = new Map<string, PyqBankItem>();
  for (const item of remote) {
    if (item && item.id) map.set(item.id, item);
  }
  for (const item of local) {
    if (item && item.id && !map.has(item.id)) map.set(item.id, item);
  }
  const merged = Array.from(map.values()).sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );
  try {
    localStorage.setItem(PYQ_BANK_KEY, JSON.stringify(merged));
  } catch {
    // ignore
  }
  if (merged.length > remote.length) {
    pushCloudState(userId, 'pyq_question_bank', merged, 500);
  }
  return merged;
}

export function matchPyqsToNotes(
  bank: PyqBankItem[],
  title?: string,
  markdown?: string,
  subjectName?: string
): PyqBankItem[] {
  if (bank.length === 0) return [];
  const haystack = `${title || ''} ${subjectName || ''} ${(markdown || '').slice(0, 6000)}`.toLowerCase();
  const titleWords = `${title || ''} ${subjectName || ''}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !['lecture', 'notes', 'chapter', 'part', 'unit', 'gate'].includes(w));

  const scored = bank
    .map((item) => {
      let score = 0;
      const topicLower = (item.topic || '').toLowerCase();
      const subjLower = (item.subject || '').toLowerCase();
      if (topicLower && haystack.includes(topicLower)) score += 5;
      if (subjLower && haystack.includes(subjLower)) score += 3;
      for (const w of titleWords) {
        if (topicLower.includes(w) || subjLower.includes(w) || item.question.toLowerCase().includes(w)) {
          score += 2;
        }
      }
      return { item, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, 20).map((x) => x.item);
}
