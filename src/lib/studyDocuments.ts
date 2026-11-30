import { supabase, isSupabaseConfigured } from './supabase';
import { saveMediaBlob, getMediaBlob } from './localCache';

export type StudyDocCategory =
  | 'Notes'
  | 'DPP'
  | 'Practice Questions'
  | 'Test Questions';

export interface StudyDocument {
  id: string;
  user_id: string;
  paper: 'DA' | 'CS';
  subject_id?: string | null;
  topic_id?: string | null;
  category: StudyDocCategory;
  title: string;
  file_name: string;
  file_type: string;
  file_size: number;
  storage_path: string;
  solved: boolean;
  created_at: string;
}

const BUCKET = 'study-files';
const CACHE_PREFIX = 'avdhut_study_docs_cache_';

export const DEFAULT_DPP_DOC: StudyDocument = {
  id: 'dpp-pw-data-types-operators',
  user_id: 'default',
  paper: 'CS',
  subject_id: null,
  topic_id: null,
  category: 'DPP',
  title: 'C Programming: Data Types and Operators (DPP & Discussion Notes)',
  file_name: 'data_types_and_operators_dpp_solutions.md',
  file_type: 'md',
  file_size: 7270,
  storage_path: 'dpp/data_types_and_operators_dpp_solutions.md',
  solved: false,
  created_at: '2026-11-30T12:00:00.000Z',
};

export function getCachedStudyDocuments(userId: string): StudyDocument[] {
  const effectiveId = userId || 'local_guest_user';
  let docs: StudyDocument[] = [];
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${effectiveId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) docs = parsed;
    }
  } catch {
    docs = [];
  }

  // Ensure default PW DPP document is always in the list
  if (!docs.some((d) => d.id === DEFAULT_DPP_DOC.id || d.file_name === DEFAULT_DPP_DOC.file_name)) {
    docs = [DEFAULT_DPP_DOC, ...docs];
    try {
      localStorage.setItem(`${CACHE_PREFIX}${effectiveId}`, JSON.stringify(docs));
    } catch {
      // Ignore quota errors
    }
  }

  return docs;
}

function setCachedStudyDocuments(userId: string, docs: StudyDocument[]): void {
  const effectiveId = userId || 'local_guest_user';
  try {
    localStorage.setItem(`${CACHE_PREFIX}${effectiveId}`, JSON.stringify(docs));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchStudyDocuments(userId: string): Promise<StudyDocument[]> {
  const effectiveId = userId || 'local_guest_user';
  if (!isSupabaseConfigured || !supabase || !userId) {
    return getCachedStudyDocuments(effectiveId);
  }

  try {
    const { data, error } = await supabase
      .from('study_documents')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    const cloudDocs = (data || []) as StudyDocument[];

    // Merge cloud docs with default docs
    const merged = [...cloudDocs];
    if (!merged.some((d) => d.id === DEFAULT_DPP_DOC.id || d.file_name === DEFAULT_DPP_DOC.file_name)) {
      merged.push(DEFAULT_DPP_DOC);
    }
    setCachedStudyDocuments(effectiveId, merged);
    return merged;
  } catch {
    return getCachedStudyDocuments(effectiveId);
  }
}

export async function uploadStudyDocument(params: {
  userId: string;
  file: File;
  paper: 'DA' | 'CS';
  subjectId?: string | null;
  topicId?: string | null;
  category: StudyDocCategory;
}): Promise<StudyDocument> {
  const { userId, file, paper, subjectId, topicId, category } = params;
  const effectiveUserId = userId || 'local_guest_user';
  const cleanTitle = file.name.replace(/\.(md|markdown|txt|pdf|ppt|pptx)$/i, '').trim() || file.name;
  const ext = file.name.split('.').pop()?.toLowerCase() || 'file';
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const folder = category.toLowerCase().replace(/\s+/g, '-');
  const storagePath = `${effectiveUserId}/${folder}/${Date.now()}-${safeName}`;
  const docId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `doc-${Date.now()}`;

  // Read and save text in local media blob
  if (['md', 'markdown', 'txt'].includes(ext)) {
    try {
      const fileText = await file.text();
      await saveMediaBlob(`doc_${docId}`, fileText);
      try {
        localStorage.setItem(`doc_content_${docId}`, fileText);
      } catch {}
    } catch {}
  }

  let doc: StudyDocument = {
    id: docId,
    user_id: effectiveUserId,
    paper,
    subject_id: subjectId || null,
    topic_id: topicId || null,
    category,
    title: cleanTitle,
    file_name: file.name,
    file_type: ext,
    file_size: file.size,
    storage_path: storagePath,
    solved: false,
    created_at: new Date().toISOString(),
  };

  // If Supabase is configured and user is signed in, sync to cloud
  if (isSupabaseConfigured && supabase && userId) {
    try {
      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type || undefined,
        });

      if (!uploadError) {
        const { data: inserted, error: insertError } = await supabase
          .from('study_documents')
          .insert({
            user_id: userId,
            paper,
            subject_id: subjectId || null,
            topic_id: topicId || null,
            category,
            title: cleanTitle,
            file_name: file.name,
            file_type: ext,
            file_size: file.size,
            storage_path: storagePath,
            solved: false,
          })
          .select()
          .single();

        if (!insertError && inserted) {
          doc = inserted as StudyDocument;
        }
      }
    } catch (err) {
      console.warn('Cloud upload failed, stored in local database:', err);
    }
  }

  const existing = getCachedStudyDocuments(effectiveUserId);
  setCachedStudyDocuments(effectiveUserId, [doc, ...existing]);
  return doc;
}

export async function getStudyDocumentUrl(storagePath: string): Promise<string> {
  if (storagePath.includes('data_types_and_operators') || storagePath.startsWith('dpp/')) {
    return `/dpp/data_types_and_operators_dpp_solutions.md`;
  }
  if (!isSupabaseConfigured || !supabase) {
    return `/${storagePath}`;
  }
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error || !data?.signedUrl) {
    throw error || new Error('Could not generate download URL.');
  }
  return data.signedUrl;
}

export async function fetchStudyDocumentText(storagePath: string, docId?: string): Promise<string> {
  // 1. Check if it's the built-in or public DPP file
  if (
    storagePath.includes('data_types_and_operators') ||
    docId === DEFAULT_DPP_DOC.id
  ) {
    try {
      const res = await fetch('/dpp/data_types_and_operators_dpp_solutions.md');
      if (res.ok) {
        const text = await res.text();
        if (text && !text.startsWith('<!DOCTYPE')) return text;
      }
    } catch {}
  }

  // 2. Check IndexedDB or localStorage
  if (docId) {
    const fromIdb = await getMediaBlob(`doc_${docId}`);
    if (fromIdb) return fromIdb;
    const fromLs = localStorage.getItem(`doc_content_${docId}`);
    if (fromLs) return fromLs;
  }

  const fromIdbByPath = await getMediaBlob(`doc_${storagePath}`);
  if (fromIdbByPath) return fromIdbByPath;

  // 3. If Supabase is configured and reachable
  if (isSupabaseConfigured && supabase) {
    try {
      const url = await getStudyDocumentUrl(storagePath);
      const res = await fetch(url);
      if (res.ok) return await res.text();
    } catch (e) {
      console.warn('Failed to load from Supabase storage:', e);
    }
  }

  // 4. Fallback: try fetching path directly
  try {
    const res = await fetch(`/${storagePath}`);
    if (res.ok) {
      const text = await res.text();
      if (text && !text.startsWith('<!DOCTYPE')) return text;
    }
  } catch {}

  throw new Error('Could not load document content.');
}

export async function toggleStudyDocumentSolved(
  userId: string,
  id: string,
  solved: boolean
): Promise<void> {
  const effectiveId = userId || 'local_guest_user';
  if (isSupabaseConfigured && supabase && userId) {
    try {
      await supabase
        .from('study_documents')
        .update({ solved })
        .eq('id', id);
    } catch {}
  }

  const updated = getCachedStudyDocuments(effectiveId).map((d) =>
    d.id === id ? { ...d, solved } : d
  );
  setCachedStudyDocuments(effectiveId, updated);
}

export async function deleteStudyDocument(
  userId: string,
  doc: StudyDocument
): Promise<void> {
  const effectiveId = userId || 'local_guest_user';
  if (isSupabaseConfigured && supabase && userId) {
    try {
      await supabase
        .from('study_documents')
        .delete()
        .eq('id', doc.id);
      await supabase.storage.from(BUCKET).remove([doc.storage_path]).catch(() => {});
    } catch {}
  }

  const updated = getCachedStudyDocuments(effectiveId).filter((d) => d.id !== doc.id);
  setCachedStudyDocuments(effectiveId, updated);
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function uploadFormulaImage(userId: string, file: File): Promise<string> {
  if (!userId || !isSupabaseConfigured || !supabase) {
    throw new Error('Sign in with your Supabase account to upload formula images.');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${userId}/formula-images/${Date.now()}-${safeName}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || 'image/png',
    });
  if (error) throw error;
  return storagePath;
}
