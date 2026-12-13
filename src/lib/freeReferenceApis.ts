export interface OpenLibraryBookResult {
  key: string;
  title: string;
  authors: string[];
  firstPublishYear?: number;
  isbn?: string;
  coverUrl?: string;
  editionCount?: number;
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
    return {
      key: key || d.title || Math.random().toString(36).slice(2),
      title: String(d.title || 'Untitled'),
      authors: Array.isArray(d.author_name) ? d.author_name.slice(0, 3).map(String) : [],
      firstPublishYear: typeof d.first_publish_year === 'number' ? d.first_publish_year : undefined,
      isbn: isbns[0] ? String(isbns[0]) : undefined,
      coverUrl: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : undefined,
      editionCount: typeof d.edition_count === 'number' ? d.edition_count : undefined,
      openLibraryUrl: key ? `https://openlibrary.org${key}` : `https://openlibrary.org/search?q=${encodeURIComponent(q)}`,
    };
  });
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
