import { supabase, isSupabaseConfigured } from './supabase';

const debounceTimers: Record<string, number> = {};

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
  if (!userId || !isSupabaseConfigured || !supabase) return;
  const timerKey = `${userId}:${stateKey}`;
  if (debounceTimers[timerKey]) {
    window.clearTimeout(debounceTimers[timerKey]);
  }
  debounceTimers[timerKey] = window.setTimeout(async () => {
    try {
      await supabase!.from('user_cloud_state').upsert(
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
  }, debounceMs);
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
