import { pullCloudState } from './cloudSync';

export interface LectureTranscriptItem {
  id: string;
  topic: string;
  subject: string;
  transcript: string;
  createdAt: string;
}

export async function fetchMatchingLectureTranscripts(
  userId: string | undefined,
  noteTitle: string,
  noteMarkdown: string
): Promise<LectureTranscriptItem[]> {
  if (!userId) return [];
  const list = await pullCloudState<LectureTranscriptItem[]>(userId, 'lecture_transcripts');
  if (!Array.isArray(list) || list.length === 0) return [];

  const haystack = `${noteTitle} ${noteMarkdown.slice(0, 3000)}`.toLowerCase();
  return list.filter((item) => {
    const words = `${item.topic || ''} ${item.subject || ''}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !['gate', 'lecture', 'notes', 'class'].includes(w));
    return words.some((w) => haystack.includes(w));
  });
}
