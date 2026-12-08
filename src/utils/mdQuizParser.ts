import { PYQQuestionType } from '../types';

export interface ParsedMdQuestion {
  id: string;
  number: number;
  type: PYQQuestionType; // 'MCQ' | 'MSQ' | 'NAT'
  prompt: string;
  options: { key: string; text: string }[];
  correctAnswer: string; // e.g. 'B', 'A,C', or '42.5'
  explanation: string;
}

/**
 * Parses a Markdown (.md) file containing MCQ, MSQ, and NAT questions
 * into structured interactive questions.
 */
export function parseMdQuestions(mdText: string): ParsedMdQuestion[] {
  const normalized = mdText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // Split by horizontal rules (---) or Question headings (## Q1 / ### Question 1 / **Q1.**)
  let rawBlocks: string[] = [];
  if (/^\s*---\s*$/m.test(normalized)) {
    rawBlocks = normalized.split(/^\s*---\s*$/m);
  } else {
    rawBlocks = normalized.split(
      /(?=^(?:#{1,4}\s*(?:Q(?:uestion)?\s*\d+|Question)|(?:\*\*)?Q(?:uestion)?\s*\d+[\.\):]))/im
    );
  }

  const questions: ParsedMdQuestion[] = [];

  for (const rawBlock of rawBlocks) {
    const block = rawBlock.trim();
    if (!block) continue;

    // Must look like a question (has an Answer line or Options)
    const hasAnswerLine = /(?:^|\n)\s*(?:#{1,6}\s*)?(?:\*\*|__)?(?:Answer|Ans|Correct\s*Answer)\b/i.test(
      block
    );
    const hasOptionLine = /(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?(?:\([A-Ea-e]\)|[A-Ea-e][\)\.])(?:\*\*)?\s+/m.test(
      block
    );
    if (!hasAnswerLine && !hasOptionLine) continue;

    const lines = block.split('\n');
    const promptLines: string[] = [];
    const options: { key: string; text: string }[] = [];
    let explicitType: PYQQuestionType | null = null;
    let correctAnswer = '';
    const explanationLines: string[] = [];
    let inExplanation = false;
    let inCodeBlock = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim().startsWith('```')) {
        inCodeBlock = !inCodeBlock;
      }

      if (!inCodeBlock) {
        // Detect explicit type tag
        const typeMatch = line.match(/\b(MCQ|MSQ|NAT)\b/i);
        if (
          typeMatch &&
          (i <= 2 || /^\s*(?:\*\*)?Type(?:\*\*)?\s*:/i.test(line))
        ) {
          explicitType = typeMatch[1].toUpperCase() as PYQQuestionType;
          if (/^\s*(?:\*\*)?Type(?:\*\*)?\s*:/i.test(line)) continue;
        }

        // Detect Answer line (supports "### Answer: ...", "### Answer", "**Answer:** ...", "Ans: ...")
        const ansHeaderMatch = line.match(
          /^\s*(?:#{1,6}\s*)?(?:[-*]\s*)?(?:\*\*|__)?(?:Answer|Ans|Correct\s*Answer)(?:\*\*|__)?(?:\s*[:\-]\s*(.*))?$/i
        );
        if (ansHeaderMatch) {
          const inlineAns = (ansHeaderMatch[1] || '').replace(/[*_`]/g, '').trim();
          if (inlineAns) {
            correctAnswer = inlineAns;
          } else {
            // Answer is on the following line(s), e.g. **(D) `4`** or **`1`**
            for (let j = i + 1; j < lines.length; j++) {
              const nextTrim = lines[j].trim();
              if (nextTrim) {
                if (!/^#{1,6}\s*(?:Explanation|Solution|Sol)\b/i.test(nextTrim)) {
                  correctAnswer = nextTrim.replace(/[*_`]/g, '').trim();
                  i = j; // advance line pointer
                }
                break;
              }
            }
          }
          inExplanation = true;
          continue;
        }

        // Detect Explanation / Solution header
        const expMatch = line.match(
          /^\s*(?:#{1,6}\s*)?(?:[-*]\s*)?(?:\*\*|__)?(?:Explanation|Solution|Sol)(?:\*\*|__)?(?:\s*[:\-]\s*(.*))?$/i
        );
        if (expMatch) {
          inExplanation = true;
          if (expMatch[1]?.trim()) explanationLines.push(expMatch[1].trim());
          continue;
        }

        // Detect Option line: A) ..., A. ..., (A) ..., - A) ..., **A)** ...
        if (!inExplanation) {
          const optMatch = line.match(
            /^\s*(?:[-*]\s*)?(?:\*\*)?(?:\(([A-Ea-e])\)|([A-Ea-e])[\)\.])(?:\*\*)?\s+(.+)$/
          );
          if (optMatch) {
            const key = (optMatch[1] || optMatch[2]).toUpperCase();
            const text = optMatch[3].trim();
            options.push({ key, text });
            continue;
          }

          // Also detect table-formatted options like: | **(A)** | `(1, 2, 3)` | `3, 1, 2` |
          if (line.trim().startsWith('|') && line.includes('|', 1)) {
            const cells = line
              .trim()
              .replace(/^\||\|$/g, '')
              .split('|')
              .map((c) => c.trim());
            if (cells.length >= 2) {
              const firstCellMatch = cells[0].match(
                /^(?:\*\*|__)?\(?([A-Ea-e])\)?(?:\*\*|__)?\.?$/
              );
              if (firstCellMatch) {
                const key = firstCellMatch[1].toUpperCase();
                const restText = cells
                  .slice(1)
                  .map((c) => c.trim())
                  .filter(Boolean)
                  .join('  |  ');
                if (!options.some((o) => o.key === key)) {
                  options.push({ key, text: restText || `Option ${key}` });
                }
                // Keep the table row in promptLines so the full table still renders in the prompt
              }
            }
          }
        }
      }

      if (inExplanation) {
        explanationLines.push(line);
      } else {
        promptLines.push(line);
      }
    }

    // Clean up leading question header like "### Q1. [MCQ]" -> keep readable prompt
    const cleanPrompt = promptLines
      .join('\n')
      .replace(/^#{1,4}\s*/gm, '')
      .trim();

    if (!cleanPrompt) continue;

    // Normalize answer & infer type
    let normalizedAns = correctAnswer;
    let inferredType: PYQQuestionType = explicitType || 'MCQ';

    if (options.length === 0) {
      inferredType = explicitType || 'NAT';
      normalizedAns = correctAnswer.replace(/[`*_]/g, '').trim();
    } else {
      // Extract option letters if answer is e.g. "(B) a=16 b=1024", "B) O(n)", or "A, C"
      const parenMatch = correctAnswer.match(/\(([A-Ea-e])\)/g);
      const lettersOnly = parenMatch
        ? parenMatch.map((m) => m.replace(/[^A-Ea-e]/g, '').toUpperCase())
        : correctAnswer
            .replace(/\)[ \S]*/g, '')
            .split(/[\s,&+/]+/)
            .map((s) => s.replace(/[^A-Ea-e]/g, '').toUpperCase())
            .filter((s) => s.length === 1 && /[A-E]/.test(s));

      if (lettersOnly.length > 1) {
        inferredType = explicitType || 'MSQ';
        normalizedAns = Array.from(new Set(lettersOnly)).sort().join(',');
      } else if (lettersOnly.length === 1 && !explicitType) {
        inferredType = 'MCQ';
        normalizedAns = lettersOnly[0];
      } else if (lettersOnly.length === 1 && explicitType === 'MSQ') {
        normalizedAns = lettersOnly[0];
      } else if (lettersOnly.length === 1) {
        normalizedAns = lettersOnly[0];
      }
    }

    questions.push({
      id: `q-${questions.length + 1}`,
      number: questions.length + 1,
      type: inferredType,
      prompt: cleanPrompt,
      options,
      correctAnswer: normalizedAns,
      explanation: explanationLines.join('\n').trim(),
    });
  }

  return questions;
}

export function isQuestionCorrect(
  q: ParsedMdQuestion,
  userAnswer: string | undefined
): boolean {
  if (!userAnswer || !userAnswer.trim() || !q.correctAnswer.trim()) return false;

  if (q.type === 'MCQ') {
    return userAnswer.trim().toUpperCase() === q.correctAnswer.trim().toUpperCase();
  }

  if (q.type === 'MSQ') {
    const u = userAnswer
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .sort()
      .join(',');
    const c = q.correctAnswer
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .sort()
      .join(',');
    return u === c && u.length > 0;
  }

  // NAT: support exact numeric match (within tiny float tolerance) OR "min to max" / "min - max" range
  const uNum = Number(userAnswer.trim());
  if (!Number.isNaN(uNum)) {
    const rangeMatch = q.correctAnswer.match(
      /(-?\d+(?:\.\d+)?)\s*(?:to|-|–)\s*(-?\d+(?:\.\d+)?)/i
    );
    if (rangeMatch) {
      const min = Number(rangeMatch[1]);
      const max = Number(rangeMatch[2]);
      return uNum >= Math.min(min, max) && uNum <= Math.max(min, max);
    }
    const cNum = Number(q.correctAnswer.trim());
    if (!Number.isNaN(cNum)) {
      return Math.abs(uNum - cNum) <= 0.01;
    }
  }

  return userAnswer.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
}
