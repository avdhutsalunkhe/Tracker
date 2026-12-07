import { pullCloudState, pushCloudState } from './cloudSync';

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

export function saveBookToLibrary(book: MdLibraryBook, userId?: string): MdLibraryBook[] {
  const existing = loadBookLibrary().filter((b) => b.id !== book.id);
  const next = [book, ...existing];
  try {
    localStorage.setItem(BOOK_LIBRARY_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  if (userId) {
    pushCloudState(userId, 'md_book_library', next, 400);
  }
  return next;
}

export function deleteBookFromLibrary(bookId: string, userId?: string): MdLibraryBook[] {
  const next = loadBookLibrary().filter((b) => b.id !== bookId);
  try {
    localStorage.setItem(BOOK_LIBRARY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  if (userId) {
    pushCloudState(userId, 'md_book_library', next, 400);
  }
  return next;
}

export async function syncBookLibraryFromCloud(userId?: string): Promise<MdLibraryBook[]> {
  const local = loadBookLibrary();
  if (!userId) return local;
  const remote = await pullCloudState<MdLibraryBook[]>(userId, 'md_book_library');
  if (!Array.isArray(remote)) return local;

  const map = new Map<string, MdLibraryBook>();
  for (const b of remote) {
    if (b && b.id) map.set(b.id, b);
  }
  for (const b of local) {
    if (b && b.id && !map.has(b.id)) map.set(b.id, b);
  }
  const merged = Array.from(map.values()).sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );
  try {
    localStorage.setItem(BOOK_LIBRARY_KEY, JSON.stringify(merged));
  } catch {
    // ignore
  }
  if (merged.length > remote.length) {
    pushCloudState(userId, 'md_book_library', merged, 500);
  }
  return merged;
}

export function saveLastReadingSession(session: LastReadingSession, userId?: string): void {
  try {
    localStorage.setItem(LAST_READING_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
  if (userId) {
    pushCloudState(userId, 'last_reading_session', session, 1500);
  }
}

export async function syncLastReadingFromCloud(userId?: string): Promise<LastReadingSession | null> {
  const local = loadLastReadingSession();
  if (!userId) return local;
  const remote = await pullCloudState<LastReadingSession>(userId, 'last_reading_session');
  if (!remote || !remote.title) return local;
  const useRemote = !local || (remote.updatedAt || '') >= (local.updatedAt || '');
  const chosen = useRemote ? remote : local;
  try {
    localStorage.setItem(LAST_READING_KEY, JSON.stringify(chosen));
  } catch {
    // ignore
  }
  return chosen;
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
