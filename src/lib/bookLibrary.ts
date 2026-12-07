export interface MdLibraryBook {
  id: string;
  title: string;
  markdown: string;
  pageCount: number;
  originalBytes: number;
  markdownBytes: number;
  createdAt: string;
}

export interface LastReadingSession {
  title: string;
  subtitle?: string;
  pct: number;
  storagePath?: string;
  topicId?: string;
  bookId?: string;
  sourceUrl?: string;
  markdownPreview?: string;
  updatedAt: string;
}

const BOOK_LIBRARY_KEY = 'avdhut_md_book_library_v1';
const LAST_READING_KEY = 'avdhut_last_reading_v1';

export function loadBookLibrary(): MdLibraryBook[] {
  try {
    const raw = localStorage.getItem(BOOK_LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveBookToLibrary(book: MdLibraryBook): MdLibraryBook[] {
  const existing = loadBookLibrary().filter((b) => b.id !== book.id);
  const next = [book, ...existing];
  try {
    localStorage.setItem(BOOK_LIBRARY_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function deleteBookFromLibrary(bookId: string): MdLibraryBook[] {
  const next = loadBookLibrary().filter((b) => b.id !== bookId);
  try {
    localStorage.setItem(BOOK_LIBRARY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function saveLastReadingSession(session: LastReadingSession): void {
  try {
    localStorage.setItem(LAST_READING_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function loadLastReadingSession(): LastReadingSession | null {
  try {
    const raw = localStorage.getItem(LAST_READING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LastReadingSession;
    if (!parsed || !parsed.title) return null;
    return parsed;
  } catch {
    return null;
  }
}
