import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookMarked,
  BookOpen,
  Bookmark,
  ExternalLink,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { pullCloudState, pushCloudState } from '../lib/cloudSync';
import {
  OpenLibraryBookResult,
  FreeFullBookResult,
  fetchOpenLibraryBookMarkdown,
  searchOpenLibraryBooks,
  searchWikibooks,
  fetchWikibooksMarkdown,
  searchGutendexBooks,
  fetchGutendexMarkdown,
} from '../lib/freeReferenceApis';

const QUICK_TOPICS = [
  'Python',
  'Algorithms',
  'Operating Systems',
  'Computer Networks',
  'Database Systems',
  'Discrete Mathematics',
  'Linear Algebra',
  'Machine Learning',
  'C Programming',
];

const BOOKMARKS_KEY = 'avdhut_free_books_bookmarks_v1';

export const FreeBooksPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [bookSource, setBookSource] = useState<'wikibooks' | 'gutendex' | 'openlibrary'>('wikibooks');
  const [query, setQuery] = useState('Python');
  const [onlyReadable, setOnlyReadable] = useState(true);
  const [loading, setLoading] = useState(false);
  const [openingNotesKey, setOpeningNotesKey] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [books, setBooks] = useState<OpenLibraryBookResult[]>([]);
  const [freeBooks, setFreeBooks] = useState<FreeFullBookResult[]>([]);
  const [activeBook, setActiveBook] = useState<OpenLibraryBookResult | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  const [bookmarks, setBookmarks] = useState<OpenLibraryBookResult[]>(() => {
    try {
      const raw = localStorage.getItem(BOOKMARKS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Sync bookmarks from Supabase on mount
  useEffect(() => {
    if (!user?.id) return;
    pullCloudState<OpenLibraryBookResult[]>(user.id, 'free_books_bookmarks')
      .then((cloud) => {
        if (Array.isArray(cloud) && cloud.length > 0) {
          setBookmarks(cloud);
          try {
            localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(cloud));
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {});
  }, [user?.id]);

  const runSearch = async (qText: string, src = bookSource) => {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setLoading(true);
    setError('');
    try {
      if (src === 'wikibooks') {
        const res = await searchWikibooks(trimmed, 15);
        setFreeBooks(res);
        if (res.length === 0) setError(`No Wikibooks textbooks found for "${trimmed}".`);
      } else if (src === 'gutendex') {
        const res = await searchGutendexBooks(trimmed);
        setFreeBooks(res);
        if (res.length === 0) setError(`No Project Gutenberg books found for "${trimmed}".`);
      } else {
        const res = await searchOpenLibraryBooks(trimmed, 24);
        setBooks(res);
        if (res.length === 0) setError(`No books found on Open Library for "${trimmed}".`);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to search books.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runSearch('Python', 'wikibooks');
  }, []);

  const toggleBookmark = (book: OpenLibraryBookResult) => {
    const exists = bookmarks.some((b) => b.key === book.key);
    const next = exists ? bookmarks.filter((b) => b.key !== book.key) : [book, ...bookmarks];
    setBookmarks(next);
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (user?.id) {
      pushCloudState(user.id, 'free_books_bookmarks', next, 300);
    }
  };

  const handleOpenFreeBookInReader = async (book: FreeFullBookResult) => {
    setOpeningNotesKey(book.id);
    try {
      let markdown = '';
      try {
        markdown =
          book.source === 'wikibooks'
            ? await fetchWikibooksMarkdown(book.title)
            : await fetchGutendexMarkdown(book);
      } catch {
        markdown = `# ${book.title}\n\n> Source: [Open Book Link](${book.webUrl})\n\n${book.subtitle || ''}`;
      }
      navigate('/reader', {
        state: {
          title: book.title,
          subtitle:
            book.source === 'wikibooks'
              ? 'Wikibooks · Free Textbook'
              : `${book.authors[0] || 'Project Gutenberg'} · Free Book`,
          markdown,
          sourceUrl: book.webUrl,
          fileType: 'md',
        },
      });
    } finally {
      setOpeningNotesKey(null);
    }
  };

  const handleOpenInNotesReader = async (book: OpenLibraryBookResult) => {
    setOpeningNotesKey(book.key);
    try {
      let markdown = '';
      let isFullText = false;
      try {
        const res = await fetchOpenLibraryBookMarkdown(book);
        markdown = res.markdown;
        isFullText = res.isFullText;
      } catch {
        markdown = `# ${book.title}\n\n> Source: [Open Library](${book.openLibraryUrl})`;
      }
      navigate('/reader', {
        state: {
          title: book.title,
          subtitle: isFullText
            ? `${book.authors[0] || 'Open Library'} · Full Text`
            : `${book.authors[0] || 'Open Library'} · Book Notes`,
          markdown,
          sourceUrl: book.openLibraryUrl,
          fileType: 'md',
        },
      });
    } finally {
      setOpeningNotesKey(null);
    }
  };

  const visibleBooks = onlyReadable
    ? books.filter((b) => Boolean(b.iaId))
    : books;

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Header & Search */}
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <BookMarked className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              Free Books Library (Open Library &amp; Internet Archive)
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Search millions of textbooks &amp; technical books, view covers &amp; ISBNs, and read full books online for free.
            </p>
          </div>

          {bookSource === 'openlibrary' && (
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <input
                type="checkbox"
                checked={onlyReadable}
                onChange={(e) => setOnlyReadable(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>Readable Online Only</span>
            </label>
          )}
        </div>

        {/* Source Switcher: Wikibooks (100% Free in India) | Gutendex (70k+ Free) | Open Library */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'wikibooks', label: 'Wikibooks (Free CS/Math Textbooks)' },
              { id: 'gutendex', label: 'Project Gutenberg (70k+ Free Books)' },
              { id: 'openlibrary', label: 'Open Library / Archive.org' },
            ] as const
          ).map((src) => (
            <button
              key={src.id}
              type="button"
              onClick={() => {
                setBookSource(src.id);
                setActiveBook(null);
                void runSearch(query, src.id);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                bookSource === src.id
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
              }`}
            >
              {src.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(query);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search books, authors, or ISBN (e.g., python, CLRS, operating systems)..."
              className="w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shrink-0 inline-flex items-center gap-1.5"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Search Books
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_TOPICS.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => {
                setQuery(topic);
                void runSearch(topic);
              }}
              className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors ${
                query.toLowerCase() === topic.toLowerCase()
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
              }`}
            >
              {topic}
            </button>
          ))}
        </div>
      </div>

      {/* Saved Bookmarks */}
      {bookmarks.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 shadow-sm space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
            Saved Books ({bookmarks.length})
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {bookmarks.map((b) => (
              <button
                key={b.key}
                type="button"
                onClick={() => (b.iaId ? setActiveBook(b) : window.open(b.openLibraryUrl, '_blank'))}
                className="shrink-0 flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-left max-w-[240px]"
              >
                <BookOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                  {b.title}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Embedded Internet Archive Book Reader */}
      {activeBook && activeBook.iaId && (
        <div
          className={`rounded-2xl bg-white dark:bg-darkCard border border-indigo-500/40 shadow-xl overflow-hidden flex flex-col ${
            fullscreen ? 'fixed inset-2 sm:inset-3 z-[60]' : 'h-[72vh] min-h-[460px]'
          }`}
        >
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900">
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {activeBook.title}
              </h2>
              {activeBook.authors.length > 0 && (
                <p className="text-[11px] text-slate-500 truncate">{activeBook.authors.join(', ')}</p>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={openingNotesKey === activeBook.key}
                onClick={() => void handleOpenInNotesReader(activeBook)}
                className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-[11px] font-bold inline-flex items-center gap-1"
                title="Open in Book Reader (Notes, Summary, Mind Map & Audio)"
              >
                {openingNotesKey === activeBook.key ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <FileText className="w-3 h-3" />
                )}
                <span>Open in Notes Reader</span>
              </button>
              <a
                href={`https://archive.org/details/${activeBook.iaId}`}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Open Archive <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={() => setFullscreen((v) => !v)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                title={fullscreen ? 'Exit Fullscreen' : 'Fullscreen Reader'}
              >
                {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFullscreen(false);
                  setActiveBook(null);
                }}
                className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 hover:bg-rose-500/20"
                title="Close Reader"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <iframe
            title={activeBook.title}
            src={`https://archive.org/embed/${encodeURIComponent(activeBook.iaId)}`}
            className="w-full flex-1 border-0 bg-slate-950"
            allowFullScreen
          />
        </div>
      )}

      {/* Results Grid */}
      {loading ? (
        <div className="py-14 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
          <span>Searching Open Library catalog...</span>
        </div>
      ) : error ? (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
          {error}
        </div>
      ) : bookSource !== 'openlibrary' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {freeBooks.map((fb) => (
            <div
              key={fb.id}
              className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 shadow-sm flex flex-col justify-between gap-3 hover:border-indigo-500/40 transition-colors"
            >
              <div className="flex items-start gap-3">
                {fb.coverUrl ? (
                  <img
                    src={fb.coverUrl}
                    alt={fb.title}
                    className="w-16 h-24 rounded-lg object-cover bg-slate-200 dark:bg-slate-800 shrink-0 shadow-xs"
                  />
                ) : (
                  <div className="w-16 h-24 rounded-lg bg-indigo-500/10 flex items-center justify-center shrink-0 text-indigo-500">
                    <BookMarked className="w-6 h-6" />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <span className="inline-block text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                    {fb.source === 'wikibooks' ? 'Wikibooks · Open Access' : 'Gutenberg · Free Full Text'}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                    {fb.title}
                  </h3>
                  {fb.authors.length > 0 && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {fb.authors.join(', ')}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-500 line-clamp-2">{fb.subtitle}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={openingNotesKey === fb.id}
                  onClick={() => void handleOpenFreeBookInReader(fb)}
                  className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  {openingNotesKey === fb.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <BookOpen className="w-3.5 h-3.5" />
                  )}
                  Read in Notes Reader
                </button>
                <a
                  href={fb.webUrl}
                  target="_blank"
                  rel="noreferrer"
                  title="Open on Web"
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      ) : visibleBooks.length === 0 ? (
        <div className="p-6 rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder text-center text-xs text-slate-500">
          No books matched with "Readable Online Only" enabled. Try unchecking "Readable Online Only" or searching another topic.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visibleBooks.map((b) => {
            const isSaved = bookmarks.some((bm) => bm.key === b.key);
            return (
              <div
                key={b.key}
                className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 shadow-sm flex flex-col justify-between gap-3 hover:border-indigo-500/40 transition-colors"
              >
                <div className="flex items-start gap-3">
                  {b.coverUrl ? (
                    <img
                      src={b.coverUrl}
                      alt={b.title}
                      className="w-16 h-24 rounded-lg object-cover bg-slate-200 dark:bg-slate-800 shrink-0 shadow-xs"
                    />
                  ) : (
                    <div className="w-16 h-24 rounded-lg bg-indigo-500/10 flex items-center justify-center shrink-0 text-indigo-500">
                      <BookMarked className="w-6 h-6" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                      {b.title}
                    </h3>
                    {b.authors.length > 0 && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {b.authors.join(', ')}
                      </p>
                    )}
                    <div className="flex items-center gap-2 flex-wrap text-[10px] text-slate-400 pt-0.5">
                      {b.firstPublishYear && <span>{b.firstPublishYear}</span>}
                      {b.editionCount && <span>• {b.editionCount} eds</span>}
                      {b.isbn && <span className="font-mono">• ISBN {b.isbn}</span>}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {b.iaId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveBook(b);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Read Free Now
                    </button>
                  ) : (
                    <a
                      href={b.openLibraryUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      View Metadata
                    </a>
                  )}

                  <button
                    type="button"
                    disabled={openingNotesKey === b.key}
                    onClick={() => void handleOpenInNotesReader(b)}
                    title="Open in Book Reader (Notes, Summary, Mind Map & Audio)"
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 hover:border-indigo-400 transition-colors disabled:opacity-50"
                  >
                    {openingNotesKey === b.key ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileText className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleBookmark(b)}
                    title={isSaved ? 'Remove Bookmark' : 'Save to Bookmarks'}
                    className={`p-2 rounded-xl border transition-colors ${
                      isSaved
                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-600 dark:text-amber-400'
                        : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-amber-500'
                    }`}
                  >
                    <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
