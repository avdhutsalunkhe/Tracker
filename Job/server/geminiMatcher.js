async function callGemini(prompt) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing in Job/.env');
  }

  if (apiKey.startsWith('AQ.')) {
    for (const model of ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemma-4-31b-it']) {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/interactions?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, input: prompt }),
        }
      );
      if (resp.ok) {
        const json = await resp.json();
        const steps = Array.isArray(json?.steps) ? json.steps : [];
        const modelStep = [...steps].reverse().find((s) => s?.type === 'model_output');
        const text = modelStep?.content?.[0]?.text?.trim();
        if (text) return text;
      }
    }
  }

  for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest']) {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.25 },
        }),
      }
    );
    if (resp.ok) {
      const json = await resp.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) return text;
    }
  }

  throw new Error('Gemini API request failed or quota exceeded.');
}

export async function matchJobsWithResume(channelBatches, resumeMd) {
  const rawInput = channelBatches
    .map((b) => `### Channel: ${b.channel}\n${b.messages.join('\n---\n')}`)
    .join('\n\n');

  if (!rawInput.trim()) return [];

  const prompt = `You are an expert technical recruiter & job filter.
Analyze the WhatsApp Channel job posts below and compare each job opportunity against the candidate's Markdown resume.
Ignore spam, ads, or non-job chatter.

Candidate Resume (.md):
${resumeMd}

WhatsApp Channel Messages:
${rawInput}

Return a STRICT JSON array (no markdown fences) of matched jobs sorted by matchScore descending:
[
  {
    "company": "Company Name",
    "role": "Job / Internship Role",
    "channel": "Source Channel Name",
    "batch": "e.g. 2026 / 2027 / Freshers",
    "ctc": "e.g. 12 LPA or Stipend",
    "location": "Remote / City",
    "applyLink": "URL if present or empty string",
    "matchScore": 85,
    "eligible": true,
    "summary": "1-2 line summary tailored to the candidate's resume",
    "matchedSkills": ["Python", "React"],
    "missingSkills": ["Docker"]
  }
]`;

  const raw = await callGemini(prompt);
  const cleaned = raw.replace(/```json|```/g, '').trim();
  const parsed = JSON.parse(cleaned);
  const now = new Date().toISOString();
  return (Array.isArray(parsed) ? parsed : []).map((j) => ({
    id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...j,
    collectedAt: now,
  }));
}
