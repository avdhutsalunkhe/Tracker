import { Capacitor } from '@capacitor/core';

const DEPLOYED_API_ORIGIN = 'https://avdhutsalunkhegatetracker.vercel.app';

/**
 * Resolves `/api/...` routes so they work both on Vercel web (relative path)
 * and inside the Capacitor Android APK (where window.location.origin is https://localhost).
 */
export function apiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  try {
    if (
      Capacitor.isNativePlatform() ||
      window.location.protocol === 'capacitor:' ||
      ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
        window.location.port === '5173')
    ) {
      return `${DEPLOYED_API_ORIGIN}${cleanPath}`;
    }
  } catch {
    // ignore
  }
  return cleanPath;
}
