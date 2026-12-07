import { useEffect, useRef } from 'react';

/**
 * Keeps the phone/tablet screen awake using the native Screen Wake Lock API
 * while `active` is true (e.g. reading, focus timer, or watching a lecture).
 */
export function useWakeLock(active = true): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;

    let released = false;

    const acquire = async () => {
      try {
        if (document.visibilityState === 'visible' && !released) {
          sentinelRef.current = await navigator.wakeLock.request('screen');
        }
      } catch {
        // Ignore if battery saver / permission blocks wake lock
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        acquire();
      }
    };

    acquire();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      released = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      sentinelRef.current?.release().catch(() => {});
      sentinelRef.current = null;
    };
  }, [active]);
}
