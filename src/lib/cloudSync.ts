import { supabase, isSupabaseConfigured } from './supabase';
import {
  getFirebaseRtdbUrl,
  pushToFirebaseRtdb,
  subscribeFirebaseRtdb,
} from './firebaseSync';

const debounceTimers: Record<string, number> = {};
const tabChannel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('avdhut_realtime_sync') : null;

/**
 * Pull JSON state from Supabase `user_cloud_state` for the signed-in user.
 * Returns null if offline, unconfigured, or row does not exist.
 */
export async function pullCloudState<T>(userId: string | undefined, stateKey: string): Promise<T | null> {
  if (!userId || !isSupabaseConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase
      .from('user_cloud_state')
      .select('payload')
      .eq('user_id', userId)
      .eq('state_key', stateKey)
      .maybeSingle();
    if (error || !data) return null;
    return (data.payload as T) ?? null;
  } catch {
    return null;
  }
}

/**
 * Push JSON state to Supabase `user_cloud_state` with debouncing so rapid UI updates
 * don't spam the backend, while localStorage stays instant.
 */
export function pushCloudState<T>(
  userId: string | undefined,
  stateKey: string,
  payload: T,
  debounceMs = 900
): void {
  // Instant cross-tab broadcast on same browser
  try {
    tabChannel?.postMessage({ userId, stateKey, payload });
  } catch {
    // ignore
  }

  if (!userId) return;
  const timerKey = `${userId}:${stateKey}`;
  if (debounceTimers[timerKey]) {
    window.clearTimeout(debounceTimers[timerKey]);
  }
  debounceTimers[timerKey] = window.setTimeout(async () => {
    // Load-balance: if Firebase RTDB is configured, push live state there first
    if (getFirebaseRtdbUrl()) {
      await pushToFirebaseRtdb(userId, stateKey, payload);
    }
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('user_cloud_state').upsert(
          {
            user_id: userId,
            state_key: stateKey,
            payload: payload as unknown,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,state_key' }
        );
      } catch {
        // Fail silently; localStorage remains intact
      }
    }
  }, debounceMs);
}

/**
 * Subscribe to real-time updates for a cloud state key across:
 * 1) Same-device tabs (BroadcastChannel)
 * 2) Firebase RTDB SSE (when configured — load-balanced!)
 * 3) Supabase Realtime postgres_changes (fallback/primary)
 */
export function subscribeCloudState<T>(
  userId: string | undefined,
  stateKey: string,
  onUpdate: (payload: T) => void
): () => void {
  const cleanups: Array<() => void> = [];

  if (tabChannel) {
    const onMsg = (ev: MessageEvent) => {
      if (ev.data?.stateKey === stateKey && (!userId || ev.data?.userId === userId)) {
        onUpdate(ev.data.payload as T);
      }
    };
    tabChannel.addEventListener('message', onMsg);
    cleanups.push(() => tabChannel.removeEventListener('message', onMsg));
  }

  if (userId && getFirebaseRtdbUrl()) {
    cleanups.push(subscribeFirebaseRtdb<T>(userId, stateKey, onUpdate));
  } else if (userId && isSupabaseConfigured && supabase) {
    const ch = supabase
      .channel(`kv:${userId}:${stateKey}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_cloud_state',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const row = payload.new as { state_key?: string; payload?: T } | null;
          if (row?.state_key === stateKey && row.payload !== undefined) {
            onUpdate(row.payload);
          }
        }
      )
      .subscribe();
    cleanups.push(() => {
      supabase?.removeChannel(ch);
    });
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}

/**
 * Helper to read local JSON safely.
 */
export function readLocalJson<T>(storageKey: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Helper to write local JSON safely.
 */
export function writeLocalJson<T>(storageKey: string, value: T): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}
