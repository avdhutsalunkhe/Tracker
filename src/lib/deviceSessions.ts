import { pullCloudState, pushCloudState } from './cloudSync';

export interface DeviceSession {
  deviceId: string;
  name: string;
  os: string;
  browser: string;
  kind: 'desktop' | 'mobile' | 'tablet';
  lastActiveAt: string;
}

export interface DeviceSessionsPayload {
  devices: DeviceSession[];
  revokedIds: string[];
}

const DEVICE_ID_KEY = 'avdhut_device_id_v1';
const CLOUD_KEY = 'active_devices';

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const next =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, next);
    return next;
  } catch {
    return `dev-${Date.now()}`;
  }
}

export function detectDeviceInfo(): Omit<DeviceSession, 'deviceId' | 'lastActiveAt'> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)')?.matches ||
      (navigator as any).standalone === true);

  let os = 'Unknown OS';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = /iPad/i.test(ua) ? 'iPadOS' : 'iOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (isStandalone) browser = 'Installed PWA';
  else if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Brave/i.test(ua)) browser = 'Brave';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  const kind: DeviceSession['kind'] = /iPad|Tablet/i.test(ua)
    ? 'tablet'
    : /Android|iPhone|iPod|Mobile/i.test(ua)
    ? 'mobile'
    : 'desktop';

  return {
    name: `${os} · ${browser}`,
    os,
    browser,
    kind,
  };
}

export async function fetchDeviceSessions(userId: string): Promise<DeviceSessionsPayload> {
  if (!userId) return { devices: [], revokedIds: [] };
  const raw = await pullCloudState<DeviceSessionsPayload>(userId, CLOUD_KEY);
  if (!raw || !Array.isArray(raw.devices)) {
    return { devices: [], revokedIds: [] };
  }
  return {
    devices: raw.devices,
    revokedIds: Array.isArray(raw.revokedIds) ? raw.revokedIds : [],
  };
}

export async function registerDeviceSession(
  userId: string,
  opts?: { clearRevoked?: boolean }
): Promise<DeviceSessionsPayload> {
  const deviceId = getOrCreateDeviceId();
  const info = detectDeviceInfo();
  const current = await fetchDeviceSessions(userId);

  let revokedIds = current.revokedIds;
  if (opts?.clearRevoked) {
    revokedIds = revokedIds.filter((id) => id !== deviceId);
  } else if (revokedIds.includes(deviceId)) {
    // This device was remotely signed out; do not re-register it
    return current;
  }

  const now = new Date().toISOString();
  const others = current.devices.filter((d) => d.deviceId !== deviceId);
  const updated: DeviceSession = {
    deviceId,
    ...info,
    lastActiveAt: now,
  };
  const payload: DeviceSessionsPayload = {
    devices: [updated, ...others].slice(0, 15),
    revokedIds: revokedIds.slice(-30),
  };

  pushCloudState(userId, CLOUD_KEY, payload, 150);
  try {
    window.dispatchEvent(new CustomEvent('avdhut-devices-updated', { detail: payload }));
  } catch {
    // ignore
  }
  return payload;
}

export async function revokeDeviceSession(
  userId: string,
  targetDeviceId: string
): Promise<DeviceSessionsPayload> {
  const current = await fetchDeviceSessions(userId);
  const payload: DeviceSessionsPayload = {
    devices: current.devices.filter((d) => d.deviceId !== targetDeviceId),
    revokedIds: Array.from(new Set([...current.revokedIds, targetDeviceId])).slice(-30),
  };
  pushCloudState(userId, CLOUD_KEY, payload, 50);
  try {
    window.dispatchEvent(new CustomEvent('avdhut-devices-updated', { detail: payload }));
  } catch {
    // ignore
  }
  return payload;
}
