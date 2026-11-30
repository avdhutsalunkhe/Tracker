import { CbtQuestion } from '../pages/CbtSetupPage';

export interface SavedCbtTest {
  id: string;
  testTitle: string;
  questions: CbtQuestion[];
  totalMinutes: number;
  syllabus?: string;
  scheduledAt?: string;
  createdAt?: string;
  lastScore?: number;
  totalMarks?: number;
  lastAttemptDate?: string;
  attemptCount: number;
}

const CBT_TESTS_KEY = 'avdhut_cbt_saved_tests_v1';

export function getSavedCbtTests(): SavedCbtTest[] {
  try {
    const raw = localStorage.getItem(CBT_TESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCbtTest(test: SavedCbtTest): void {
  const existing = getSavedCbtTests();
  const idx = existing.findIndex((t) => t.id === test.id || t.testTitle.toLowerCase() === test.testTitle.toLowerCase());
  let updated: SavedCbtTest[];
  if (idx >= 0) {
    updated = [...existing];
    updated[idx] = {
      ...existing[idx],
      ...test,
      attemptCount: existing[idx].attemptCount || test.attemptCount || 0,
    };
  } else {
    updated = [test, ...existing];
  }
  try {
    localStorage.setItem(CBT_TESTS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota
  }
}

export function recordTestAttempt(
  testTitle: string,
  score: number,
  totalMarks: number,
  questions: CbtQuestion[],
  totalMinutes: number
): void {
  const existing = getSavedCbtTests();
  const idx = existing.findIndex((t) => t.testTitle.toLowerCase() === testTitle.toLowerCase());
  const now = new Date().toISOString();
  if (idx >= 0) {
    existing[idx].lastScore = score;
    existing[idx].totalMarks = totalMarks;
    existing[idx].lastAttemptDate = now;
    existing[idx].attemptCount = (existing[idx].attemptCount || 0) + 1;
    existing[idx].questions = questions;
    existing[idx].totalMinutes = totalMinutes;
  } else {
    existing.unshift({
      id: `cbt-${Date.now()}`,
      testTitle,
      questions,
      totalMinutes,
      lastScore: score,
      totalMarks,
      lastAttemptDate: now,
      attemptCount: 1,
    });
  }
  try {
    localStorage.setItem(CBT_TESTS_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage quota
  }
}

export function deleteSavedCbtTest(id: string): void {
  const updated = getSavedCbtTests().filter((t) => t.id !== id);
  try {
    localStorage.setItem(CBT_TESTS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore
  }
}
