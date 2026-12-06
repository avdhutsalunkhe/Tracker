export type ExternalStorageProvider = 'supabase' | 'cloudinary' | 'gdrive';

export interface ExternalStorageConfig {
  provider: ExternalStorageProvider;
  cloudinaryCloudName: string;
  cloudinaryUploadPreset: string;
  gdriveWebhookUrl: string;
}

const STORAGE_CONFIG_KEY = 'avdhut_external_storage_cfg_v1';

export function loadExternalStorageConfig(): ExternalStorageConfig {
  try {
    const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        provider: parsed.provider || 'supabase',
        cloudinaryCloudName: parsed.cloudinaryCloudName || '',
        cloudinaryUploadPreset: parsed.cloudinaryUploadPreset || '',
        gdriveWebhookUrl: parsed.gdriveWebhookUrl || '',
      };
    }
  } catch {
    // ignore
  }
  return {
    provider: 'supabase',
    cloudinaryCloudName: '',
    cloudinaryUploadPreset: '',
    gdriveWebhookUrl: '',
  };
}

export function saveExternalStorageConfig(cfg: ExternalStorageConfig): void {
  try {
    localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

/**
 * Upload an image/screenshot/file directly to Cloudinary (25 GB free, no credit card)
 * using an unsigned Upload Preset.
 */
export async function uploadToCloudinary(
  file: Blob | File,
  fileName: string,
  cfg = loadExternalStorageConfig()
): Promise<string> {
  if (!cfg.cloudinaryCloudName || !cfg.cloudinaryUploadPreset) {
    throw new Error('Configure Cloudinary Cloud Name & Unsigned Upload Preset in Settings.');
  }
  const form = new FormData();
  form.append('file', file, fileName);
  form.append('upload_preset', cfg.cloudinaryUploadPreset);
  const resp = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudinaryCloudName)}/auto/upload`,
    { method: 'POST', body: form }
  );
  const data = await resp.json();
  if (!resp.ok || !data.secure_url) {
    throw new Error(data?.error?.message || 'Cloudinary upload failed');
  }
  return data.secure_url as string;
}

/**
 * Upload a file/JSON/PDF to Google Drive (15 GB free, no credit card)
 * via a user-configured Google Apps Script Web App URL.
 */
export async function uploadToGoogleDriveWebhook(
  file: Blob | File,
  fileName: string,
  cfg = loadExternalStorageConfig()
): Promise<string> {
  if (!cfg.gdriveWebhookUrl) {
    throw new Error('Configure Google Drive Apps Script URL in Settings.');
  }
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      resolve(res.includes(',') ? res.split(',')[1] : res);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });

  const resp = await fetch(cfg.gdriveWebhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      fileName,
      mimeType: file.type || 'application/octet-stream',
      base64,
    }),
  });
  const data = await resp.json();
  if (!data?.url) {
    throw new Error(data?.error || 'Google Drive upload failed');
  }
  return data.url as string;
}
