/**
 * Lightweight Firebase Realtime Database (RTDB) Load Balancer.
 * Uses pure RTDB REST + Server-Sent Events (EventSource) — zero Firebase Analytics,
 * zero heavy SDK bundle, works on both Web and Capacitor Android.
 *
 * Offloads high-frequency real-time state (music, tasks, timetable, DSA progress)
 * from Supabase so updates appear live across devices without refreshing.
 */

const FIREBASE_RTDB_URL_KEY = 'avdhut_firebase_rtdb_url_v1';

export function getFirebaseRtdbUrl(): string {
  const envUrl =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_FIREBASE_DATABASE_URL) ||
    '';
  try {
    const saved = localStorage.getItem(FIREBASE_RTDB_URL_KEY);
    if (saved && saved.trim()) return saved.trim().replace(/\/+$/, '');
  } catch {
    // ignore
  }
  return envUrl ? envUrl.trim().replace(/\/+$/, '') : '';
}

export function setFirebaseRtdbUrl(url: string): void {
  try {
    const clean = url.trim().replace(/\/+$/, '');
    if (clean) localStorage.setItem(FIREBASE_RTDB_URL_KEY, clean);
    else localStorage.removeItem(FIREBASE_RTDB_URL_KEY);
  } catch {
    // ignore
  }
}

export async function pushToFirebaseRtdb(
  userId: string | undefined,
  key: string,
  payload: unknown
): Promise<boolean> {
  const baseUrl = getFirebaseRtdbUrl();
  if (!baseUrl || !userId) return false;
  try {
    const resp = await fetch(
      `${baseUrl}/users/${encodeURIComponent(userId)}/${encodeURIComponent(key)}.json`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload,
          updatedAt: Date.now(),
        }),
      }
    );
    return resp.ok;
  } catch {
    return false;
  }
}

export function subscribeFirebaseRtdb<T>(
  userId: string | undefined,
  key: string,
  onData: (payload: T) => void
): () => void {
  const baseUrl = getFirebaseRtdbUrl();
  if (!baseUrl || !userId || typeof EventSource === 'undefined') {
    return () => {};
  }

  const streamUrl = `${baseUrl}/users/${encodeURIComponent(userId)}/${encodeURIComponent(key)}.json`;
  const es = new EventSource(streamUrl);

  const handleEvent = (ev: MessageEvent) => {
    try {
      const parsed = JSON.parse(ev.data);
      const data = parsed?.data;
      if (data && typeof data === 'object' && 'payload' in data) {
        onData(data.payload as T);
      }
    } catch {
      // ignore keep-alive or malformed event
    }
  };

  es.addEventListener('put', handleEvent as EventListener);
  es.addEventListener('patch', handleEvent as EventListener);

  return () => {
    es.close();
  };
}
