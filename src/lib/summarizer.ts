import { PyqBankItem, PyqPaperDomain, inferPaperDomain } from './pyqBank';

export type SummarySource = 'openrouter' | 'groq' | 'gemini' | 'local';

export interface SummaryResult {
  summary: string;
  source: SummarySource;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  tag?: string;
  marks?: 1 | 2;
}

export interface QuizResult {
  questions: QuizQuestion[];
  source: SummarySource;
}

export interface MindMapBranch {
  title: string;
  nodes: string[];
}

export interface MindMapResult {
  root: string;
  branches: MindMapBranch[];
  source: SummarySource;
}

const SYSTEM_PROMPT =
  'You are an expert GATE CS & DA (Computer Science / Data Science & AI) mentor. Convert the given notes into ultra-high-yield GATE Short Notes in clean Markdown with 4 compact sections:\n' +
  '### 1. Core Concept & Intuition (2-3 lines)\n' +
  '### 2. Key Formulas, Theorems & Complexity (exact O/Theta/Omega & conditions)\n' +
  '### 3. GATE PYQ Patterns & Exam Traps (corner cases, MSQ/NAT pitfalls, common wrong assumptions)\n' +
  '### 4. 10-Second Formula / Fact Sheet (3-5 crisp one-liners)\n' +
  'Keep it dense, exam-oriented, accurate, and under 280 words.';

/**
 * Smart offline/fallback extractive summarizer that pulls headings,
 * bolded definitions, code/formulas, and top bullets into a short revision sheet.
 */
export function buildLocalRevisionSummary(markdown: string, title?: string): string {
  const lines = markdown.split(/\r?\n/);
  const headings: string[] = [];
  const keyBullets: string[] = [];
  const formulasOrCode: string[] = [];

  let inCode = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      if (formulasOrCode.length < 4 && line.length > 2 && line.length < 90) {
        formulasOrCode.push(`\`${line}\``);
      }
      continue;
    }
    if (!line) continue;

    if (/^#{1,3}\s+/.test(line)) {
      const cleanH = line.replace(/^#{1,3}\s+/, '').trim();
      if (cleanH && headings.length < 8) headings.push(cleanH);
      continue;
    }

    const isBullet = /^[-*+]\s+/.test(line) || /^\d+\.\s+/.test(line);
    const hasBold = /\*\*[^*]+\*\*/.test(line);
    const hasFormula = /=|O\(|Ω\(|Θ\(|->|→/.test(line);

    if ((isBullet && (hasBold || hasFormula)) || (hasBold && line.length < 200)) {
      const cleaned = line.replace(/^[-*+]\s+/, '').replace(/^\d+\.\s+/, '').trim();
      if (cleaned && keyBullets.length < 10) {
        keyBullets.push(`- ${cleaned}`);
      }
    }
  }

  const out: string[] = [`### Short Revision: ${title || 'Notes'}`];
  if (headings.length > 0) {
    out.push('**Topics Covered:** ' + headings.slice(0, 6).join(' · '));
  }
  if (keyBullets.length > 0) {
    out.push('\n#### Key Points & Definitions\n' + keyBullets.slice(0, 8).join('\n'));
  } else {
    const plain = markdown
      .replace(/```[\s\S]*?```/g, '')
      .replace(/[#>*_`]/g, '')
      .split(/(?<=[.!?])\s+/)
      .filter((s) => s.trim().length > 20)
      .slice(0, 5);
    out.push('\n#### Key Takeaways\n' + plain.map((s) => `- ${s.trim()}`).join('\n'));
  }
  if (formulasOrCode.length > 0) {
    out.push('\n#### Snippets / Syntax\n- ' + formulasOrCode.join('\n- '));
  }
  return out.join('\n');
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

export async function summarizeForRevision(
  markdown: string,
  title?: string
): Promise<SummaryResult> {
  const clipped = markdown.trim().slice(0, 9500);
  const userPrompt = `Title: ${title || 'Study Notes'}\n\nNotes:\n${clipped}`;

  const aiRes = await callFreeAi(SYSTEM_PROMPT, userPrompt, 650);
  if (aiRes) return { summary: aiRes.text, source: aiRes.source };

  // Instant local extractive fallback (no 402 network errors)
  return {
    summary: buildLocalRevisionSummary(markdown, title),
    source: 'local',
  };
}

export async function callGeminiOnly(
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 900
): Promise<string | null> {
  try {
    const geminiKey = (
      (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) ||
      localStorage.getItem('avdhut_gemini_key_v1') ||
      ''
    ).trim();
    if (!geminiKey) return null;

    // High-quota first: gemma-4-31b-it (14.4K RPD), gemini-3.5-flash-lite (500 RPD), gemini-3.8-flash (20 RPD fallback)
    if (geminiKey.startsWith('AQ.')) {
      for (const interactModel of ['gemma-4-31b-it', 'gemini-3.5-flash-lite', 'gemini-3.8-flash']) {
        const resp = await fetchWithTimeout(
          `https://generativelanguage.googleapis.com/v1beta/interactions?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: interactModel,
              input: `${systemPrompt}\n\n${userPrompt}`,
            }),
          },
          25000
        );
        if (resp.ok) {
          const json = await resp.json();
          const steps = Array.isArray(json?.steps) ? json.steps : [];
          const modelStep = [...steps].reverse().find((s) => s?.type === 'model_output');
          const text = modelStep?.content?.[0]?.text?.trim();
          if (text) return text;
        }
      }
      return null;
    }

    // Legacy AIza* keys use generateContent
    for (const gemModel of ['gemma-4-31b-it', 'gemini-flash-latest']) {
      const resp = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${gemModel}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
              },
            ],
            generationConfig: { temperature: 0.3, maxOutputTokens: maxTokens },
          }),
        },
        20000
      );
      if (resp.ok) {
        const json = await resp.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return text;
      }
    }
  } catch {
    // fall through
  }
  return null;
}

export async function callFreeAi(
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 650
): Promise<{ text: string; source: 'openrouter' | 'groq' | 'gemini' } | null> {
  // 1. Groq Free Tier (via .env VITE_GROQ_API_KEY or saved localStorage key)
  try {
    const groqKey = (
      (import.meta.env.VITE_GROQ_API_KEY as string | undefined) ||
      localStorage.getItem('avdhut_groq_key_v1') ||
      ''
    ).trim();
    if (groqKey) {
      for (const groqModel of [
        'llama-3.3-70b-versatile',
        'qwen/qwen3.8-27b',
        'openai/gpt-oss-120b',
        'llama-3.1-8b-instant',
      ]) {
        const resp = await fetchWithTimeout(
          'https://api.groq.com/openai/v1/chat/completions',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${groqKey}`,
            },
            body: JSON.stringify({
              model: groqModel,
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
              ],
              temperature: 0.3,
              max_tokens: maxTokens,
            }),
          },
          20000
        );
        if (resp.ok) {
          const json = await resp.json();
          const text = json?.choices?.[0]?.message?.content?.trim();
          if (text) return { text, source: 'groq' };
        }
      }
    }
  } catch {
    // fall through
  }

  // 2. Google Gemini Free Tier (via .env VITE_GEMINI_API_KEY or saved localStorage key)
  const geminiText = await callGeminiOnly(systemPrompt, userPrompt, maxTokens);
  if (geminiText) return { text: geminiText, source: 'gemini' };

  // 3. OpenRouter :free tier
  try {
    const openRouterKey = localStorage.getItem('avdhut_openrouter_key_v1')?.trim();
    if (openRouterKey) {
      const resp = await fetchWithTimeout(
        'https://openrouter.ai/api/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openRouterKey}`,
          },
          body: JSON.stringify({
            model: 'meta-llama/llama-3.3-70b-instruct:free',
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
            temperature: 0.3,
            max_tokens: maxTokens,
          }),
        },
        20000
      );
      if (resp.ok) {
        const json = await resp.json();
        const text = json?.choices?.[0]?.message?.content?.trim();
        if (text) return { text, source: 'openrouter' };
      }
    }
  } catch {
    // fall through
  }

  return null;
}

/**
 * Processes uploaded .md or PDF-converted notes using Groq AI (VITE_GROQ_API_KEY):
 * cleans OCR/formatting, structures headings, tables, LaTeX, callouts, and code blocks
 * so they render cleanly in Notes & BookReader.
 */
export async function processUploadedNotesWithGroq(
  rawMarkdown: string,
  fileName: string,
  topicName?: string
): Promise<{ title: string; processedMarkdown: string; usedAi: boolean }> {
  const cleanFallbackTitle = fileName.replace(/\.(md|markdown|txt|pdf)$/i, '').replace(/[_-]+/g, ' ').trim();
  const clipped = rawMarkdown.trim().slice(0, 14000);
  if (clipped.length < 40) {
    return { title: cleanFallbackTitle, processedMarkdown: rawMarkdown, usedAi: false };
  }

  const sysPrompt =
    'You are an expert GATE & Technical Notes formatter. Rewrite and structure the uploaded raw study notes into clean, publication-grade Markdown:\n' +
    '- Start with a clear `# Title` on the first line.\n' +
    '- Organize into logical `##` sections with crisp bullet points, comparison tables where helpful, and `> Key Takeaway:` callouts.\n' +
    '- Preserve ALL technical facts, formulas (use proper `$...$` / `$$...$$` LaTeX), and code blocks (fix syntax/indentation if broken).\n' +
    '- Do NOT invent unrelated content or drop important formulas/definitions.\n' +
    'Return ONLY the clean Markdown document.';

  const usrPrompt = `Topic: "${topicName || cleanFallbackTitle}"\nOriginal File: "${fileName}"\n\nRaw Notes:\n${clipped}`;

  const aiRes = await callFreeAi(sysPrompt, usrPrompt, 3200);
  if (!aiRes?.text || aiRes.text.trim().length < 50) {
    return { title: cleanFallbackTitle, processedMarkdown: rawMarkdown, usedAi: false };
  }

  const processed = aiRes.text.trim();
  const h1Match = processed.match(/^#\s+(.+)$/m);
  const extractedTitle = h1Match ? h1Match[1].replace(/[*`]/g, '').trim() : cleanFallbackTitle;
  const remainder = rawMarkdown.trim().slice(14000);
  return {
    title: extractedTitle || cleanFallbackTitle,
    processedMarkdown: remainder ? `${processed}\n\n---\n\n${remainder}` : processed,
    usedAi: true,
  };
}

/**
 * 1-click "Explain Simply" for highlighted text in Book Reader.
 */
export async function explainSnippetSimply(
  snippet: string,
  contextTitle?: string
): Promise<{ explanation: string; source: SummarySource }> {
  const cleanSnippet = snippet.trim().slice(0, 1200);
  const res = await callFreeAi(
    'You are a crystal-clear tutor. Explain the highlighted snippet in 3-4 simple, intuitive sentences with a tiny concrete example if helpful. Keep it under 90 words.',
    `Topic: ${contextTitle || 'Study Notes'}\n\nHighlighted text:\n"${cleanSnippet}"`,
    250
  );
  if (res) return { explanation: res.text, source: res.source };

  const words = cleanSnippet.split(/\s+/).slice(0, 28).join(' ');
  return {
    explanation: `Key takeaway: ${words}${cleanSnippet.length > words.length ? '...' : ''}\n\nBreak this down into: (1) what rule/definition it states, (2) its input/conditions, and (3) one edge case to remember for exams.`,
    source: 'local',
  };
}

/**
 * Generates 3 quick revision MCQs from notes using free AI (with local fallback).
 */
export async function generateQuizFromNotes(
  markdown: string,
  title?: string
): Promise<QuizResult> {
  const clipped = markdown.trim().slice(0, 7500);
  const res = await callFreeAi(
    'You are an official GATE CS/DA exam question setter. Return ONLY valid JSON (no markdown fences) matching: [{"question":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"Step-by-step GATE solution...","tag":"GATE MCQ | GATE NAT | GATE Trap","marks":1}].\n' +
      'Design 3 genuine GATE-standard questions from the notes: (1) a 1-mark conceptual/corner-case MCQ, (2) a 2-mark Statement I & II / multi-condition or tricky application MCQ, and (3) a 2-mark numerical/complexity/output calculation question with realistic off-by-one distractors.',
    `Generate 3 GATE-level questions for topic "${title || 'GATE Topic'}":\n\n${clipped}`,
    1050
  );

  if (res) {
    try {
      const rawJson = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const match = rawJson.match(/\[[\s\S]*\]/);
      const parsed = JSON.parse(match ? match[0] : rawJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const valid: QuizQuestion[] = parsed
          .filter(
            (q) =>
              q &&
              typeof q.question === 'string' &&
              Array.isArray(q.options) &&
              q.options.length >= 2 &&
              typeof q.correctIndex === 'number'
          )
          .slice(0, 3)
          .map((q, idx) => ({
            question: q.question,
            options: q.options.slice(0, 4).map(String),
            correctIndex: Math.min(Math.max(0, q.correctIndex), q.options.length - 1),
            explanation: String(q.explanation || 'Review the highlighted section in your notes.'),
            tag: typeof q.tag === 'string' ? q.tag : idx === 0 ? 'GATE 1M' : 'GATE 2M',
            marks: q.marks === 1 || q.marks === 2 ? q.marks : idx === 0 ? 1 : 2,
          }));
        if (valid.length > 0) {
          return { questions: valid, source: res.source };
        }
      }
    } catch {
      // fall through to local quiz builder
    }
  }

  // Local fallback quiz built from bolded definitions in the notes
  const defs: Array<{ term: string; desc: string }> = [];
  for (const line of markdown.split(/\r?\n/)) {
    const m = line.match(/\*\*([^*]{3,45})\*\*[:\s-]+(.{15,120})/);
    if (m && defs.length < 6) {
      defs.push({ term: m[1].trim(), desc: m[2].replace(/[*`]/g, '').trim() });
    }
  }

  const questions: QuizQuestion[] =
    defs.length >= 2
      ? defs.slice(0, 3).map((d, idx) => {
          const distractors = defs
            .filter((_, j) => j !== idx)
            .map((x) => x.term)
            .slice(0, 3);
          while (distractors.length < 3) {
            distractors.push(`Concept Variant ${distractors.length + 1}`);
          }
          const options = [d.term, ...distractors];
          return {
            question: `Which concept matches: "${d.desc}"?`,
            options,
            correctIndex: 0,
            explanation: `From your notes: **${d.term}** — ${d.desc}`,
          };
        })
      : [
          {
            question: `What is the main focus of "${title || 'these notes'}"?`,
            options: [
              'Core definitions, properties, and implementation trade-offs',
              'Unrelated UI styling',
              'Hardware BIOS interrupts only',
              'None of the above',
            ],
            correctIndex: 0,
            explanation: 'Use the Short Revision Summary icon to review the core concepts.',
          },
        ];

  return { questions, source: 'local' };
}

/**
 * Turns chapter/book notes into a visual concept tree / mind map using free AI (with heading/bullet fallback).
 */
export async function generateMindMapFromNotes(
  markdown: string,
  title?: string
): Promise<MindMapResult> {
  const clipped = markdown.trim().slice(0, 8000);
  const res = await callFreeAi(
    'You are a visual study architect. Return ONLY valid JSON (no markdown fences) matching: {"root":"Main Topic","branches":[{"title":"Subtopic","nodes":["Key point 1","Key point 2","Key point 3"]}]}. Create 4 to 6 branches, each with 2 to 4 short scannable nodes (max 8 words per node).',
    `Build a mind map for "${title || 'Study Notes'}":\n\n${clipped}`,
    800
  );

  if (res) {
    try {
      const rawJson = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const match = rawJson.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(match ? match[0] : rawJson);
      if (parsed && typeof parsed.root === 'string' && Array.isArray(parsed.branches)) {
        const branches: MindMapBranch[] = parsed.branches
          .filter((b: MindMapBranch) => b && typeof b.title === 'string' && Array.isArray(b.nodes))
          .slice(0, 6)
          .map((b: MindMapBranch) => ({
            title: b.title.trim(),
            nodes: b.nodes.slice(0, 5).map(String),
          }));
        if (branches.length > 0) {
          return { root: parsed.root.trim(), branches, source: res.source };
        }
      }
    } catch {
      // fall through to local heading parser
    }
  }

  // Local fallback from markdown headings & bold/bullet points (no truncation so all data stays intact)
  const branches: MindMapBranch[] = [];
  let current: MindMapBranch | null = null;
  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const hMatch = line.match(/^#{1,3}\s+(.+)/);
    if (hMatch) {
      if (current && current.nodes.length > 0) branches.push(current);
      if (branches.length >= 12) break;
      current = { title: hMatch[1].replace(/[*`]/g, '').trim(), nodes: [] };
      continue;
    }
    const bMatch = line.match(/^(?:[-*+]|\d+\.)\s+(.+)/);
    if (bMatch && current && current.nodes.length < 8) {
      const clean = bMatch[1].replace(/[*`]/g, '').trim();
      if (clean) current.nodes.push(clean);
    }
  }
  if (current && current.nodes.length > 0 && branches.length < 12) {
    branches.push(current);
  }
  if (branches.length === 0) {
    branches.push({
      title: 'Core Takeaways',
      nodes: ['Open headings or bold terms to structure concepts'],
    });
  }

  return {
    root: title || 'Chapter Mind Map',
    branches,
    source: 'local',
  };
}

/**
 * Generates up to 5 GATE trap questions specifically targeting the user's Mistake Notebook.
 */
export async function generateMistakeTrapQuiz(
  mistakes: Array<{ title: string; category: string; fix_note?: string | null }>
): Promise<QuizResult> {
  const sample = mistakes.slice(0, 10);
  const promptText = sample
    .map((m, i) => `${i + 1}. [${m.category}] ${m.title}${m.fix_note ? ` (Fix: ${m.fix_note})` : ''}`)
    .join('\n');

  const sysPrompt =
    'You are a strict GATE CS/DA coach. Return ONLY valid JSON (no markdown fences) matching: [{"question":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"Step-by-step GATE explanation...","tag":"Mistake Trap","marks":2}]. Generate exactly 5 tricky GATE MCQs directly testing these past mistakes and their edge cases so the student never repeats them.';
  const usrPrompt = `Student's recent mistakes:\n${promptText}`;

  let res: { text: string; source: SummarySource } | null = null;
  const gem = await callGeminiOnly(sysPrompt, usrPrompt, 1400);
  if (gem) {
    res = { text: gem, source: 'gemini' };
  } else {
    res = await callFreeAi(sysPrompt, usrPrompt, 1400);
  }

  if (res) {
    try {
      const rawJson = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const match = rawJson.match(/\[[\s\S]*\]/);
      const parsed = JSON.parse(match ? match[0] : rawJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const valid: QuizQuestion[] = parsed
          .filter((q) => q && typeof q.question === 'string' && Array.isArray(q.options) && typeof q.correctIndex === 'number')
          .slice(0, 5)
          .map((q) => ({
            question: q.question,
            options: q.options.slice(0, 4).map(String),
            correctIndex: Math.min(Math.max(0, q.correctIndex), q.options.length - 1),
            explanation: String(q.explanation || 'Review your Mistake Notebook fix note.'),
            tag: 'Mistake Trap',
            marks: 2,
          }));
        if (valid.length > 0) return { questions: valid, source: res.source };
      }
    } catch {
      // fall through
    }
  }

  return {
    questions: sample.slice(0, 3).map((m) => ({
      question: `Trap Check (${m.category}): Which rule prevents "${m.title}"?`,
      options: [
        m.fix_note || 'Apply exact boundary & definition checks before answering',
        'Assume default/average case without checking constraints',
        'Skip units and indexing verification',
        'Ignore corner cases for speed',
      ],
      correctIndex: 0,
      explanation: m.fix_note || `Review: ${m.title}`,
      tag: 'Mistake Trap',
      marks: 2,
    })),
    source: 'local',
  };
}

/**
 * Audits uploaded notes for technical accuracy, broken formulas/code, and missing GATE corner cases.
 */
export async function verifyNotesAccuracy(
  markdown: string,
  title?: string
): Promise<SummaryResult> {
  const clipped = markdown.trim().slice(0, 9000);
  const res = await callFreeAi(
    'You are a strict GATE CS/DA professor auditing a student\'s uploaded notes for accuracy. Return clean Markdown with 3 compact sections:\n' +
      '### 1. Accuracy Verdict\n(State: Verified Accurate / Minor Gaps / Contains Errors — and 1-sentence reason)\n' +
      '### 2. Potential Errors, Typos & Broken Formulas\n(List any wrong time/space complexities, inverted inequalities, incorrect definitions, or OCR/PDF garbled text; if none, say "No technical errors found.")\n' +
      '### 3. Missing GATE Corner Cases\n(2-4 important edge cases or conditions GATE commonly tests that these notes should also mention.)',
    `Audit these uploaded notes titled "${title || 'Study Notes'}":\n\n${clipped}`,
    850
  );
  if (res) return { summary: res.text, source: res.source };

  // Local structural & completeness audit fallback
  const lines = markdown.split(/\r?\n/);
  const headings = lines.filter((l) => /^#{1,3}\s+/.test(l.trim())).length;
  const codeBlocks = (markdown.match(/```/g) || []).length;
  const wordCount = markdown.trim().split(/\s+/).length;
  const issues: string[] = [];
  if (headings === 0) issues.push('- No `#` / `##` headings detected (consider adding section headers).');
  if (codeBlocks % 2 !== 0) issues.push('- Unclosed ``` code fence detected (formatting may look broken).');
  if (wordCount < 40) issues.push('- Very short content (< 40 words) — check if PDF extraction missed scanned/image pages.');

  return {
    summary:
      `### 1. Accuracy Verdict\n**Offline Structural Check** (${wordCount} words, ${headings} headings)\n\n` +
      `### 2. Formatting & Extraction Check\n` +
      (issues.length > 0 ? issues.join('\n') : '- Clean Markdown structure: headings, code blocks, and text extracted properly.') +
      `\n\n### 3. Manual GATE Self-Check\n- Verify all $O(\\cdot)$ / $\\Theta(\\cdot)$ bounds, 0-based vs 1-based indexing, and boundary cases (empty input, $n=0$, overflow).`,
    source: 'local',
  };
}

/**
 * Extracts structured GATE PYQ questions + answers + explanations from an uploaded PYQ paper.
 */
function parseStructuredMarkdownPyqs(
  paperText: string,
  sourceTitle: string,
  detectedDomain: PyqPaperDomain
): PyqBankItem[] {
  // Split on headings like: ### 1. GATE 2024 | Q.14 (1 Mark | MCQ)
  const headingRegex = /(?:^|\r?\n)(#{2,4}\s+(?:\d+\.\s*)?GATE\s+\d{4}[^\n]*)/gi;
  const matches = Array.from(paperText.matchAll(headingRegex));
  if (matches.length === 0) return [];

  const now = new Date().toISOString();
  const items: PyqBankItem[] = [];

  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index ?? 0;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? paperText.length) : paperText.length;
    const block = paperText.slice(start, end).trim();
    const headerLine = matches[i][1].replace(/^#+\s*/, '').trim();

    const yearMatch = headerLine.match(/GATE\s+(\d{4})(?:\s*\|\s*(Q\.?\s*\d+))?/i);
    const yearLabel = yearMatch
      ? `GATE ${yearMatch[1]}${yearMatch[2] ? ` · ${yearMatch[2].replace(/\s+/g, '')}` : ''}`
      : headerLine.slice(0, 28);

    const topicMatch = block.match(/\*\*Topic:\*\*\s*([^\n]+)/i);
    const topic = topicMatch ? topicMatch[1].trim() : sourceTitle;
    const subjectPart = topic.includes('—')
      ? topic.split('—')[0].trim()
      : topic.includes('-')
      ? topic.split('-')[0].trim()
      : sourceTitle;

    const qMatch = block.match(/\*\*Question:\*\*\s*([\s\S]*?)(?=\n\*\*\s*(?:Official\s+)?Answer\s*:|\n\*\*\s*Explanation\s*:|$)/i);
    let qRaw = qMatch ? qMatch[1].trim() : '';

    // Extract options like "* (A) ..." or "- (A) ..." or "(A) ..."
    const options: string[] = [];
    const qLines = qRaw.split(/\r?\n/);
    const promptLines: string[] = [];
    for (const ln of qLines) {
      const optM = ln.trim().match(/^(?:[-*+]\s*)?(\([A-D]\)\s*.+)$/i);
      if (optM) {
        options.push(optM[1].trim());
      } else {
        promptLines.push(ln);
      }
    }
    const questionText = promptLines.join('\n').trim();
    if (questionText.length < 8) continue;

    const ansMatch = block.match(/\*\*(?:Official\s+)?Answer:\*\*\s*([^\n]+)/i);
    const rawAns = ansMatch ? ansMatch[1].replace(/\*/g, '').trim() : 'A';
    const cleanAns = rawAns.replace(/\(([A-D])\)/g, '$1').trim();

    const expMatch = block.match(/\*\*Explanation:\*\*\s*([\s\S]*?)(?=\n---|\n##\s+PART|$)/i);
    const explanation = expMatch ? expMatch[1].trim() : 'Refer to standard GATE concepts.';

    const blockDomain = inferPaperDomain(`${sourceTitle} ${headerLine} ${topic} ${questionText}`);

    items.push({
      id: `pyq-md-${yearMatch?.[1] || 'gate'}-${i + 1}-${questionText.slice(0, 20).replace(/[^a-z0-9]/gi, '')}`,
      year: yearLabel,
      paper: blockDomain !== 'BOTH' ? blockDomain : detectedDomain,
      subject: subjectPart || sourceTitle,
      topic,
      question: questionText,
      options,
      correctAnswer: cleanAns,
      explanation,
      sourceTitle,
      createdAt: now,
    });
  }

  return items;
}

export async function extractPyqQuestionsFromPaper(
  paperText: string,
  sourceTitle: string,
  paperDomain?: PyqPaperDomain
): Promise<{ items: PyqBankItem[]; source: SummarySource }> {
  const detectedDomain: PyqPaperDomain =
    paperDomain || inferPaperDomain(`${sourceTitle} ${paperText.slice(0, 1200)}`);

  // 1. Parse ALL structured Markdown PYQs directly if formatted with GATE YYYY headings
  const structuredItems = parseStructuredMarkdownPyqs(paperText, sourceTitle, detectedDomain);
  if (structuredItems.length > 0) {
    return { items: structuredItems, source: 'local' };
  }

  const clipped = paperText.trim().slice(0, 14000);
  const res = await callFreeAi(
    'You are a GATE CS/DA PYQ extractor. Return ONLY valid JSON (no markdown fences) matching: [{"year":"GATE 2024 · Q.14","paper":"CS or DA","subject":"Algorithms","topic":"Dynamic Programming","question":"...","options":["(A) ...","(B) ...","(C) ...","(D) ..."],"correctAnswer":"A","explanation":"Step-by-step solution..."}]. Extract all clear questions with accurate year, topic, answers & explanations.',
    `Extract GATE (${detectedDomain}) PYQs from "${sourceTitle}":\n\n${clipped}`,
    2200
  );

  const now = new Date().toISOString();
  if (res) {
    try {
      const rawJson = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const match = rawJson.match(/\[[\s\S]*\]/);
      const parsed = JSON.parse(match ? match[0] : rawJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const items: PyqBankItem[] = parsed
          .filter((q) => q && typeof q.question === 'string' && q.question.trim().length > 10)
          .slice(0, 15)
          .map((q, idx) => ({
            id: `pyq-${Date.now()}-${idx}`,
            year: String(q.year || 'GATE PYQ'),
            paper:
              q.paper === 'CS' || q.paper === 'DA'
                ? q.paper
                : detectedDomain,
            subject: String(q.subject || 'GATE CS/DA'),
            topic: String(q.topic || sourceTitle),
            question: String(q.question).trim(),
            options: Array.isArray(q.options) ? q.options.slice(0, 4).map(String) : [],
            correctAnswer: String(q.correctAnswer || 'A').trim(),
            explanation: String(q.explanation || 'Verify using standard GATE concepts.'),
            sourceTitle,
            createdAt: now,
          }));
        if (items.length > 0) return { items, source: res.source };
      }
    } catch {
      // fall through to regex extractor
    }
  }

  // Fallback regex parser for numbered questions (Q1. / 1.)
  const chunks = paperText.split(/(?=(?:^|\n)\s*(?:Q\.?\s*\d+|\d+[.)])\s+)/i).filter((c) => c.trim().length > 25);
  const fallbackItems: PyqBankItem[] = chunks.slice(0, 10).map((chunk, idx) => {
    const lines = chunk.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const qLine = lines[0]?.replace(/^(?:Q\.?\s*\d+|\d+[.)])\s*/i, '') || chunk.slice(0, 180);
    const optLines = lines.filter((l) => /^\(?[A-D][.)]\s+/i.test(l)).slice(0, 4);
    const yearMatch = chunk.match(/\b(199\d|20[0-2]\d)\b/);
    return {
      id: `pyq-${Date.now()}-${idx}`,
      year: yearMatch ? yearMatch[1] : 'GATE PYQ',
      paper: detectedDomain,
      subject: sourceTitle,
      topic: sourceTitle,
      question: qLine,
      options: optLines,
      correctAnswer: 'A',
      explanation: 'Extracted from uploaded paper.',
      sourceTitle,
      createdAt: now,
    };
  });

  return { items: fallbackItems, source: 'local' };
}

export interface GeneratedCbtItem {
  type: 'MCQ' | 'MSQ' | 'NAT';
  marks: 1 | 2;
  subject: string;
  prompt: string;
  options: { key: string; text: string }[];
  correctAnswer: string;
  explanation: string;
}

/**
 * Generates a full GATE-style CBT mock test from Notes + DPP/Mistakes + PYQ Bank using free AI.
 */
export async function generateAiGateCbtQuestions(params: {
  topicLabel: string;
  count: number;
  notesContext: string;
  pyqItems: PyqBankItem[];
}): Promise<{ questions: GeneratedCbtItem[]; source: SummarySource }> {
  const { topicLabel, count, notesContext, pyqItems } = params;
  const pyqSample = pyqItems
    .slice(0, 6)
    .map((p) => `[${p.year} ${p.topic}] ${p.question} (Ans: ${p.correctAnswer})`)
    .join('\n');

  // CBT section uses Gemini API only (verified live on gemini-3.5-flash-lite Interactions API)
  const geminiText = await callGeminiOnly(
    'You are an official GATE CS/DA CBT exam setter. Return ONLY valid JSON (no markdown fences) matching: [{"type":"MCQ","marks":1,"subject":"...","prompt":"...","options":["opt A","opt B","opt C","opt D"],"correctAnswer":"A","explanation":"Detailed GATE solution..."}].\n' +
      'Mix 1-mark and 2-mark MCQ, MSQ (correctAnswer like "A,C" and options array of 4 strings), and NAT (options: [] and numeric correctAnswer like "42").',
    `Create a ${count}-question GATE-style CBT test on "${topicLabel}".\n\nNotes & DPP Context:\n${notesContext.slice(0, 5500)}\n\nPYQ Reference:\n${pyqSample}`,
    1600
  );
  const res = geminiText ? { text: geminiText, source: 'gemini' as const } : null;

  if (res) {
    try {
      const rawJson = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const arrMatch = rawJson.match(/\[[\s\S]*\]/);
      let parsed: unknown = arrMatch ? JSON.parse(arrMatch[0]) : JSON.parse(rawJson);
      if (parsed && !Array.isArray(parsed) && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown[] }).questions)) {
        parsed = (parsed as { questions: unknown[] }).questions;
      }
      if (Array.isArray(parsed) && parsed.length > 0) {
        const keys = ['A', 'B', 'C', 'D'];
        const items: GeneratedCbtItem[] = parsed
          .filter((q) => q && typeof (q as { prompt?: string }).prompt === 'string')
          .slice(0, count)
          .map((q: Record<string, unknown>, idx: number) => {
            const qType: 'MCQ' | 'MSQ' | 'NAT' =
              q.type === 'MSQ' || q.type === 'NAT' ? q.type : 'MCQ';
            const rawOpts = Array.isArray(q.options) ? q.options.slice(0, 4) : [];
            const options =
              qType === 'NAT'
                ? []
                : rawOpts.map((o: unknown, oi: number) => ({
                    key: keys[oi] || String(oi + 1),
                    text: String(o).replace(/^\(?[A-D][.)]\s*/i, ''),
                  }));
            return {
              type: qType,
              marks: q.marks === 2 ? 2 : idx % 2 === 1 ? 2 : 1,
              subject: String(q.subject || topicLabel),
              prompt: String(q.prompt),
              options,
              correctAnswer: String(q.correctAnswer || 'A').trim(),
              explanation: String(q.explanation || 'Review the topic notes for detailed derivation.'),
            };
          });
        if (items.length > 0) return { questions: items, source: res.source };
      }
    } catch {
      // fall through
    }
  }

  // Fallback from PYQ Bank + Notes bold definitions so test ALWAYS generates
  const fallback: GeneratedCbtItem[] = pyqItems.slice(0, count).map((p, idx) => ({
    type: p.options.length > 0 ? 'MCQ' : 'NAT',
    marks: idx % 2 === 0 ? 1 : 2,
    subject: p.subject || topicLabel,
    prompt: `[${p.year}] ${p.question}`,
    options: p.options.slice(0, 4).map((o, oi) => ({
      key: ['A', 'B', 'C', 'D'][oi] || String(oi + 1),
      text: o.replace(/^\(?[A-D][.)]\s*/i, ''),
    })),
    correctAnswer: p.correctAnswer || 'A',
    explanation: p.explanation,
  }));

  if (fallback.length < count) {
    const defs: Array<{ term: string; desc: string }> = [];
    for (const line of notesContext.split(/\r?\n/)) {
      const m = line.match(/\*\*([^*]{3,50})\*\*[:\s-]+(.{12,140})/);
      if (m && defs.length < count * 2) {
        defs.push({ term: m[1].trim(), desc: m[2].replace(/[*`]/g, '').trim() });
      }
    }
    for (let i = 0; i < defs.length && fallback.length < count; i++) {
      const d = defs[i];
      const distractors = defs.filter((_, j) => j !== i).map((x) => x.term).slice(0, 3);
      while (distractors.length < 3) distractors.push(`Option ${distractors.length + 2}`);
      fallback.push({
        type: 'MCQ',
        marks: fallback.length % 2 === 0 ? 1 : 2,
        subject: topicLabel,
        prompt: `In ${topicLabel}, which concept best matches: "${d.desc}"?`,
        options: [d.term, ...distractors].map((t, oi) => ({
          key: ['A', 'B', 'C', 'D'][oi],
          text: t,
        })),
        correctAnswer: 'A',
        explanation: `${d.term}: ${d.desc}`,
      });
    }
  }

  return { questions: fallback.slice(0, count), source: 'local' };
}

export interface MdNoteAnalysis {
  properTitle: string;
  detectedSubject: string;
  keyTopics: string[];
  analysisSummary: string;
  source: SummarySource;
}

/**
 * Cleans a raw filename (e.g. "python_functions_functional_programming_lectures_01_04")
 * or markdown H1 into a proper human-readable title, and uses free AI to analyze the .md notes.
 */
export async function analyzeAndTitleMarkdownNote(
  markdown: string,
  rawFileName: string
): Promise<MdNoteAnalysis> {
  const baseRaw = rawFileName.replace(/\.(md|markdown|txt|pdf)$/i, '').trim();
  const h1Match = markdown.match(/^\s*#\s+(.+)$/m);
  const h1Clean = h1Match ? h1Match[1].replace(/[*`]/g, '').trim() : '';

  const fallbackTitle = (h1Clean && h1Clean.length <= 90 ? h1Clean : baseRaw)
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim() || 'Study Notes';

  const clipped = markdown.trim().slice(0, 6500);
  const res = await callFreeAi(
    'You are a GATE CS/DA study librarian. Return ONLY valid JSON (no markdown fences) matching: {"properTitle":"Clean Academic Title (max 65 chars)","detectedSubject":"Subject Name","keyTopics":["Topic 1","Topic 2","Topic 3"],"analysisSummary":"1-2 sentence audit of what these notes cover and whether key formulas/examples are present."}',
    `Filename: "${baseRaw}"\n\nNotes content:\n${clipped}`,
    450
  );

  if (res) {
    try {
      const rawJson = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const match = rawJson.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(match ? match[0] : rawJson);
      if (parsed && typeof parsed.properTitle === 'string' && parsed.properTitle.trim()) {
        return {
          properTitle: parsed.properTitle.trim(),
          detectedSubject: String(parsed.detectedSubject || 'GATE Notes').trim(),
          keyTopics: Array.isArray(parsed.keyTopics) ? parsed.keyTopics.slice(0, 5).map(String) : [],
          analysisSummary: String(parsed.analysisSummary || 'Notes analyzed and structured cleanly.'),
          source: res.source,
        };
      }
    } catch {
      // fall through
    }
  }

  const headings = markdown
    .split(/\r?\n/)
    .map((l) => l.trim().match(/^#{1,3}\s+(.+)/)?.[1]?.replace(/[*`]/g, '').trim())
    .filter((x): x is string => Boolean(x))
    .slice(0, 5);

  return {
    properTitle: fallbackTitle,
    detectedSubject: 'Study Notes',
    keyTopics: headings,
    analysisSummary: `Structured notes (${markdown.split(/\s+/).length} words, ${headings.length} sections).`,
    source: 'local',
  };
}

/**
 * Compares uploaded .md notes against a saved lecture audio transcript and
 * extracts only the missing points, formulas, or examples to append to the notes.
 */
export async function mergeTranscriptMissingPointsIntoNotes(
  notesMarkdown: string,
  transcriptText: string,
  title: string
): Promise<{ updatedMarkdown: string; addedCount: number }> {
  const sysPrompt =
    'You are a GATE CS/DA teaching assistant. Compare the student\'s uploaded Markdown notes against the teacher\'s spoken lecture transcript. Find ONLY important concepts, formulas, edge cases, or examples from the transcript that are MISSING in the notes. Output concise Markdown bullet points (max 8 bullets). If nothing important is missing, reply with "NONE".';
  const usrPrompt = `Topic: "${title}"\n\nExisting Notes:\n${notesMarkdown.slice(
    0,
    5500
  )}\n\nLecture Transcript:\n${transcriptText.slice(0, 5500)}`;

  let missedText = '';
  const aiRes = await callFreeAi(sysPrompt, usrPrompt, 700);
  if (aiRes?.text) {
    missedText = aiRes.text.trim();
  }

  if (!missedText || /^none\.?$/i.test(missedText)) {
    return { updatedMarkdown: notesMarkdown, addedCount: 0 };
  }

  const bullets = missedText
    .split(/\r?\n/)
    .filter((l) => /^[-*+•]\s+/.test(l.trim())).length;

  const section = `\n\n---\n\n## Missed Lecture Points (Auto-Added from Audio)\n${missedText}\n`;
  return {
    updatedMarkdown: `${notesMarkdown.trim()}${section}`,
    addedCount: Math.max(1, bullets),
  };
}

/**
 * Automatically inspects fenced code blocks in opened notes:
 * - Fixes syntax, indentation, missing headers/imports, or obvious logic mistakes.
 * - Adds `# Sample Input: ...` or `// Sample Input: ...` if the code reads stdin/input
 *   without sample inputs provided.
 */
export async function fixAndEnrichCodeInNotes(
  markdown: string,
  title?: string
): Promise<{ updatedMarkdown: string; fixedCount: number }> {
  const fenceRegex = /```([a-zA-Z0-9_+-]*)[ \t]*\r?\n([\s\S]*?)```/g;
  const blocks: Array<{
    fullMatch: string;
    lang: string;
    code: string;
    start: number;
    end: number;
  }> = [];

  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(markdown)) !== null) {
    const lang = (match[1] || '').trim();
    const code = match[2] || '';
    if (code.trim().length > 0 && blocks.length < 12) {
      blocks.push({
        fullMatch: match[0],
        lang,
        code,
        start: match.index,
        end: match.index + match[0].length,
      });
    }
  }

  if (blocks.length === 0) {
    return { updatedMarkdown: markdown, fixedCount: 0 };
  }

  const serializedBlocks = blocks
    .map(
      (b, idx) =>
        `[Block ${idx} | lang=${b.lang || 'text'}]\n${b.code.slice(0, 1500)}`
    )
    .join('\n\n---\n\n')
    .slice(0, 8500);

  const sysPrompt =
    'You are an expert GATE CS/Programming tutor. Inspect each code block from student notes. ' +
    '1) Fix any syntax errors, broken indentation, missing imports/headers (e.g. #include <stdio.h>), or obvious bugs. ' +
    '2) If the code reads input (input(), scanf, cin, Scanner, readline, etc.) and has no Sample Input/stdin comment, invent a clean, realistic sampleInput (separate multiple lines with " | ", e.g. "5 | 1 2 3 4 5"). ' +
    'Return ONLY a valid JSON array (no markdown fences) of objects: [{"index":0,"changed":true,"fixedCode":"...","sampleInput":"5 | 1 2 3 4 5"}]. ' +
    'Only include blocks where you fixed a mistake or added sampleInput. If all blocks are already valid and complete, return [].';

  const usrPrompt = `Note Title: "${title || 'Study Notes'}"\n\nCode Blocks:\n${serializedBlocks}`;

  const aiRes = await callFreeAi(sysPrompt, usrPrompt, 1800);
  if (!aiRes?.text) {
    return { updatedMarkdown: markdown, fixedCount: 0 };
  }

  let parsed: Array<{
    index?: number;
    changed?: boolean;
    fixedCode?: string;
    sampleInput?: string;
  }> = [];

  try {
    const raw = aiRes.text.trim();
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const candidate = JSON.parse(jsonMatch[0]);
      if (Array.isArray(candidate)) parsed = candidate;
    }
  } catch {
    return { updatedMarkdown: markdown, fixedCount: 0 };
  }

  if (parsed.length === 0) {
    return { updatedMarkdown: markdown, fixedCount: 0 };
  }

  const replacements = new Map<
    number,
    { fixedCode: string; sampleInput?: string }
  >();
  for (const item of parsed) {
    if (
      typeof item.index === 'number' &&
      item.index >= 0 &&
      item.index < blocks.length &&
      typeof item.fixedCode === 'string' &&
      item.fixedCode.trim().length > 0
    ) {
      replacements.set(item.index, {
        fixedCode: item.fixedCode.replace(/\r\n/g, '\n').trimEnd(),
        sampleInput:
          typeof item.sampleInput === 'string' ? item.sampleInput.trim() : undefined,
      });
    }
  }

  if (replacements.size === 0) {
    return { updatedMarkdown: markdown, fixedCount: 0 };
  }

  let out = '';
  let cursor = 0;
  let fixedCount = 0;

  blocks.forEach((b, idx) => {
    out += markdown.slice(cursor, b.start);
    const rep = replacements.get(idx);
    if (!rep) {
      out += b.fullMatch;
    } else {
      let nextCode = rep.fixedCode;
      const hasSampleComment = /(?:sample\s*input|stdin)\s*:/i.test(nextCode);
      if (rep.sampleInput && !hasSampleComment) {
        const lowerLang = b.lang.toLowerCase();
        const prefix =
          lowerLang === 'c' ||
          lowerLang === 'cpp' ||
          lowerLang === 'c++' ||
          lowerLang === 'java' ||
          lowerLang === 'js' ||
          lowerLang === 'javascript' ||
          lowerLang === 'ts' ||
          lowerLang === 'typescript'
            ? '//'
            : '#';
        nextCode = `${prefix} Sample Input: ${rep.sampleInput}\n${nextCode}`;
      }
      if (nextCode.trim() !== b.code.trim()) {
        fixedCount += 1;
      }
      out += `\`\`\`${b.lang}\n${nextCode}\n\`\`\``;
    }
    cursor = b.end;
  });

  out += markdown.slice(cursor);
  return {
    updatedMarkdown: fixedCount > 0 ? out : markdown,
    fixedCount,
  };
}

export interface AiPyqNoteMatch {
  id: string;
  matchedHeading: string;
}

/**
 * Uses AI to semantically map uploaded PYQ Bank items to the currently opened
 * notes & its specific section headings (no hardcoding).
 */
export async function matchPyqsToNotesWithAi(
  notesMarkdown: string,
  noteTitle: string,
  pyqBank: PyqBankItem[]
): Promise<AiPyqNoteMatch[]> {
  if (!notesMarkdown.trim() || pyqBank.length === 0) return [];

  const headings = notesMarkdown
    .split(/\r?\n/)
    .filter((l) => /^#{1,4}\s+/.test(l.trim()))
    .map((l) => l.replace(/^#+\s+/, '').replace(/[*`]/g, '').trim())
    .slice(0, 35);

  const compactBank = pyqBank.slice(0, 80).map((p) => ({
    id: p.id,
    year: p.year,
    topic: p.topic,
    q: p.question.slice(0, 110),
  }));

  const sysPrompt =
    'You are a GATE CS/DA exam mapper. Given a student note title, its headings/excerpt, and a JSON list of uploaded PYQs, ' +
    'return ONLY a JSON array (no markdown fences) of PYQs that are directly relevant to these notes: ' +
    '[{"id":"<pyq id>","matchedHeading":"<exact heading from note or empty string>"}]. ' +
    'Return at most 15 most relevant matches, or [] if none match.';

  const usrPrompt = `Note Title: "${noteTitle}"\nHeadings: ${JSON.stringify(
    headings
  )}\nNote Excerpt:\n${notesMarkdown.slice(0, 3200)}\n\nUploaded PYQ Bank:\n${JSON.stringify(
    compactBank
  )}`;

  const aiRes = await callFreeAi(sysPrompt, usrPrompt, 900);
  if (!aiRes?.text) return [];
  try {
    const raw = aiRes.text.trim();
    const m = raw.match(/\[[\s\S]*\]/);
    if (!m) return [];
    const arr = JSON.parse(m[0]);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x) => x && typeof x.id === 'string')
      .map((x) => ({
        id: String(x.id),
        matchedHeading: typeof x.matchedHeading === 'string' ? x.matchedHeading.trim() : '',
      }));
  } catch {
    return [];
  }
}
