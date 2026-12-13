import { NavigateFunction } from 'react-router-dom';
import {
  loadBookLibrary,
  loadBookLibraryFromIdb,
  syncBookLibraryFromCloud,
} from './bookLibrary';
import {
  getCachedStudyDocuments,
  fetchStudyDocuments,
  fetchStudyDocumentText,
} from './studyDocuments';
import { loadPyqBank, syncPyqBankFromCloud } from './pyqBank';
import {
  CbtQuestion,
  CbtSession,
  computeRecommendedMinutes,
  parseMdToCbtQuestions,
} from '../pages/CbtSetupPage';

export interface OpenTopicDirectParams {
  navigate: NavigateFunction;
  userId?: string;
  topicId?: string;
  subjectId?: string;
  topicName?: string;
  subjectName?: string;
  inlineNotes?: string;
  preferPyq?: boolean;
  fallbackTab?: 'Notes' | 'Revisions' | 'Formulas' | 'Practice';
}

/**
 * Directly opens the matching Notes (in `/reader` or `/viewer`) or PYQ Questions
 * (in `/cbt/exam` or `/viewer`) for any topic/slot across the app, falling back
 * to `/notes` (Study Hub) only when no direct document/notes/PYQ exists.
 */
export async function openTopicDirect({
  navigate,
  userId = '',
  topicId,
  subjectId,
  topicName = '',
  subjectName = '',
  inlineNotes = '',
  preferPyq = false,
  fallbackTab,
}: OpenTopicDirectParams): Promise<void> {
  const cleanTitle = topicName
    .replace(/^(?:study|revise|revision|pyq|practice|solve|vault)\s*:\s*/i, '')
    .trim();
  const searchTarget = (cleanTitle || subjectName || '').toLowerCase();
  const tokens: string[] = searchTarget.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);

  const matchesText = (text: string): boolean => {
    if (!searchTarget) return false;
    const low = text.toLowerCase();
    return low.includes(searchTarget) || (tokens.length > 0 && tokens.every((tk) => low.includes(tk)));
  };

  let docs = userId ? getCachedStudyDocuments(userId) : [];
  if (docs.length === 0 && userId) {
    try {
      docs = await fetchStudyDocuments(userId);
    } catch {
      docs = [];
    }
  }

  if (preferPyq) {
    // 1. Direct match in uploaded Practice / Test / DPP docs
    const qCategories = ['Practice Questions', 'Test Questions', 'DPP'];
    const qDoc =
      docs.find((d) => d.topic_id && d.topic_id === topicId && d.category === 'Practice Questions') ||
      docs.find((d) => d.topic_id && d.topic_id === topicId && qCategories.includes(d.category)) ||
      docs.find((d) => qCategories.includes(d.category) && matchesText(d.title));

    if (qDoc) {
      const isMd = ['md', 'markdown', 'txt'].includes(qDoc.file_type.toLowerCase());
      if (!isMd) {
        navigate('/viewer', {
          state: {
            storagePath: qDoc.storage_path,
            title: qDoc.title,
            fileType: qDoc.file_type,
          },
        });
        return;
      }
      try {
        const text = await fetchStudyDocumentText(qDoc.storage_path, qDoc.id);
        const cbtQs = parseMdToCbtQuestions(text);
        if (cbtQs.length > 0) {
          const session: CbtSession = {
            testTitle: qDoc.title,
            questions: cbtQs,
            totalMinutes: computeRecommendedMinutes(cbtQs),
          };
          navigate('/cbt/exam', { state: { session } });
          return;
        }
      } catch {
        // fall through to PYQ bank / Study Hub
      }
    }

    // 2. Direct match in PYQ Bank -> launch CBT question session directly
    let bank = loadPyqBank();
    if (bank.length === 0 && userId) {
      try {
        bank = await syncPyqBankFromCloud(userId);
      } catch {
        bank = [];
      }
    }
    const matchedPyqs = bank.filter((item) =>
      matchesText(`${item.topic} ${item.subject} ${item.sourceTitle || ''} ${item.question}`)
    );
    if (matchedPyqs.length > 0) {
      const questions: CbtQuestion[] = matchedPyqs.slice(0, 25).map((item, idx) => ({
        id: item.id || `pyq-${idx + 1}`,
        number: idx + 1,
        type: item.options && item.options.length >= 2 ? 'MCQ' : 'NAT',
        marks: 2,
        subject: item.subject || subjectName,
        prompt: item.question,
        options: (item.options || []).map((opt, optIdx) => ({
          key: String.fromCharCode(65 + optIdx),
          text: opt.replace(/^\(?[A-D]\)[.:]?\s*|^[A-D][).]\s*/i, '').trim() || opt,
        })),
        correctAnswer: item.correctAnswer,
        explanation: item.explanation,
      }));
      const session: CbtSession = {
        testTitle: `${cleanTitle || 'PYQ'} Questions`,
        questions,
        totalMinutes: computeRecommendedMinutes(questions),
      };
      navigate('/cbt/exam', { state: { session } });
      return;
    }

    navigate('/notes', {
      state: {
        subjectId: subjectId || undefined,
        topicId: topicId || undefined,
        initialTab: 'Practice',
      },
    });
    return;
  }

  // Notes / Topic / Revision -> open notes directly in BookReaderPage
  // 1. Check MD Library
  let books = loadBookLibrary();
  if (books.length === 0) {
    try {
      books = await loadBookLibraryFromIdb();
    } catch {
      books = [];
    }
  }
  if (books.length === 0 && userId) {
    try {
      books = await syncBookLibraryFromCloud(userId);
    } catch {
      books = [];
    }
  }
  const matchedBook = books.find((b) => matchesText(b.title));
  if (matchedBook) {
    navigate('/reader', {
      state: {
        title: matchedBook.title,
        subtitle: subjectName || 'MD Library',
        markdown: matchedBook.markdown,
        storagePath: matchedBook.storagePath,
        fileType: 'md',
      },
    });
    return;
  }

  // 2. Check uploaded Study Documents (Notes)
  const noteDoc =
    docs.find((d) => d.topic_id && d.topic_id === topicId && d.category === 'Notes') ||
    docs.find((d) => d.category === 'Notes' && matchesText(d.title));
  if (noteDoc) {
    const isMd = ['md', 'markdown', 'txt'].includes(noteDoc.file_type.toLowerCase());
    if (isMd) {
      navigate('/reader', {
        state: {
          title: noteDoc.title,
          subtitle: subjectName || 'Study Notes',
          storagePath: noteDoc.storage_path,
          fileType: noteDoc.file_type,
        },
      });
    } else {
      navigate('/viewer', {
        state: {
          storagePath: noteDoc.storage_path,
          title: noteDoc.title,
          fileType: noteDoc.file_type,
        },
      });
    }
    return;
  }

  // 3. Check inline chapter notes on the topic
  if (inlineNotes.trim()) {
    navigate('/reader', {
      state: {
        title: cleanTitle || 'Chapter Notes',
        subtitle: subjectName || 'Chapter Notes',
        markdown: inlineNotes,
        fileType: 'md',
      },
    });
    return;
  }

  // 4. Fallback: Study Hub
  navigate('/notes', {
    state: {
      subjectId: subjectId || undefined,
      topicId: topicId || undefined,
      initialTab: fallbackTab || 'Notes',
      openFirstNote: true,
    },
  });
}
