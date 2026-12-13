import { pullCloudState, pushCloudState } from './cloudSync';

export type PyqPaperDomain = 'CS' | 'DA' | 'BOTH';

export interface PyqBankItem {
  id: string;
  year: string;
  paper?: PyqPaperDomain;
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

export function inferPaperDomain(text: string): PyqPaperDomain {
  const lower = text.toLowerCase();
  const isDa =
    /\b(da|data science|machine learning|linear algebra|probability|statistics|eigen|svd|gradient descent|neural|regression|pandas|numpy|ai)\b/.test(
      lower
    );
  const isCs =
    /\b(cs|operating system|computer networks|coa|digital logic|toc|compiler|dbms|sql|cpu|paging|tcp|ip|dfa|nfa)\b/.test(
      lower
    );
  if (isDa && !isCs) return 'DA';
  if (isCs && !isDa) return 'CS';
  return 'BOTH';
}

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

function emitPyqBankUpdated() {
  try {
    window.dispatchEvent(new CustomEvent('avdhut-pyq-bank-updated'));
  } catch {
    // ignore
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
  emitPyqBankUpdated();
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
  emitPyqBankUpdated();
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
  emitPyqBankUpdated();
  if (merged.length > remote.length) {
    pushCloudState(userId, 'pyq_question_bank', merged, 500);
  }
  return merged;
}

export function getPyqMatchKeywords(item: PyqBankItem): string[] {
  return `${item.topic || ''} ${item.subject || ''}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !['gate', 'notes', 'paper', 'subject', 'topic', 'python'].includes(w));
}

export function matchPyqsToNotes(
  bank: PyqBankItem[],
  title?: string,
  markdown?: string,
  subjectName?: string,
  paperDomain?: PyqPaperDomain
): PyqBankItem[] {
  if (bank.length === 0) return [];
  const inferred = paperDomain || inferPaperDomain(`${title || ''} ${subjectName || ''}`);
  const haystack = `${title || ''} ${subjectName || ''} ${(markdown || '').slice(0, 7000)}`.toLowerCase();
  const titleWords = `${title || ''} ${subjectName || ''}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !['lecture', 'lectures', 'notes', 'chapter', 'part', 'unit', 'gate'].includes(w));

  const scored = bank
    .filter((item) => {
      if (inferred === 'BOTH' || !item.paper || item.paper === 'BOTH') return true;
      return item.paper === inferred;
    })
    .map((item) => {
      let score = 0;
      const topicLower = (item.topic || '').toLowerCase();
      const subjLower = (item.subject || '').toLowerCase();
      if (topicLower && haystack.includes(topicLower)) score += 6;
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
