/**
 * Converts Markdown + GATE CS/DA technical notation into natural, human-sounding spoken text
 * with real breathing pauses and selects the most natural English voice available.
 */

export function pickBestEnglishVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  const enVoices = voices.filter((v) => /^en/i.test(v.lang));
  const pool = enVoices.length > 0 ? enVoices : voices;

  const preferred =
    pool.find((v) => /Natural|Neural|Online/i.test(v.name) && /en-(IN|US|GB)/i.test(v.lang)) ||
    pool.find((v) => /Google/i.test(v.name) && /en-(IN|US|GB)/i.test(v.lang)) ||
    pool.find((v) => /Natural|Neural|Google|Samantha|Daniel|Rishi|Neerja/i.test(v.name)) ||
    pool.find((v) => /en-(IN|US|GB)/i.test(v.lang)) ||
    pool[0];

  return preferred || null;
}

export function humanizeTechnicalSpeech(raw: string): string {
  let t = raw;

  // Remove markdown table separator lines & turn table rows into natural phrases
  t = t.replace(/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*$/gm, '');
  t = t.replace(/^\s*\|(.+)\|\s*$/gm, (_m, row) => {
    const cells = String(row)
      .split('|')
      .map((c) => c.trim())
      .filter(Boolean);
    if (cells.length === 0) return '';
    return cells.join(', ') + '. ';
  });

  // Skip code blocks or read short summary instead of raw syntax
  t = t.replace(/```[\w-]*\n([\s\S]*?)```/g, '. See the code snippet on screen. ');
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  t = t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

  // Clean LaTeX wrappers \( ... \), \[ ... \], $$ ... $$, $ ... $
  t = t.replace(/\\\(|\\\)|\\\[|\\\]/g, ' ');
  t = t.replace(/\$\$([\s\S]*?)\$\$/g, '$1');
  t = t.replace(/\$([^$]+)\$/g, '$1');
  t = t.replace(/\\displaystyle|\\textstyle|\\left|\\right/g, ' ');
  t = t.replace(/\\text\{([^}]+)\}/g, '$1');
  t = t.replace(/\\binom\{([^}]+)\}\{([^}]+)\}/g, '$1 choose $2');
  t = t.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 over $2');
  t = t.replace(/\\sqrt\{([^}]+)\}/g, 'square root of $1');
  t = t.replace(/\\#|\\;|\\,|\\!|\\:/g, ' ');
  t = t.replace(/\\implies/g, ' implies ');
  t = t.replace(/\\iff/g, ' if and only if ');
  t = t.replace(/\\leq/g, ' less than or equal to ');
  t = t.replace(/\\geq/g, ' greater than or equal to ');
  t = t.replace(/\\neq/g, ' not equal to ');
  t = t.replace(/\\approx/g, ' approximately ');
  t = t.replace(/\\times/g, ' times ');
  t = t.replace(/\\cdot/g, ' dot ');
  t = t.replace(/\\log/g, ' log ');
  t = t.replace(/\\Theta/g, ' Theta ');
  t = t.replace(/\\Omega/g, ' Omega ');
  t = t.replace(/\\alpha/g, ' alpha ');
  t = t.replace(/\\beta/g, ' beta ');
  t = t.replace(/\\lambda/g, ' lambda ');
  t = t.replace(/\\sum/g, ' sum of ');

  // Big-O & Complexity notation
  t = t.replace(/\bO\(\s*1\s*\)/g, 'constant time, order of 1');
  t = t.replace(/\bO\(\s*n\s*\\?\s*log\s*n\s*\)/gi, 'order of n log n');
  t = t.replace(/\bO\(\s*log\s*n\s*\)/gi, 'logarithmic time, order of log n');
  t = t.replace(/\bO\(\s*n\^2\s*\)/gi, 'quadratic time, order of n squared');
  t = t.replace(/\bO\(\s*n\^3\s*\)/gi, 'cubic time, order of n cubed');
  t = t.replace(/\bO\(\s*2\^n\s*\)/gi, 'exponential time, order of 2 to the power n');
  t = t.replace(/\bO\(([^)]+)\)/g, 'order of $1');

  // Programming & Math operators
  t = t.replace(/\*\*kwargs/g, 'double star kwargs');
  t = t.replace(/\*args/g, 'star args');
  t = t.replace(/->|→/g, ' maps to ');
  t = t.replace(/=>|⇒/g, ' implies ');
  t = t.replace(/!=/g, ' not equal to ');
  t = t.replace(/==/g, ' equals ');
  t = t.replace(/>=/g, ' greater than or equal to ');
  t = t.replace(/<=/g, ' less than or equal to ');
  t = t.replace(/\^2\b/g, ' squared');
  t = t.replace(/\^3\b/g, ' cubed');
  t = t.replace(/\^([a-zA-Z0-9]+)/g, ' to the power $1');

  // Skip tedious number-sequence examples like "C_3=5, C_4=14, C_5=42..."
  t = t.replace(/\b[A-Z]_\d+\s*=\s*\d+(?:\s*,\s*[A-Z]_\d+\s*=\s*\d+)+/g, '');
  t = t.replace(/([A-Za-z])_([a-zA-Z0-9]+)/g, '$1 sub $2');

  // Natural pronunciation for GATE CS/DA acronyms
  const acronyms: Array<[RegExp, string]> = [
    [/\bPYQs?\b/g, 'previous year questions'],
    [/\bMCQs?\b/g, 'multiple choice questions'],
    [/\bMSQs?\b/g, 'multiple select questions'],
    [/\bNAT\b/g, 'numerical answer type'],
    [/\bBFS\b/g, 'B F S'],
    [/\bDFS\b/g, 'D F S'],
    [/\bDBMS\b/g, 'D B M S'],
    [/\bSQL\b/g, 'S Q L'],
    [/\bFIFO\b/g, 'first in first out'],
    [/\bLIFO\b/g, 'last in first out'],
    [/\bLRU\b/g, 'least recently used'],
    [/\bCPU\b/g, 'C P U'],
    [/\bOS\b/g, 'operating system'],
    [/\bTCP\b/g, 'T C P'],
    [/\bUDP\b/g, 'U D P'],
    [/\bDFA\b/g, 'D F A'],
    [/\bNFA\b/g, 'N F A'],
    [/\bDAG\b/g, 'directed acyclic graph'],
    [/\bDP\b/g, 'dynamic programming'],
    [/\bBST\b/g, 'binary search tree'],
    [/\bAVL\b/g, 'A V L'],
    [/\bOOP\b/g, 'object oriented programming'],
    [/\bLEGB\b/g, 'L E G B'],
    [/\bvs\.?\b/gi, 'versus'],
    [/\be\.g\./gi, 'for example'],
    [/\bi\.e\./gi, 'that is'],
    [/\betc\./gi, 'and so on'],
  ];
  for (const [pattern, spoken] of acronyms) {
    t = t.replace(pattern, spoken);
  }

  // Add natural periods at headings & bullets so the voice pauses between points
  t = t.replace(/^#{1,6}\s+(.+)$/gm, '$1. ');
  t = t.replace(/^\s*[-*+•]\s+/gm, '. ');
  t = t.replace(/^\s*\d+\.\s+/gm, '. ');
  t = t.replace(/[*`_~#>|{}=\\]/g, ' ');
  t = t.replace(/\s*\.\s*\./g, '.');
  t = t.replace(/\s+/g, ' ').trim();

  return t;
}

export function splitIntoSpeechChunks(spokenText: string): string[] {
  const sentences = spokenText.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 2);
  const chunks: string[] = [];
  let buf = '';
  for (const s of sentences) {
    if (buf && buf.length + s.length > 180) {
      chunks.push(buf.trim());
      buf = s;
    } else {
      buf += (buf ? ' ' : '') + s;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks.length > 0 ? chunks : [spokenText];
}

/**
 * Speaks chunks sequentially with genuine 320ms silent pauses between sentences
 * so the voice sounds calm, spaced, and human instead of rushed/robotic.
 */
export function speakChunksWithPauses(
  chunks: string[],
  opts: {
    rate?: number;
    pauseMs?: number;
    onDone?: () => void;
    shouldStop?: () => boolean;
  }
): () => void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    opts.onDone?.();
    return () => {};
  }
  window.speechSynthesis.cancel();
  const voice = pickBestEnglishVoice();
  const rate = opts.rate ?? 0.98;
  const pauseMs = opts.pauseMs ?? 320;
  let cancelled = false;
  let timerId: number | null = null;
  let idx = 0;

  const stop = () => {
    cancelled = true;
    if (timerId !== null) window.clearTimeout(timerId);
    window.speechSynthesis.cancel();
  };

  const next = () => {
    if (cancelled || opts.shouldStop?.()) return;
    if (idx >= chunks.length) {
      opts.onDone?.();
      return;
    }
    const utter = new SpeechSynthesisUtterance(chunks[idx++]);
    if (voice) utter.voice = voice;
    utter.rate = rate;
    utter.pitch = 1.0;
    utter.onend = () => {
      if (cancelled || opts.shouldStop?.()) return;
      timerId = window.setTimeout(next, pauseMs);
    };
    utter.onerror = () => {
      if (!cancelled) opts.onDone?.();
    };
    window.speechSynthesis.speak(utter);
  };

  next();
  return stop;
}
