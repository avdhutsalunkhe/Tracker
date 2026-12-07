export interface SummaryResult {
  summary: string;
  source: 'openrouter' | 'pollinations' | 'local';
}

const SYSTEM_PROMPT =
  'You are a concise study assistant. Summarize the given notes into a high-yield Short Revision Cheat Sheet in clean Markdown with 3 compact sections:\n' +
  '### 1. Core Idea (2-3 lines)\n' +
  '### 2. Key Points, Rules & Formulas (concise bullets)\n' +
  '### 3. Quick Exam / Recall Traps (2-4 bullets)\n' +
  'Keep it scannable, accurate, and under 250 words.';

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

  // 1. Try user's OpenRouter free-tier key if configured in AI Hub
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
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: userPrompt },
            ],
            temperature: 0.3,
            max_tokens: 600,
          }),
        },
        18000
      );
      if (resp.ok) {
        const json = await resp.json();
        const text = json?.choices?.[0]?.message?.content?.trim();
        if (text) return { summary: text, source: 'openrouter' };
      }
    }
  } catch {
    // fall through to Pollinations free API
  }

  // 2. Try zero-key free Pollinations Text API
  try {
    const resp = await fetchWithTimeout(
      'https://text.pollinations.ai/',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
          model: 'openai',
        }),
      },
      22000
    );
    if (resp.ok) {
      const text = (await resp.text()).trim();
      if (text && !text.toLowerCase().startsWith('<!doctype') && text.length > 30) {
        return { summary: text, source: 'pollinations' };
      }
    }
  } catch {
    // fall through to local extractive fallback
  }

  // 3. Instant local extractive fallback
  return {
    summary: buildLocalRevisionSummary(markdown, title),
    source: 'local',
  };
}
