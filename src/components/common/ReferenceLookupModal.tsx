import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  BookMarked,
  Globe,
  GraduationCap,
  Loader2,
  Search,
  Volume2,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  DictionaryResult,
  DuckDuckGoInstantResult,
  OpenAlexWorkResult,
  OpenLibraryBookResult,
  lookupDictionaryWord,
  lookupDuckDuckGoInstant,
  searchOpenAlexWorks,
  searchOpenLibraryBooks,
} from '../../lib/freeReferenceApis';

export type ReferenceLookupTab = 'dictionary' | 'instant' | 'books' | 'research';

interface ReferenceLookupModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
  initialTab?: ReferenceLookupTab;
}

export const ReferenceLookupModal: React.FC<ReferenceLookupModalProps> = ({
  isOpen,
  onClose,
  initialQuery = '',
  initialTab = 'dictionary',
}) => {
  const [tab, setTab] = useState<ReferenceLookupTab>(initialTab);
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [dictRes, setDictRes] = useState<DictionaryResult | null>(null);
  const [ddgRes, setDdgRes] = useState<DuckDuckGoInstantResult | null>(null);
  const [booksRes, setBooksRes] = useState<OpenLibraryBookResult[]>([]);
  const [papersRes, setPapersRes] = useState<OpenAlexWorkResult[]>([]);

  const runSearch = async (targetTab: ReferenceLookupTab, qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setLoading(true);
    setError('');
    try {
      if (targetTab === 'dictionary') {
        const res = await lookupDictionaryWord(trimmed);
        setDictRes(res);
        if (!res) setError(`No dictionary entry found for "${trimmed}". Try a single English word.`);
      } else if (targetTab === 'instant') {
        const res = await lookupDuckDuckGoInstant(trimmed);
        setDdgRes(res);
        if (!res) setError(`No instant summary returned for "${trimmed}".`);
      } else if (targetTab === 'books') {
        const res = await searchOpenLibraryBooks(trimmed, 10);
        setBooksRes(res);
        if (res.length === 0) setError(`No books found on Open Library for "${trimmed}".`);
      } else {
        const res = await searchOpenAlexWorks(trimmed, 10);
        setPapersRes(res);
        if (res.length === 0) setError(`No research papers found on OpenAlex for "${trimmed}".`);
      }
    } catch (err: any) {
      setError(
        err?.message ||
          'Lookup failed (network or CORS restriction). Try switching tabs or opening directly.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    if (initialQuery.trim()) {
      setQuery(initialQuery.trim());
      void runSearch(initialTab, initialQuery.trim());
    }
  }, [isOpen, initialQuery, initialTab]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(tab, query);
  };

  const handleTabChange = (nextTab: ReferenceLookupTab) => {
    setTab(nextTab);
    setError('');
    if (query.trim()) {
      void runSearch(nextTab, query);
    }
  };

  const playAudio = (audioUrl: string) => {
    try {
      const audio = new Audio(audioUrl);
      void audio.play();
    } catch {
      // ignore audio playback error
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="w-4 h-4 text-indigo-500 shrink-0" />
            <h2 className="text-sm font-bold truncate">
              Free Reference Lookup (Dictionary · Instant Answer · Open Library)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search + Tabs */}
        <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-slate-50/70 dark:bg-slate-950/40">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  tab === 'dictionary'
                    ? 'Enter an English word (e.g., recursion, ephemeral)...'
                    : tab === 'instant'
                    ? 'Enter a concept (e.g., websocket, dijkstra, ACID)...'
                    : tab === 'books'
                    ? 'Search Open Library books, authors, ISBN (e.g., python, CLRS)...'
                    : 'Search OpenAlex papers & algorithms (e.g., operating systems scheduling)...'
                }
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                autoFocus
              />
            </div>
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shrink-0 inline-flex items-center gap-1.5"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Search
            </button>
          </form>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => handleTabChange('dictionary')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                tab === 'dictionary'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Dictionary
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('instant')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                tab === 'instant'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Instant Answer
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('books')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                tab === 'books'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <BookMarked className="w-3.5 h-3.5" />
              Open Library Books
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('research')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                tab === 'research'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              Research (OpenAlex)
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading && (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
              <span>Fetching from free public API...</span>
            </div>
          )}

          {!loading && error && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2 flex-wrap">
              <span>{error}</span>
              {tab === 'instant' && query.trim() && (
                <a
                  href={`https://duckduckgo.com/?q=${encodeURIComponent(query.trim())}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-bold underline"
                >
                  Open on DuckDuckGo <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}

          {/* Dictionary Tab */}
          {!loading && !error && tab === 'dictionary' && dictRes && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-lg font-extrabold capitalize">{dictRes.word}</h3>
                  {dictRes.phonetic && (
                    <span className="text-xs font-mono text-indigo-500">{dictRes.phonetic}</span>
                  )}
                </div>
                {dictRes.audioUrl && (
                  <button
                    type="button"
                    onClick={() => playAudio(dictRes.audioUrl!)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-xs font-bold"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    Pronounce
                  </button>
                )}
              </div>

              {dictRes.meanings.map((m, i) => (
                <div
                  key={`${m.partOfSpeech}-${i}`}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 space-y-2"
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    {m.partOfSpeech}
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-xs">
                    {m.definitions.map((d, idx) => (
                      <li key={idx} className="leading-relaxed">
                        <span>{d.definition}</span>
                        {d.example && (
                          <div className="text-[11px] text-slate-500 italic ml-4 mt-0.5">
                            “{d.example}”
                          </div>
                        )}
                      </li>
                    ))}
                  </ol>
                  {m.synonyms.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-1">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">Synonyms:</span>
                      {m.synonyms.map((syn) => (
                        <button
                          key={syn}
                          type="button"
                          onClick={() => {
                            setQuery(syn);
                            void runSearch('dictionary', syn);
                          }}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 font-medium"
                        >
                          {syn}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* DuckDuckGo Instant Answer Tab */}
          {!loading && !error && tab === 'instant' && ddgRes && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 space-y-2.5">
                <div className="flex items-start gap-3">
                  {ddgRes.imageUrl && (
                    <img
                      src={ddgRes.imageUrl}
                      alt={ddgRes.heading}
                      className="w-16 h-16 rounded-lg object-contain bg-white p-1 shrink-0 border border-slate-200"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="text-base font-extrabold">{ddgRes.heading}</h3>
                    {ddgRes.abstractText && (
                      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        {ddgRes.abstractText}
                      </p>
                    )}
                    <a
                      href={ddgRes.abstractUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline pt-1"
                    >
                      Source: {ddgRes.abstractSource}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>

              {ddgRes.relatedTopics.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Related Topics
                  </div>
                  <div className="space-y-1.5">
                    {ddgRes.relatedTopics.map((rt, idx) => (
                      <a
                        key={idx}
                        href={rt.firstUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block p-2.5 rounded-xl bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60 hover:border-indigo-500/50 text-xs text-slate-700 dark:text-slate-300 transition-colors"
                      >
                        {rt.text}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Open Library Books Tab */}
          {!loading && !error && tab === 'books' && booksRes.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {booksRes.map((b) => (
                <a
                  key={b.key}
                  href={b.openLibraryUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 hover:border-indigo-500/50 flex items-start gap-3 transition-colors group"
                >
                  {b.coverUrl ? (
                    <img
                      src={b.coverUrl}
                      alt={b.title}
                      className="w-12 h-16 rounded-md object-cover bg-slate-200 dark:bg-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-16 rounded-md bg-indigo-500/10 flex items-center justify-center shrink-0 text-indigo-500">
                      <BookMarked className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 group-hover:text-indigo-500 line-clamp-2">
                      {b.title}
                    </div>
                    {b.authors.length > 0 && (
                      <div className="text-[11px] text-slate-500 truncate">
                        {b.authors.join(', ')}
                      </div>
                    )}
                    <div className="flex items-center gap-2 flex-wrap text-[10px] text-slate-400">
                      {b.firstPublishYear && <span>{b.firstPublishYear}</span>}
                      {b.isbn && <span className="font-mono">ISBN {b.isbn}</span>}
                    </div>
                  </div>
                </a>
              ))}
            </div>
          )}

          {/* OpenAlex Research Papers Tab */}
          {!loading && !error && tab === 'research' && papersRes.length > 0 && (
            <div className="space-y-3">
              {papersRes.map((p) => (
                <a
                  key={p.id}
                  href={p.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 hover:border-indigo-500/50 space-y-1.5 transition-colors group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-indigo-500">
                      {p.title}
                    </h4>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500">
                    {p.authors.length > 0 && <span>{p.authors.join(', ')}</span>}
                    {p.publicationYear && <span>• {p.publicationYear}</span>}
                    {p.venue && <span>• {p.venue}</span>}
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-semibold">
                      {p.citedByCount} citations
                    </span>
                  </div>
                  {p.abstract && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                      {p.abstract}
                    </p>
                  )}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
