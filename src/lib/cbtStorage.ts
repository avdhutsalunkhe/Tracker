import { CbtQuestion } from '../pages/CbtSetupPage';
import { PW_DPP_QUESTIONS } from './pwDppQuestions';

export interface SavedCbtTest {
  id: string;
  testTitle: string;
  questions: CbtQuestion[];
  totalMinutes: number;
  lastScore?: number;
  totalMarks?: number;
  lastAttemptDate?: string;
  attemptCount: number;
}

const CBT_TESTS_KEY = 'avdhut_cbt_saved_tests_v1';

export function getDefaultCbtTests(): SavedCbtTest[] {
  return [
    {
      id: 'pw-dpp-operators',
      testTitle: 'PW DPP: Data Types & Operators',
      questions: PW_DPP_QUESTIONS,
      totalMinutes: 25,
      attemptCount: 0,
    },
  ];
}

export function getSavedCbtTests(): SavedCbtTest[] {
  try {
    const raw = localStorage.getItem(CBT_TESTS_KEY);
    if (!raw) {
      const defaults = getDefaultCbtTests();
      localStorage.setItem(CBT_TESTS_KEY, JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      // Ensure PW DPP is present if no tests match it
      const hasPwDpp = parsed.some((t) => t.id === 'pw-dpp-operators' || t.testTitle.includes('PW DPP'));
      if (!hasPwDpp) {
        parsed.unshift(getDefaultCbtTests()[0]);
        localStorage.setItem(CBT_TESTS_KEY, JSON.stringify(parsed));
      }
      return parsed;
    }
    const defaults = getDefaultCbtTests();
    localStorage.setItem(CBT_TESTS_KEY, JSON.stringify(defaults));
    return defaults;
  } catch {
    return getDefaultCbtTests();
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
