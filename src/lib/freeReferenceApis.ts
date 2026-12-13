import { apiUrl } from './apiBase';

export interface OpenLibraryBookResult {
  key: string;
  title: string;
  authors: string[];
  firstPublishYear?: number;
  isbn?: string;
  coverUrl?: string;
  editionCount?: number;
  iaId?: string;
  hasFulltext?: boolean;
  openLibraryUrl: string;
}

export interface DictionaryDefinition {
  definition: string;
  example?: string;
}

export interface DictionaryMeaning {
  partOfSpeech: string;
  definitions: DictionaryDefinition[];
  synonyms: string[];
}

export interface DictionaryResult {
  word: string;
  phonetic?: string;
  audioUrl?: string;
  meanings: DictionaryMeaning[];
}

export interface DuckDuckGoRelatedTopic {
  text: string;
  firstUrl: string;
}

export interface DuckDuckGoInstantResult {
  heading: string;
  abstractText: string;
  abstractSource: string;
  abstractUrl: string;
  imageUrl?: string;
  relatedTopics: DuckDuckGoRelatedTopic[];
}

/**
 * Open Library API (REST):
 * https://openlibrary.org/search.json?q=...
 */
export async function searchOpenLibraryBooks(
  query: string,
  limit = 10
): Promise<OpenLibraryBookResult[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open Library error (${res.status})`);
  const data = await res.json();
  const docs = Array.isArray(data?.docs) ? data.docs : [];
  return docs.map((d: any) => {
    const coverId = typeof d.cover_i === 'number' ? d.cover_i : null;
    const key = typeof d.key === 'string' ? d.key : '';
    const isbns = Array.isArray(d.isbn) ? d.isbn : [];
    const iaList = Array.isArray(d.ia) ? d.ia : [];
    const iaId = iaList[0] ? String(iaList[0]) : undefined;
    return {
      key: key || d.title || Math.random().toString(36).slice(2),
      title: String(d.title || 'Untitled'),
      authors: Array.isArray(d.author_name) ? d.author_name.slice(0, 3).map(String) : [],
      firstPublishYear: typeof d.first_publish_year === 'number' ? d.first_publish_year : undefined,
      isbn: isbns[0] ? String(isbns[0]) : undefined,
      coverUrl: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : undefined,
      editionCount: typeof d.edition_count === 'number' ? d.edition_count : undefined,
      iaId,
      hasFulltext: Boolean(d.has_fulltext || iaId),
      openLibraryUrl: key ? `https://openlibrary.org${key}` : `https://openlibrary.org/search?q=${encodeURIComponent(q)}`,
    };
  });
}

/**
 * Fetches full text (from Internet Archive `_djvu.txt` when public) or Open Library
 * work metadata/TOC/description and formats it as Markdown for BookReaderPage (`/reader`).
 */
export async function fetchOpenLibraryBookMarkdown(
  book: OpenLibraryBookResult
): Promise<{ markdown: string; isFullText: boolean }> {
  const header = [
    `# ${book.title}`,
    book.authors.length > 0 ? `**Authors:** ${book.authors.join(', ')}` : '',
    book.firstPublishYear ? `**First Published:** ${book.firstPublishYear}` : '',
    book.isbn ? `**ISBN:** \`${book.isbn}\`` : '',
    `> Source: [Open Library](${book.openLibraryUrl})${
      book.iaId ? ` · [Internet Archive](https://archive.org/details/${book.iaId})` : ''
    }`,
    '',
    '---',
    '',
  ]
    .filter(Boolean)
    .join('\n');

  // 1. Try fetching public full text from Internet Archive metadata
  if (book.iaId) {
    try {
      const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(book.iaId)}`);
      if (metaRes.ok) {
        const meta = await metaRes.json();
        const files: Array<{ name?: string; format?: string }> = Array.isArray(meta?.files)
          ? meta.files
          : [];
        const txtFile =
          files.find((f) => typeof f.name === 'string' && f.name.endsWith('_djvu.txt')) ||
          files.find((f) => typeof f.name === 'string' && f.name.endsWith('.txt'));

        if (txtFile?.name) {
          const txtRes = await fetch(
            `https://archive.org/download/${encodeURIComponent(book.iaId)}/${encodeURIComponent(
              txtFile.name
            )}`
          );
          if (txtRes.ok) {
            const rawText = await txtRes.text();
            if (rawText && rawText.trim().length > 200) {
              const cleaned = rawText
                .replace(/\r\n/g, '\n')
                .replace(/\f+/g, '\n\n---\n\n')
                .replace(/\n{3,}/g, '\n\n')
                .slice(0, 140_000);
              return {
                markdown: `${header}${cleaned}`,
                isFullText: true,
              };
            }
          }
        }
      }
    } catch {
      // fall through to Open Library Work metadata
    }
  }

  // 2. Fallback: fetch Open Library Work details (description, subjects, excerpts)
  let workBody = '';
  if (book.key && book.key.startsWith('/works/')) {
    try {
      const workRes = await fetch(`https://openlibrary.org${book.key}.json`);
      if (workRes.ok) {
        const work = await workRes.json();
        const desc =
          typeof work?.description === 'string'
            ? work.description
            : typeof work?.description?.value === 'string'
            ? work.description.value
            : '';
        const subjects: string[] = Array.isArray(work?.subjects)
          ? work.subjects.slice(0, 15).map(String)
          : [];

        const parts: string[] = [];
        if (desc.trim()) {
          parts.push(`## Overview\n\n${desc.trim()}`);
        }
        if (subjects.length > 0) {
          parts.push(`## Key Topics Covered\n\n${subjects.map((s) => `- ${s}`).join('\n')}`);
        }
        if (book.iaId) {
          parts.push(
            `## Full Book Access\n\nThis title is a borrow/protected edition on Internet Archive, so raw `.concat(
              `text extraction is restricted by copyright. You can still read the scanned pages directly on `
            ).concat(`[Internet Archive](https://archive.org/details/${book.iaId}) or use **AI Short Summary / Quiz** in this reader!`)
          );
        }
        workBody = parts.join('\n\n');
      }
    } catch {
      // ignore
    }
  }

  return {
    markdown:
      header +
      (workBody ||
        `## Book Notes\n\nOpen this book on [Open Library](${book.openLibraryUrl}) to read or borrow it.`),
    isFullText: false,
  };
}

/**
 * Free Dictionary API (REST):
 * https://api.dictionaryapi.dev/api/v2/entries/en/...
 */
export async function lookupDictionaryWord(word: string): Promise<DictionaryResult | null> {
  const clean = word.trim().split(/\s+/)[0]?.replace(/[^a-zA-Z-]/g, '');
  if (!clean) return null;
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean.toLowerCase())}`;
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Dictionary API error (${res.status})`);
  const data = await res.json();
  const entry = Array.isArray(data) ? data[0] : null;
  if (!entry) return null;

  const phonetics = Array.isArray(entry.phonetics) ? entry.phonetics : [];
  const audioItem = phonetics.find((p: any) => typeof p?.audio === 'string' && p.audio.trim());
  const phoneticText =
    entry.phonetic ||
    phonetics.find((p: any) => typeof p?.text === 'string' && p.text.trim())?.text;

  const meanings: DictionaryMeaning[] = (Array.isArray(entry.meanings) ? entry.meanings : []).map(
    (m: any) => ({
      partOfSpeech: String(m.partOfSpeech || ''),
      definitions: (Array.isArray(m.definitions) ? m.definitions : []).slice(0, 4).map((d: any) => ({
        definition: String(d.definition || ''),
        example: typeof d.example === 'string' ? d.example : undefined,
      })),
      synonyms: Array.isArray(m.synonyms) ? m.synonyms.slice(0, 8).map(String) : [],
    })
  );

  return {
    word: String(entry.word || clean),
    phonetic: phoneticText ? String(phoneticText) : undefined,
    audioUrl: audioItem?.audio ? String(audioItem.audio) : undefined,
    meanings,
  };
}

/**
 * DuckDuckGo Instant Answer API (REST):
 * https://api.duckduckgo.com/?q=...&format=json&no_html=1&skip_disambig=1
 */
export async function lookupDuckDuckGoInstant(
  query: string
): Promise<DuckDuckGoInstantResult | null> {
  const q = query.trim();
  if (!q) return null;
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`DuckDuckGo API error (${res.status})`);
  const data = await res.json();

  const relatedTopics: DuckDuckGoRelatedTopic[] = [];
  const rawTopics = Array.isArray(data?.RelatedTopics) ? data.RelatedTopics : [];
  for (const item of rawTopics) {
    if (item?.Text && item?.FirstURL) {
      relatedTopics.push({ text: String(item.Text), firstUrl: String(item.FirstURL) });
    } else if (Array.isArray(item?.Topics)) {
      for (const sub of item.Topics) {
        if (sub?.Text && sub?.FirstURL) {
          relatedTopics.push({ text: String(sub.Text), firstUrl: String(sub.FirstURL) });
        }
      }
    }
    if (relatedTopics.length >= 6) break;
  }

  const abstractText = String(data?.AbstractText || data?.Definition || '').trim();
  const heading = String(data?.Heading || q).trim();
  if (!abstractText && relatedTopics.length === 0) return null;

  const rawImage = typeof data?.Image === 'string' && data.Image.trim() ? data.Image.trim() : '';
  const imageUrl = rawImage
    ? rawImage.startsWith('http')
      ? rawImage
      : `https://duckduckgo.com${rawImage}`
    : undefined;

  return {
    heading,
    abstractText,
    abstractSource: String(data?.AbstractSource || data?.DefinitionSource || 'DuckDuckGo'),
    abstractUrl: String(data?.AbstractURL || data?.DefinitionURL || `https://duckduckgo.com/?q=${encodeURIComponent(q)}`),
    imageUrl,
    relatedTopics,
  };
}

// ─── OpenAlex API (REST) ────────────────────────────────────────────────────
export interface OpenAlexWorkResult {
  id: string;
  title: string;
  authors: string[];
  publicationYear?: number;
  citedByCount: number;
  venue?: string;
  abstract?: string;
  url: string;
}

function reconstructOpenAlexAbstract(inv?: Record<string, number[]>): string | undefined {
  if (!inv || typeof inv !== 'object') return undefined;
  const words: string[] = [];
  for (const [word, positions] of Object.entries(inv)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      words[pos] = word;
    }
  }
  const joined = words.filter(Boolean).join(' ').trim();
  return joined ? joined.slice(0, 420) : undefined;
}

/**
 * OpenAlex API (REST):
 * https://api.openalex.org/works?search=...
 */
export async function searchOpenAlexWorks(
  query: string,
  limit = 10
): Promise<OpenAlexWorkResult[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=${limit}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OpenAlex API error (${res.status})`);
  const data = await res.json();
  const results = Array.isArray(data?.results) ? data.results : [];
  return results.map((w: any) => {
    const authors = Array.isArray(w.authorships)
      ? w.authorships
          .slice(0, 3)
          .map((a: any) => a?.author?.display_name)
          .filter(Boolean)
          .map(String)
      : [];
    const oaUrl =
      w?.open_access?.oa_url ||
      w?.primary_location?.landing_page_url ||
      w?.doi ||
      w?.id ||
      `https://openalex.org/works?search=${encodeURIComponent(q)}`;
    return {
      id: String(w.id || Math.random().toString(36).slice(2)),
      title: String(w.display_name || w.title || 'Untitled Paper'),
      authors,
      publicationYear: typeof w.publication_year === 'number' ? w.publication_year : undefined,
      citedByCount: typeof w.cited_by_count === 'number' ? w.cited_by_count : 0,
      venue: w?.primary_location?.source?.display_name
        ? String(w.primary_location.source.display_name)
        : undefined,
      abstract: reconstructOpenAlexAbstract(w.abstract_inverted_index),
      url: String(oaUrl),
    };
  });
}

// ─── Open Trivia DB API (REST) ──────────────────────────────────────────────
function decodeHtmlEntities(str: string): string {
  if (typeof document !== 'undefined') {
    const txt = document.createElement('textarea');
    txt.innerHTML = str;
    return txt.value;
  }
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

export interface FreeQuizQuestionItem {
  id: string;
  number: number;
  type: 'MCQ';
  marks: 1 | 2;
  subject: string;
  prompt: string;
  options: { key: string; text: string }[];
  correctAnswer: string;
  explanation?: string;
}

/**
 * Open Trivia DB API (REST):
 * https://opentdb.com/api.php?amount=10&category=18
 */
export async function fetchOpenTriviaQuestions(
  category: 18 | 19 = 18,
  amount = 10
): Promise<FreeQuizQuestionItem[]> {
  const url = `https://opentdb.com/api.php?amount=${amount}&category=${category}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open Trivia DB error (${res.status})`);
  const data = await res.json();
  const rows = Array.isArray(data?.results) ? data.results : [];
  return rows.map((r: any, idx: number) => {
    const correctText = decodeHtmlEntities(String(r.correct_answer || ''));
    const incorrect = Array.isArray(r.incorrect_answers)
      ? r.incorrect_answers.map((x: any) => decodeHtmlEntities(String(x)))
      : [];
    const all = [correctText, ...incorrect].sort((a, b) => a.localeCompare(b));
    const keys = ['A', 'B', 'C', 'D'];
    const options = all.slice(0, 4).map((text, i) => ({
      key: keys[i] || String.fromCharCode(65 + i),
      text,
    }));
    const correctKey = options.find((o) => o.text === correctText)?.key || 'A';
    return {
      id: `opentdb-${category}-${idx + 1}-${Date.now()}`,
      number: idx + 1,
      type: 'MCQ',
      marks: 1,
      subject: decodeHtmlEntities(String(r.category || (category === 18 ? 'Computer Science' : 'Mathematics'))),
      prompt: decodeHtmlEntities(String(r.question || '')),
      options,
      correctAnswer: correctKey,
      explanation: `Difficulty: ${String(r.difficulty || 'medium').toUpperCase()} · Correct Answer: (${correctKey}) ${correctText}`,
    };
  });
}

// ─── Hugging Face Open Exam & Math Datasets API (REST) ──────────────────────
export type MmluConfig =
  | 'college_computer_science'
  | 'college_mathematics'
  | 'machine_learning'
  | 'abstract_algebra'
  | 'electrical_engineering';

/**
 * Hugging Face Datasets Server API (REST):
 * https://datasets-server.huggingface.co/rows?dataset=cais/mmlu&config=college_computer_science&split=test&offset=0&length=10
 */
export async function fetchHuggingFaceMmluQuestions(
  config: MmluConfig = 'college_computer_science',
  length = 10,
  offset = 0
): Promise<FreeQuizQuestionItem[]> {
  const url = `https://datasets-server.huggingface.co/rows?dataset=cais/mmlu&config=${encodeURIComponent(
    config
  )}&split=test&offset=${offset}&length=${length}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Hugging Face Datasets error (${res.status})`);
  const data = await res.json();
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  const keys = ['A', 'B', 'C', 'D'];
  return rows.map((entry: any, idx: number) => {
    const row = entry?.row || {};
    const choices: string[] = Array.isArray(row.choices) ? row.choices.map(String) : [];
    const ansIdx = typeof row.answer === 'number' ? row.answer : 0;
    const correctKey = keys[ansIdx] || 'A';
    return {
      id: `hf-mmlu-${config}-${offset + idx + 1}`,
      number: idx + 1,
      type: 'MCQ',
      marks: 2,
      subject: config.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      prompt: String(row.question || ''),
      options: choices.slice(0, 4).map((text, i) => ({
        key: keys[i] || String.fromCharCode(65 + i),
        text,
      })),
      correctAnswer: correctKey,
      explanation: `MMLU (${config}) · Correct Option: (${correctKey}) ${choices[ansIdx] || ''}`,
    };
  });
}

// ─── MFAPI.in Indian Mutual Funds API (REST) ────────────────────────────────
export interface MutualFundSearchItem {
  schemeCode: number;
  schemeName: string;
}

export interface MutualFundNavPoint {
  date: string;
  nav: number;
}

export interface MutualFundDetails {
  schemeCode: number;
  schemeName: string;
  fundHouse: string;
  schemeCategory: string;
  schemeType: string;
  latestNav: number;
  latestDate: string;
  dayChangePct: number | null;
  monthChangePct: number | null;
  yearChangePct: number | null;
  history: MutualFundNavPoint[];
}

export async function searchMutualFunds(query: string): Promise<MutualFundSearchItem[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await fetch(apiUrl(`/api/mf-nav?q=${encodeURIComponent(q)}`));
  if (!res.ok) throw new Error(`MFAPI search error (${res.status})`);
  const data = await res.json();
  return Array.isArray(data)
    ? data.slice(0, 20).map((item: any) => ({
        schemeCode: Number(item.schemeCode),
        schemeName: String(item.schemeName || ''),
      }))
    : [];
}

/**
 * MFAPI.in (REST via /api/mf-nav proxy to avoid browser CORS):
 * https://api.mfapi.in/mf/119551
 */
export async function fetchMutualFundNav(schemeCode: string | number): Promise<MutualFundDetails> {
  const res = await fetch(apiUrl(`/api/mf-nav?code=${encodeURIComponent(String(schemeCode).trim())}`));
  if (!res.ok) throw new Error(`MFAPI error (${res.status})`);
  const json = await res.json();
  const meta = json?.meta || {};
  const rawData = Array.isArray(json?.data) ? json.data : [];
  if (rawData.length === 0) {
    throw new Error('No NAV history found for this scheme code.');
  }

  const parsed: MutualFundNavPoint[] = rawData
    .slice(0, 365)
    .map((pt: any) => ({
      date: String(pt.date || ''),
      nav: Number(pt.nav),
    }))
    .filter((pt: MutualFundNavPoint) => !Number.isNaN(pt.nav));

  const latest = parsed[0];
  const prevDay = parsed[1];
  const monthAgo = parsed[Math.min(21, parsed.length - 1)];
  const yearAgo = parsed[Math.min(250, parsed.length - 1)];

  const pct = (base?: MutualFundNavPoint) =>
    base && base.nav > 0 ? Number((((latest.nav - base.nav) / base.nav) * 100).toFixed(2)) : null;

  return {
    schemeCode: Number(meta.scheme_code || schemeCode),
    schemeName: String(meta.scheme_name || `Scheme #${schemeCode}`),
    fundHouse: String(meta.fund_house || 'N/A'),
    schemeCategory: String(meta.scheme_category || 'N/A'),
    schemeType: String(meta.scheme_type || 'N/A'),
    latestNav: latest.nav,
    latestDate: latest.date,
    dayChangePct: prevDay ? pct(prevDay) : null,
    monthChangePct: parsed.length > 15 ? pct(monthAgo) : null,
    yearChangePct: parsed.length > 180 ? pct(yearAgo) : null,
    history: parsed.slice(0, 60).reverse(),
  };
}

// ─── Wikibooks & Gutendex (100% Free Full-Text Books Worldwide / India) ──────
export interface FreeFullBookResult {
  id: string;
  source: 'wikibooks' | 'gutendex';
  title: string;
  subtitle: string;
  authors: string[];
  coverUrl?: string;
  textUrl?: string;
  webUrl: string;
  pageId?: number;
}

/**
 * Wikibooks Open Textbooks API (REST, CORS-friendly, works worldwide incl. India):
 * https://en.wikibooks.org/w/api.php?action=query&list=search&srsearch=...&format=json&origin=*
 */
export async function searchWikibooks(query: string, limit = 12): Promise<FreeFullBookResult[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `https://en.wikibooks.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    q
  )}&srlimit=${limit}&format=json&origin=*`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Wikibooks API error (${res.status})`);
  const data = await res.json();
  const list = Array.isArray(data?.query?.search) ? data.query.search : [];
  return list.map((item: any) => {
    const title = String(item.title || 'Wikibook');
    const snippet = String(item.snippet || '').replace(/<[^>]+>/g, '');
    return {
      id: `wb-${item.pageid}`,
      source: 'wikibooks',
      title,
      subtitle: snippet || 'Open-access Wikibooks textbook',
      authors: ['Wikibooks Contributors'],
      pageId: Number(item.pageid),
      webUrl: `https://en.wikibooks.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`,
    };
  });
}

export async function fetchWikibooksMarkdown(title: string): Promise<string> {
  const fetchExtract = async (pageTitle: string): Promise<string> => {
    const url = `https://en.wikibooks.org/w/api.php?action=query&prop=extracts&explaintext=1&titles=${encodeURIComponent(
      pageTitle
    )}&format=json&origin=*`;
    const res = await fetch(url);
    if (!res.ok) return '';
    const data = await res.json();
    const pages = data?.query?.pages || {};
    const firstPage: any = Object.values(pages)[0];
    return String(firstPage?.extract || '').trim();
  };

  let combined = await fetchExtract(title);

  // If the root Wikibook page is just a short TOC/intro, pull the first 5 sub-chapters automatically
  if (combined.length < 600) {
    try {
      const subUrl = `https://en.wikibooks.org/w/api.php?action=query&list=allpages&apprefix=${encodeURIComponent(
        `${title}/`
      )}&aplimit=6&format=json&origin=*`;
      const subRes = await fetch(subUrl);
      if (subRes.ok) {
        const subData = await subRes.json();
        const subPages: Array<{ title?: string }> = Array.isArray(subData?.query?.allpages)
          ? subData.query.allpages
          : [];
        const chapters: string[] = [];
        for (const sp of subPages.slice(0, 5)) {
          if (!sp.title) continue;
          const chText = await fetchExtract(sp.title);
          if (chText.length > 80) {
            const chName = sp.title.replace(`${title}/`, '');
            chapters.push(`## ${chName}\n\n${chText}`);
          }
        }
        if (chapters.length > 0) {
          combined = `${combined ? `${combined}\n\n---\n\n` : ''}${chapters.join('\n\n---\n\n')}`;
        }
      }
    } catch {
      // ignore subpage fetch error
    }
  }

  const formatted = combined
    .replace(/^===+\s*(.+?)\s*===+$/gm, '### $1')
    .replace(/^==\s*(.+?)\s*==$/gm, '## $1')
    .replace(/\n{3,}/g, '\n\n');
  return `# ${title}\n\n> Source: [Wikibooks Open Textbook](https://en.wikibooks.org/wiki/${encodeURIComponent(
    title.replace(/\s+/g, '_')
  )})\n\n---\n\n${formatted || `Open the full textbook on [Wikibooks](https://en.wikibooks.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}).`}`;
}

/**
 * Gutendex API (Project Gutenberg 70,000+ DRM-free full-text books):
 * https://gutendex.com/books/?search=...
 */
export async function searchGutendexBooks(query: string): Promise<FreeFullBookResult[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await fetch(`https://gutendex.com/books/?search=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error(`Gutendex API error (${res.status})`);
  const data = await res.json();
  const results = Array.isArray(data?.results) ? data.results : [];
  return results.slice(0, 18).map((b: any) => {
    const formats = b?.formats || {};
    const textUrl =
      formats['text/plain; charset=utf-8'] ||
      formats['text/plain; charset=us-ascii'] ||
      formats['text/plain'] ||
      undefined;
    const coverUrl = formats['image/jpeg'] || undefined;
    const authors = Array.isArray(b?.authors)
      ? b.authors.map((a: any) => String(a?.name || '')).filter(Boolean)
      : [];
    const subjects = Array.isArray(b?.subjects) ? b.subjects.slice(0, 2).join(' · ') : '';
    return {
      id: `gut-${b.id}`,
      source: 'gutendex',
      title: String(b.title || 'Untitled'),
      subtitle: subjects || 'Project Gutenberg Free Full Text',
      authors,
      coverUrl,
      textUrl,
      webUrl: `https://www.gutenberg.org/ebooks/${b.id}`,
    };
  });
}

export async function fetchGutendexMarkdown(book: FreeFullBookResult): Promise<string> {
  const header = `# ${book.title}\n\n${
    book.authors.length > 0 ? `**Authors:** ${book.authors.join(', ')}\n\n` : ''
  }> Source: [Project Gutenberg](${book.webUrl})\n\n---\n\n`;
  if (!book.textUrl) {
    return `${header}Plain text URL unavailable; open directly on [Project Gutenberg](${book.webUrl}).`;
  }
  try {
    const res = await fetch(book.textUrl);
    if (res.ok) {
      const txt = await res.text();
      return `${header}${txt.replace(/\r\n/g, '\n').slice(0, 140_000)}`;
    }
  } catch {
    // ignore CORS if Gutenberg mirror blocks browser fetch
  }
  return `${header}Open full book directly on [Project Gutenberg](${book.webUrl}) (mirror blocked direct browser text fetch).`;
}
