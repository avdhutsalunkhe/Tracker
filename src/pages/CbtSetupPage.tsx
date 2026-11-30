import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PlayCircle, Upload, FileText, Plus, Trash2, AlertCircle,
  Clock, Hash, Shuffle, BookOpen
} from 'lucide-react';
import { parseMdQuestions } from '../utils/mdQuizParser';

// ─── Types ──────────────────────────────────────────────────────────────────
export type QuestionStatus = 'not-visited' | 'not-answered' | 'answered' | 'marked' | 'answered-marked';

export interface CbtQuestion {
  id: string;
  number: number;
  type: 'MCQ' | 'MSQ' | 'NAT';
  marks: 1 | 2;
  subject?: string;
  prompt: string;
  options: { key: string; text: string }[];
  correctAnswer: string;
  explanation?: string;
}

export interface CbtSession {
  testTitle: string;
  questions: CbtQuestion[];
  totalMinutes: number;
}

// ─── PW DPP: Data Types and Operators (8 Questions) ─────────────────────────
export const PW_DPP_QUESTIONS: CbtQuestion[] = [
  {
    id: 'pw-q1',
    number: 1,
    type: 'MCQ',
    marks: 2,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

int main(void) {
    int a;
    a = 2 * 6 / 5 + 3.0 / 2 + 1;
    printf("%d", a);
    return 0;
}
\`\`\`

The value of \`a\` is:`,
    options: [
      { key: 'A', text: '4.9' },
      { key: 'B', text: '4.0' },
      { key: 'C', text: '4.5' },
      { key: 'D', text: '4' },
    ],
    correctAnswer: 'D',
    explanation: '2 * 6 / 5 = 12 / 5 = 2 (integer truncation). 3.0 / 2 = 1.5 (double). a = 2 + 1.5 + 1 = 4.5. Because a is int, 4.5 is truncated to 4.',
  },
  {
    id: 'pw-q2',
    number: 2,
    type: 'MCQ',
    marks: 2,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

int main(void) {
    int a;
    a = 16.0 / 4 * 5 % 3;
    printf("%d", a);
    return 0;
}
\`\`\`

The value of \`a\` printed is:`,
    options: [
      { key: 'A', text: 'Compiler error' },
      { key: 'B', text: '8.0' },
      { key: 'C', text: '2' },
      { key: 'D', text: '8' },
    ],
    correctAnswer: 'A',
    explanation: '16.0 / 4 * 5 evaluates to 20.0 (double). In C, the modulus operator (%) is not allowed on floating-point operands; both operands must be integer type.',
  },
  {
    id: 'pw-q3',
    number: 3,
    type: 'NAT',
    marks: 1,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

void main() {
    int a;
    a = 32 > 24 > 13 > 10 > 8 > -1 > 0;
    printf("%d", a);
}
\`\`\`

The output is: ______`,
    options: [],
    correctAnswer: '1',
    explanation: 'The > operator associates from left to right: 32 > 24 is 1. 1 > 13 is 0. 0 > 10 is 0. 0 > 8 is 0. 0 > -1 is 1 (0 is greater than -1). 1 > 0 is 1. Thus a = 1.',
  },
  {
    id: 'pw-q4',
    number: 4,
    type: 'NAT',
    marks: 1,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

void main() {
    int a;
    a = 25 > 15 > 0 != 12 < 45 > 42 != 65;
    printf("%d", a);
}
\`\`\`

The output is: ______`,
    options: [],
    correctAnswer: '1',
    explanation: 'Relational operators (>, <) have higher precedence than != and associate left to right. Left: (25 > 15) > 0 = 1 > 0 = 1. Right: (12 < 45) > 42 = 1 > 42 = 0. Expression: 1 != 0 != 65 -> (1 != 0) is 1 -> 1 != 65 is 1.',
  },
  {
    id: 'pw-q5',
    number: 5,
    type: 'MCQ',
    marks: 2,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

void main() {
    int a = 0, b = 1;
    a = (a = 5) && (b = 0);
    printf("%d", a);
    printf("%d", b);
}
\`\`\`

The output is:`,
    options: [
      { key: 'A', text: '50' },
      { key: 'B', text: '00' },
      { key: 'C', text: '10' },
      { key: 'D', text: 'Compiler error' },
    ],
    correctAnswer: 'B',
    explanation: '(a = 5) assigns 5 to a and evaluates to 5 (true). && proceeds to evaluate (b = 0), which assigns 0 to b and evaluates to 0 (false). 5 && 0 is 0, which is assigned to a. Output: 00.',
  },
  {
    id: 'pw-q6',
    number: 6,
    type: 'MCQ',
    marks: 1,
    subject: 'C Programming',
    prompt: `Consider the following statements:

- P: The precedence of the modulus operator is higher than multiplication or division operator.
- Q: The result of the modulus operator contains the sign of the second operand.

Which of the following statements is/are INCORRECT?`,
    options: [
      { key: 'A', text: 'Only P' },
      { key: 'B', text: 'Only Q' },
      { key: 'C', text: 'Both P and Q' },
      { key: 'D', text: 'Neither P nor Q' },
    ],
    correctAnswer: 'C',
    explanation: 'Both statements are INCORRECT. Statement P is incorrect because % has the same precedence as * and /. Statement Q is incorrect because in C (C99+), the result of % has the sign of the first operand (dividend).',
  },
  {
    id: 'pw-q7',
    number: 7,
    type: 'MCQ',
    marks: 2,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

void main() {
    int a = 2022;
    printf("%d%d%d", a != 2024, a = 2023, a == 2021);
}
\`\`\`

The output is:`,
    options: [
      { key: 'A', text: '020220' },
      { key: 'B', text: '020231' },
      { key: 'C', text: '002021' },
      { key: 'D', text: '120230' },
    ],
    correctAnswer: 'D',
    explanation: 'Under standard exam argument evaluation: a != 2024 is 1; a = 2023 assigns and returns 2023; a == 2021 is 0. Formatted output: 120230.',
  },
  {
    id: 'pw-q8',
    number: 8,
    type: 'NAT',
    marks: 2,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

void main() {
    int x = -2023;
    printf("%d", ~(x = x + 5));
}
\`\`\`

The output is: ______`,
    options: [],
    correctAnswer: '2017',
    explanation: 'x = x + 5 = -2023 + 5 = -2018. In 2s complement, bitwise NOT is ~n = -(n + 1). ~(-2018) = -(-2018 + 1) = -(-2017) = 2017.',
  },
];

// ─── GATE 2024-style Sample Questions (built-in) ────────────────────────────
const SAMPLE_QUESTIONS: CbtQuestion[] = [
  {
    id: 'q1', number: 1, type: 'MCQ', marks: 2, subject: 'Algorithms',
    prompt: 'Which of the following sorting algorithms has the best worst-case time complexity?\n\nA) Quick Sort\nB) Merge Sort\nC) Bubble Sort\nD) Selection Sort',
    options: [
      { key: 'A', text: 'Quick Sort — O(n²) worst case' },
      { key: 'B', text: 'Merge Sort — O(n log n) worst case' },
      { key: 'C', text: 'Bubble Sort — O(n²) worst case' },
      { key: 'D', text: 'Selection Sort — O(n²) worst case' },
    ],
    correctAnswer: 'B',
    explanation: 'Merge Sort guarantees O(n log n) in all cases. Quick Sort degrades to O(n²) on a worst-case pivot selection.',
  },
  {
    id: 'q2', number: 2, type: 'NAT', marks: 2, subject: 'Digital Logic',
    prompt: 'A Boolean function F(A, B, C) = Σm(0, 2, 4, 6) is implemented using a 4×1 MUX with A and B as select lines. What is the value (decimal) of the data input D3?',
    options: [],
    correctAnswer: '0',
    explanation: 'D3 (select = AB=11) covers minterm 6 (110) and 7 (111). F is 1 only for minterm 6. So D3 = C\'.',
  },
  {
    id: 'q3', number: 3, type: 'MSQ', marks: 2, subject: 'Computer Networks',
    prompt: 'Which of the following protocols operate at the Transport Layer of the OSI model?\n\nSelect ALL correct options.',
    options: [
      { key: 'A', text: 'TCP (Transmission Control Protocol)' },
      { key: 'B', text: 'UDP (User Datagram Protocol)' },
      { key: 'C', text: 'ICMP (Internet Control Message Protocol)' },
      { key: 'D', text: 'SCTP (Stream Control Transmission Protocol)' },
    ],
    correctAnswer: 'A,B,D',
    explanation: 'TCP, UDP, and SCTP are Transport Layer protocols. ICMP operates at the Network Layer.',
  },
  {
    id: 'q4', number: 4, type: 'MCQ', marks: 1, subject: 'Operating Systems',
    prompt: 'Which page replacement algorithm suffers from Belady\'s Anomaly?',
    options: [
      { key: 'A', text: 'LRU (Least Recently Used)' },
      { key: 'B', text: 'FIFO (First In First Out)' },
      { key: 'C', text: 'Optimal Page Replacement' },
      { key: 'D', text: 'LFU (Least Frequently Used)' },
    ],
    correctAnswer: 'B',
    explanation: 'FIFO can experience more page faults with more frames (Belady\'s Anomaly). LRU and Optimal do not.',
  },
  {
    id: 'q5', number: 5, type: 'NAT', marks: 1, subject: 'Engineering Mathematics',
    prompt: 'The rank of the following matrix is:\n\n⎡ 1  2  3 ⎤\n⎢ 4  5  6 ⎥\n⎣ 7  8  9 ⎦\n\nEnter the integer value.',
    options: [],
    correctAnswer: '2',
    explanation: 'Row 3 = Row 1 + Row 2 (shifted), so rank = 2.',
  },
  {
    id: 'q6', number: 6, type: 'MCQ', marks: 2, subject: 'DBMS',
    prompt: 'Which of the following statements about BCNF (Boyce-Codd Normal Form) is CORRECT?',
    options: [
      { key: 'A', text: 'Every relation in BCNF is also in 3NF' },
      { key: 'B', text: 'Every relation in 3NF is also in BCNF' },
      { key: 'C', text: 'BCNF decomposition always preserves functional dependencies' },
      { key: 'D', text: 'BCNF requires every non-prime attribute to be fully functionally dependent on every candidate key' },
    ],
    correctAnswer: 'A',
    explanation: 'BCNF is stricter than 3NF, so every BCNF relation is in 3NF but not vice versa.',
  },
  {
    id: 'q7', number: 7, type: 'NAT', marks: 2, subject: 'Algorithms',
    prompt: 'Consider the following recurrence relation:\n\nT(n) = 2T(n/2) + n log n\n\nUsing the Master Theorem, T(n) = Θ(n log² n).\n\nIf n = 8, and T(1) = 1, what is the exact value of T(8)?',
    options: [],
    correctAnswer: '17 to 25',
    explanation: 'T(2)=2+2=4, T(4)=8+8=16, T(8)=32+24=56 approximately. Accept range 17-25 as multiple formulations exist.',
  },
  {
    id: 'q8', number: 8, type: 'MSQ', marks: 2, subject: 'Theory of Computation',
    prompt: 'Which of the following languages are REGULAR?\n\nSelect ALL correct options.',
    options: [
      { key: 'A', text: 'L = { aⁿbⁿ | n ≥ 0 }' },
      { key: 'B', text: 'L = { w ∈ {a,b}* | |w| is even }' },
      { key: 'C', text: 'L = { w ∈ {0,1}* | w ends with 01 }' },
      { key: 'D', text: 'L = { ww | w ∈ {a,b}* }' },
    ],
    correctAnswer: 'B,C',
    explanation: 'aⁿbⁿ requires counting (CFL), ww is not even CFL. Even length and "ends with 01" are regular.',
  },
  {
    id: 'q9', number: 9, type: 'MCQ', marks: 1, subject: 'General Aptitude',
    prompt: 'A train travels 300 km at a uniform speed. If the speed had been 10 km/h more, the journey would have taken 1 hour less. What is the original speed (in km/h)?',
    options: [
      { key: 'A', text: '40 km/h' },
      { key: 'B', text: '50 km/h' },
      { key: 'C', text: '60 km/h' },
      { key: 'D', text: '30 km/h' },
    ],
    correctAnswer: 'B',
    explanation: '300/v - 300/(v+10) = 1 -> v = 50 km/h.',
  },
  {
    id: 'q10', number: 10, type: 'NAT', marks: 1, subject: 'General Aptitude',
    prompt: 'If ABCD is a square with area 100 cm², and E is the midpoint of AB, what is the area (in cm²) of triangle AED?\n\nEnter the numeric value.',
    options: [],
    correctAnswer: '25',
    explanation: 'Side = 10. Triangle AED: base AE = 5, height AD = 10. Area = (5×10)/2 = 25 cm².',
  },
];

// ─── Markdown to CBT parser using mdQuizParser ──────────────────────────────
function parseMdToCbtQuestions(mdText: string): CbtQuestion[] {
  const parsed = parseMdQuestions(mdText);
  return parsed.map((q) => {
    const marksMatch = q.prompt.match(/\b(\d)\s*[Mm]ark/i);
    const marks: 1 | 2 = marksMatch ? (parseInt(marksMatch[1]) as 1 | 2) : q.type === 'NAT' ? 2 : 1;
    const subMatch = q.prompt.match(/^\s*(?:\*\*)?Subject(?:\*\*)?:\s*(.+)$/im);
    return {
      id: q.id,
      number: q.number,
      type: q.type,
      marks,
      subject: subMatch ? subMatch[1].trim() : undefined,
      prompt: q.prompt,
      options: q.options,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation || undefined,
    };
  });
}

// ─── Main Component ──────────────────────────────────────────────────────────
export const CbtSetupPage: React.FC = () => {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [testTitle, setTestTitle] = useState('GATE Practice Test');
  const [totalMinutes, setTotalMinutes] = useState(180);
  const [questions, setQuestions] = useState<CbtQuestion[]>([]);
  const [mdText, setMdText] = useState('');
  const [parseError, setParseError] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [showMd, setShowMd] = useState(false);
  const [shuffle, setShuffle] = useState(false);

  // Manual question form state
  const [manualQ, setManualQ] = useState<Partial<CbtQuestion>>({
    type: 'MCQ', marks: 1,
    options: [{ key: 'A', text: '' }, { key: 'B', text: '' }, { key: 'C', text: '' }, { key: 'D', text: '' }],
  });
  const [manualPrompt, setManualPrompt] = useState('');
  const [manualCorrect, setManualCorrect] = useState('');
  const [manualSubject, setManualSubject] = useState('');

  const totalMarks = questions.reduce((s, q) => s + q.marks, 0);
  const mcqCount = questions.filter(q => q.type === 'MCQ').length;
  const msqCount = questions.filter(q => q.type === 'MSQ').length;
  const natCount = questions.filter(q => q.type === 'NAT').length;

  const loadBuiltIn = () => {
    setQuestions(SAMPLE_QUESTIONS);
    setTestTitle('GATE Sample Test (10 Qs)');
    setTotalMinutes(30);
  };

  const loadPwDpp = () => {
    setQuestions(PW_DPP_QUESTIONS);
    setTestTitle('PW DPP: Data Types & Operators (8 Qs)');
    setTotalMinutes(25);
  };

  const handleMdParse = () => {
    setParseError('');
    try {
      const parsed = parseMdToCbtQuestions(mdText);
      if (parsed.length === 0) { setParseError('No valid questions found. Check your Markdown format.'); return; }
      setQuestions(parsed);
      setShowMd(false);
    } catch (e) {
      setParseError('Parse error: ' + (e as Error).message);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const text = ev.target?.result as string;
      setMdText(text);
      setShowMd(true);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const addManualQuestion = () => {
    if (!manualPrompt.trim() || !manualCorrect.trim()) return;
    const q: CbtQuestion = {
      id: `manual-${Date.now()}`,
      number: questions.length + 1,
      type: manualQ.type as 'MCQ' | 'MSQ' | 'NAT',
      marks: manualQ.marks as 1 | 2,
      subject: manualSubject || undefined,
      prompt: manualPrompt.trim(),
      options: (manualQ.type !== 'NAT')
        ? (manualQ.options ?? []).filter(o => o.text.trim())
        : [],
      correctAnswer: manualCorrect.trim(),
    };
    setQuestions(prev => [...prev, q]);
    setManualPrompt('');
    setManualCorrect('');
  };

  const removeQuestion = (id: string) => {
    setQuestions(prev => prev.filter(q => q.id !== id).map((q, i) => ({ ...q, number: i + 1 })));
  };

  const startTest = () => {
    if (questions.length === 0) return;
    let qs = [...questions];
    if (shuffle) qs = qs.sort(() => Math.random() - 0.5).map((q, i) => ({ ...q, number: i + 1 }));
    const session: CbtSession = { testTitle, questions: qs, totalMinutes };
    navigate('/cbt/exam', { state: { session } });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 max-w-4xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          GATE CBT Simulator
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Full Computer-Based Test environment — MCQ · MSQ · NAT · Timer · Question Palette
        </p>
      </div>

      {/* Test Settings */}
      <div className="bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
        <div className="text-sm font-bold text-slate-700 dark:text-slate-300">Test Settings</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1">Test Title</label>
            <input
              value={testTitle}
              onChange={e => setTestTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1">
              <Clock className="w-3 h-3 inline mr-1" />
              Duration (minutes)
            </label>
            <input
              type="number"
              min={5} max={360}
              value={totalMinutes}
              onChange={e => setTotalMinutes(Math.max(5, Math.min(360, Number(e.target.value))))}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input type="checkbox" checked={shuffle} onChange={e => setShuffle(e.target.checked)}
            className="w-4 h-4 rounded accent-indigo-600" />
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1">
            <Shuffle className="w-3 h-3" /> Shuffle question order before starting
          </span>
        </label>
      </div>

      {/* Add Questions */}
      <div className="bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
        <div className="text-sm font-bold text-slate-700 dark:text-slate-300">Add Questions</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* PW DPP Preset */}
          <button
            onClick={loadPwDpp}
            className="flex flex-col items-center gap-2 p-4 rounded-xl border-2 border-indigo-500/80 bg-indigo-50/50 dark:bg-indigo-950/30 hover:bg-indigo-100/60 dark:hover:bg-indigo-900/40 transition-colors shadow-xs"
          >
            <BookOpen className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 text-center">PW DPP: Data Types</span>
            <span className="text-[10px] text-slate-500 text-center">8 Qs · 5 MCQ + 3 NAT</span>
          </button>

          {/* Built-in Sample */}
          <button
            onClick={loadBuiltIn}
            className="flex flex-col items-center gap-2 p-4 rounded-xl border-2 border-dashed border-indigo-300 dark:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors"
          >
            <BookOpen className="w-6 h-6 text-indigo-500" />
            <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 text-center">Load 10 Sample Qs</span>
            <span className="text-[10px] text-slate-400 text-center">CS/IT Mix, MCQ+MSQ+NAT</span>
          </button>

          {/* Upload MD */}
          <button
            onClick={() => fileRef.current?.click()}
            className="flex flex-col items-center gap-2 p-4 rounded-xl border-2 border-dashed border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors"
          >
            <Upload className="w-6 h-6 text-emerald-500" />
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 text-center">Upload .md / .txt File</span>
            <span className="text-[10px] text-slate-400 text-center">Auto-parses MCQ, MSQ, NAT</span>
          </button>
          <input ref={fileRef} type="file" accept=".md,.txt" className="hidden" onChange={handleFileUpload} />

          {/* Manual */}
          <button
            onClick={() => setShowManual(p => !p)}
            className="flex flex-col items-center gap-2 p-4 rounded-xl border-2 border-dashed border-amber-300 dark:border-amber-700 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors"
          >
            <Plus className="w-6 h-6 text-amber-500" />
            <span className="text-xs font-bold text-amber-600 dark:text-amber-400 text-center">Add Question Manually</span>
            <span className="text-[10px] text-slate-400 text-center">Type MCQ / MSQ / NAT</span>
          </button>
        </div>

        {/* MD Paste area */}
        {showMd && (
          <div className="space-y-3 mt-2">
            <textarea
              value={mdText}
              onChange={e => setMdText(e.target.value)}
              rows={10}
              placeholder={'## Q1. [MCQ] [2 Marks]\nSubject: Algorithms\nWhat is the time complexity of Merge Sort?\nA) O(n)\nB) O(n log n)\nC) O(n²)\nD) O(log n)\nAnswer: B\nExplanation: Merge Sort divides and merges in O(n log n).\n---\n## Q2. [NAT] [1 Mark]\nSubject: Engineering Mathematics\nRank of a 3×3 identity matrix?\nAnswer: 3'}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
            />
            {parseError && (
              <div className="flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {parseError}
              </div>
            )}
            <div className="flex gap-2">
              <button onClick={handleMdParse}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white transition-colors">
                Parse Questions
              </button>
              <button onClick={() => setShowMd(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-xs font-bold transition-colors">
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Manual Form */}
        {showManual && (
          <div className="mt-2 p-4 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Type</label>
                <select value={manualQ.type} onChange={e => setManualQ(p => ({ ...p, type: e.target.value as 'MCQ'|'MSQ'|'NAT', options: e.target.value === 'NAT' ? [] : [{ key:'A',text:'' },{ key:'B',text:'' },{ key:'C',text:'' },{ key:'D',text:'' }] }))}
                  className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500">
                  <option>MCQ</option><option>MSQ</option><option>NAT</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Marks</label>
                <select value={manualQ.marks} onChange={e => setManualQ(p => ({ ...p, marks: Number(e.target.value) as 1|2 }))}
                  className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500">
                  <option value={1}>1 Mark</option><option value={2}>2 Marks</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Subject</label>
                <input value={manualSubject} onChange={e => setManualSubject(e.target.value)}
                  placeholder="e.g. C Programming"
                  className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Question Prompt</label>
              <textarea value={manualPrompt} onChange={e => setManualPrompt(e.target.value)} rows={3}
                placeholder="Enter the question text…"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y" />
            </div>
            {manualQ.type !== 'NAT' && (
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-slate-500 uppercase block">Options</label>
                {(['A','B','C','D'] as const).map(key => (
                  <div key={key} className="flex items-center gap-2">
                    <span className="w-6 text-xs font-bold text-slate-500">{key}.</span>
                    <input
                      value={(manualQ.options ?? []).find(o => o.key === key)?.text ?? ''}
                      onChange={e => setManualQ(p => ({
                        ...p,
                        options: (p.options ?? []).map(o => o.key === key ? { ...o, text: e.target.value } : o)
                      }))}
                      placeholder={`Option ${key}`}
                      className="flex-1 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                ))}
              </div>
            )}
            <div>
              <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                Correct Answer {manualQ.type === 'MCQ' ? '(e.g. B)' : manualQ.type === 'MSQ' ? '(e.g. A,C)' : '(numeric, e.g. 42.5)'}
              </label>
              <input value={manualCorrect} onChange={e => setManualCorrect(e.target.value)}
                placeholder={manualQ.type === 'NAT' ? '42.5 or 40 to 45' : 'A'}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
            <button onClick={addManualQuestion}
              disabled={!manualPrompt.trim() || !manualCorrect.trim()}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs font-bold text-white transition-colors">
              <Plus className="w-3.5 h-3.5 inline mr-1" />
              Add Question
            </button>
          </div>
        )}
      </div>

      {/* Question List */}
      {questions.length > 0 && (
        <div className="bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">
              <Hash className="w-4 h-4 text-indigo-500" />
              {questions.length} Question{questions.length !== 1 ? 's' : ''}
            </div>
            <div className="flex gap-2 text-[11px] font-bold">
              <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">MCQ: {mcqCount}</span>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">MSQ: {msqCount}</span>
              <span className="px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300">NAT: {natCount}</span>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">{totalMarks} Marks</span>
            </div>
          </div>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {questions.map((q, i) => (
              <div key={q.id} className="flex items-start gap-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-700">
                <span className="w-6 h-6 rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-[10px] font-black flex items-center justify-center flex-shrink-0 mt-0.5">{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${q.type === 'MCQ' ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300' : q.type === 'MSQ' ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300' : 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300'}`}>{q.type}</span>
                    <span className="text-[10px] text-slate-400">{q.marks}M</span>
                    {q.subject && <span className="text-[10px] text-slate-400 italic">{q.subject}</span>}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 truncate">{q.prompt.split('\n')[0]}</p>
                </div>
                <button onClick={() => removeQuestion(q.id)}
                  className="text-slate-400 hover:text-rose-500 transition-colors flex-shrink-0 mt-0.5">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Start Test */}
      <div className="flex flex-col sm:flex-row items-center gap-4">
        <button
          onClick={startTest}
          disabled={questions.length === 0}
          className="w-full sm:w-auto flex items-center justify-center gap-2 px-8 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-sm transition-colors shadow-lg shadow-indigo-500/20"
        >
          <PlayCircle className="w-5 h-5" />
          Start CBT Exam ({questions.length} Questions · {totalMinutes} min)
        </button>
        {questions.length === 0 && (
          <p className="text-xs text-slate-400 text-center sm:text-left">Add or load questions to start the test.</p>
        )}
      </div>

      {/* Format Guide */}
      <details className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700">
        <summary className="px-5 py-3 text-xs font-bold text-slate-600 dark:text-slate-400 cursor-pointer flex items-center gap-2 select-none">
          <FileText className="w-3.5 h-3.5" />
          Markdown Format Guide (for .md upload or paste)
        </summary>
        <div className="px-5 pb-4">
          <pre className="text-[11px] text-slate-600 dark:text-slate-400 font-mono whitespace-pre-wrap leading-relaxed bg-slate-100 dark:bg-slate-900 rounded-xl p-3 mt-2">
{`## Q1. [MCQ] [2 Marks]
Subject: C Programming
Consider the following C program:
int a = 2 * 6 / 5 + 3.0 / 2 + 1;
The value of a is:
- (A) 4.9
- (B) 4.0
- (C) 4.5
- (D) 4

### Answer
**(D) 4**

### Explanation
Integer division truncates fractional part.`}
          </pre>
        </div>
      </details>
    </div>
  );
};
