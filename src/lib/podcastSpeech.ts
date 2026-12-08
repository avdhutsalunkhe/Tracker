/**
 * Converts Markdown + GATE CS/DA technical notation into natural, human-sounding spoken text
 * and selects the most natural English voice available in the browser.
 */

export function pickBestEnglishVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  const enVoices = voices.filter((v) => /^en/i.test(v.lang));
  const pool = enVoices.length > 0 ? enVoices : voices;

  // Prefer natural / neural / Google cloud voices over robotic local SAPI voices
  const preferred =
    pool.find((v) => /Natural|Neural|Online/i.test(v.name) && /en-(US|IN|GB)/i.test(v.lang)) ||
    pool.find((v) => /Google/i.test(v.name) && /en-(US|IN|GB)/i.test(v.lang)) ||
    pool.find((v) => /Natural|Neural|Google|Samantha|Daniel|Rishi|Neerja/i.test(v.name)) ||
    pool.find((v) => /en-(IN|US|GB)/i.test(v.lang)) ||
    pool[0];

  return preferred || null;
}

export function humanizeTechnicalSpeech(raw: string): string {
  let t = raw;

  // Remove code fence markers & markdown formatting while keeping spoken structure
  t = t.replace(/```[\w-]*\n([\s\S]*?)```/g, (_m, code) => {
    return `. Code example: ${String(code).replace(/\s+/g, ' ').slice(0, 220)}. `;
  });
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, ''); // skip embedded images
  t = t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'); // keep link label only

  // LaTeX / Math cleanup
  t = t.replace(/\$\$([\s\S]*?)\$\$/g, '$1');
  t = t.replace(/\$([^$]+)\$/g, '$1');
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
  t = t.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 divided by $2');
  t = t.replace(/\\sqrt\{([^}]+)\}/g, 'square root of $1');

  // Big-O & Complexity notation
  t = t.replace(/\bO\(\s*1\s*\)/g, 'constant time, order of 1');
  t = t.replace(/\bO\(\s*n\s*\\?\s*log\s*n\s*\)/gi, 'order of n log n');
  t = t.replace(/\bO\(\s*log\s*n\s*\)/gi, 'logarithmic time, order of log n');
  t = t.replace(/\bO\(\s*n\^2\s*\)/gi, 'quadratic time, order of n squared');
  t = t.replace(/\bO\(\s*n\^3\s*\)/gi, 'cubic time, order of n cubed');
  t = t.replace(/\bO\(\s*2\^n\s*\)/gi, 'exponential time, order of 2 to the power n');
  t = t.replace(/\bO\(([^)]+)\)/g, 'order of $1');

  // Programming & Python / Math operators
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

  // GATE CS/DA Acronyms & Technical Terms (clean natural pronunciation)
  const acronyms: Array<[RegExp, string]> = [
    [/\bPYQs?\b/g, 'previous year questions'],
    [/\bMCQs?\b/g, 'multiple choice questions'],
    [/\bMSQs?\b/g, 'multiple select questions'],
    [/\bNAT\b/g, 'numerical answer type'],
    [/\bBFS\b/g, 'B F S'],
    [/\bDFS\b/g, 'D F S'],
    [/\bDBMS\b/g, 'D B M S'],
    [/\bSQL\b/g, 'S Q L'],
    [/\bACID\b/g, 'acid properties'],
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

  // Convert bullet points / headings into natural spoken pauses
  t = t.replace(/^#{1,6}\s+(.+)$/gm, '$1. ');
  t = t.replace(/^\s*[-*+]\s+/gm, ' ');
  t = t.replace(/^\s*\d+\.\s+/gm, ' ');
  t = t.replace(/[*`_~#>|]/g, ' ');
  t = t.replace(/\s+/g, ' ').trim();

  return t;
}

/**
 * Splits spoken text into ~180-char sentence chunks so Chrome/Android TTS
 * never drops long sections and pauses naturally between sentences.
 */
export function splitIntoSpeechChunks(spokenText: string): string[] {
  const sentences = spokenText.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);
  const chunks: string[] = [];
  let buf = '';
  for (const s of sentences) {
    if (buf && buf.length + s.length > 220) {
      chunks.push(buf.trim());
      buf = s;
    } else {
      buf += (buf ? ' ' : '') + s;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks.length > 0 ? chunks : [spokenText];
}
