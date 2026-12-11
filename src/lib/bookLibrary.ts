import { pullCloudState, pushCloudState } from './cloudSync';
import { uploadStudyDocument } from './studyDocuments';

export interface MdLibraryBook {
  id: string;
  title: string;
  markdown: string;
  pageCount: number;
  originalBytes: number;
  markdownBytes: number;
  storagePath?: string;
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
const IDB_NAME = 'avdhut_tracker_books_db';
const IDB_STORE = 'books';

function openBooksDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeBookToIdb(book: MdLibraryBook): Promise<void> {
  const db = await openBooksDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(book);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deleteBookFromIdb(bookId: string): Promise<void> {
  const db = await openBooksDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(bookId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadBookLibraryFromIdb(): Promise<MdLibraryBook[]> {
  const db = await openBooksDb();
  if (!db) return loadBookLibrary();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as MdLibraryBook[]) : [];
        if (rows.length > 0) {
          rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          resolve(rows);
        } else {
          resolve(loadBookLibrary());
        }
      };
      req.onerror = () => resolve(loadBookLibrary());
    } catch {
      resolve(loadBookLibrary());
    }
  });
}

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
    // If localStorage hits 5MB quota, IndexedDB + Supabase Storage still persist the full book
  }
  void writeBookToIdb(book);

  if (userId) {
    pushCloudState(userId, 'md_book_library', next, 400);
    // Also upload the compact .md file to Supabase study-documents bucket
    try {
      const safeName = `${book.title.replace(/[^a-z0-9_-]+/gi, '_') || 'book'}.md`;
      const mdFile = new File([book.markdown], safeName, { type: 'text/markdown;charset=utf-8' });
      void uploadStudyDocument({
        userId,
        file: mdFile,
        paper: 'CS',
        category: 'Notes',
      }).then((uploaded) => {
        if (uploaded?.storage_path) {
          const withPath = { ...book, storagePath: uploaded.storage_path };
          void writeBookToIdb(withPath);
          const cur = loadBookLibrary().map((b) => (b.id === book.id ? withPath : b));
          try {
            localStorage.setItem(BOOK_LIBRARY_KEY, JSON.stringify(cur));
          } catch {
            // ignore
          }
          pushCloudState(userId, 'md_book_library', cur, 500);
        }
      }).catch(() => {
        // non-fatal if storage bucket upload fails
      });
    } catch {
      // ignore
    }
  }
  return next;
}

export async function updateBookMarkdownInLibrary(
  opts: {
    bookId?: string;
    storagePath?: string;
    title?: string;
    markdown: string;
  },
  userId?: string
): Promise<boolean> {
  let list = loadBookLibrary();
  if (list.length === 0) {
    list = await loadBookLibraryFromIdb().catch(() => []);
  }
  const idx = list.findIndex(
    (b) =>
      (opts.bookId && b.id === opts.bookId) ||
      (opts.storagePath && b.storagePath === opts.storagePath) ||
      (opts.title && b.title.trim().toLowerCase() === opts.title.trim().toLowerCase())
  );
  if (idx === -1) return false;

  const updated: MdLibraryBook = {
    ...list[idx],
    markdown: opts.markdown,
  };
  const next = list.map((b, i) => (i === idx ? updated : b));
  try {
    localStorage.setItem(BOOK_LIBRARY_KEY, JSON.stringify(next));
  } catch {
    // ignore local quota
  }
  void writeBookToIdb(updated);
  if (userId) {
    pushCloudState(userId, 'md_book_library', next, 300);
  }
  return true;
}

export function deleteBookFromLibrary(bookId: string, userId?: string): MdLibraryBook[] {
  const next = loadBookLibrary().filter((b) => b.id !== bookId);
  try {
    localStorage.setItem(BOOK_LIBRARY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  void deleteBookFromIdb(bookId);
  if (userId) {
    pushCloudState(userId, 'md_book_library', next, 400);
  }
  return next;
}

export async function syncBookLibraryFromCloud(userId?: string): Promise<MdLibraryBook[]> {
  const local = await loadBookLibraryFromIdb();
  if (!userId) return local;
  const remote = await pullCloudState<MdLibraryBook[]>(userId, 'md_book_library');
  if (!Array.isArray(remote)) return local;

  const map = new Map<string, MdLibraryBook>();
  for (const b of remote) {
    if (b && b.id) {
      map.set(b.id, b);
      void writeBookToIdb(b);
    }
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
    // ignore quota errors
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
