import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import {
  GATE_SYLLABUS_PAPERS,
  getSubjectWeightage,
  findOfficialSectionsForSubject,
} from '../lib/syllabusData';
import { getRevisionStage, REVISION_STAGES } from '../lib/constants';
import { MarkdownRenderer } from '../components/common/MarkdownRenderer';
import { MathText } from '../components/common/MathText';
import { MdQuizRunner } from '../components/tests/MdQuizRunner';
import { RevisionHistoryModal } from '../components/revisions/RevisionHistoryModal';
import { AddCardModal } from '../components/vault/AddCardModal';
import { AddMistakeModal } from '../components/tests/AddMistakeModal';
import { SubjectModal } from '../components/gate/SubjectModal';
import { SeedSubjectsModal } from '../components/gate/SeedSubjectsModal';
import { AddTopicModal } from '../components/gate/AddTopicModal';
import { ConfirmModal } from '../components/common/ConfirmModal';
import { DropZone } from '../components/common/DropZone';
import { getSavedCbtTests, SavedCbtTest } from '../lib/cbtStorage';
import {
  PyqBankItem,
  loadPyqBank,
  syncPyqBankFromCloud,
  matchPyqsToNotes,
} from '../lib/pyqBank';
import { parseMdQuestions } from '../utils/mdQuizParser';
import {
  parseSubtopics,
  serializeSubtopics,
  toggleSubtopicInTree,
  countSubtopics,
  SubtopicItem,
} from '../utils/subtopics';
import {
  computeRecommendedMinutes,
  parseMdToCbtQuestions,
  CbtSession,
} from './CbtSetupPage';
import { GateSubject, GateTopic, TopicStatus } from '../types';
import {
  StudyDocument,
  StudyDocCategory,
  getCachedStudyDocuments,
  fetchStudyDocuments,
  uploadStudyDocument,
  getStudyDocumentUrl,
  fetchStudyDocumentText,
  toggleStudyDocumentSolved,
  deleteStudyDocument,
  formatFileSize,
} from '../lib/studyDocuments';
import { MD_SAMPLE_NOTES, MD_SAMPLE_DPP, MD_SAMPLE_PYQ } from '../lib/mdSamples';
import { processUploadedNotesWithGemini } from '../lib/summarizer';
import { convertPdfToMarkdown } from '../lib/pdfToMarkdown';
import {
  FileText,
  Upload,
  Search,
  BookOpen,
  Edit3,
  Eye,
  Save,
  Trash2,
  Loader2,
  CheckCircle2,
  Download,
  MonitorPlay,
  ClipboardList,
  Layers,
  Award,
  RotateCcw,
  Calendar,
  History,
  X,
  Plus,
  Check,
  Play,
  Bookmark,
  AlertTriangle,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Target,
  TrendingUp,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';

const SUBJECT_PAPER_MAP_KEY = 'avdhut_subject_paper_map_v1';
const CHAPTER_ORDER_KEY = 'avdhut_chapter_order_v1';
const SUBJECT_SYLLABUS_MD_KEY = 'avdhut_subject_syllabus_md_v1';

function loadSubjectSyllabusMdMap(): Record<string, { title: string; content: string }> {
  try {
    const raw = localStorage.getItem(SUBJECT_SYLLABUS_MD_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function loadChapterOrderMap(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(CHAPTER_ORDER_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

type HubTab =
  | 'All'
  | 'Notes'
  | 'Tests'
  | 'DPPs'
  | 'Practice'
  | 'Formulas'
  | 'Mistakes'
  | 'Syllabus'
  | 'Revisions';

const HUB_TABS: { id: HubTab; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: 'All', label: 'All', Icon: Layers },
  { id: 'Notes', label: 'Notes', Icon: FileText },
  { id: 'Tests', label: 'Tests', Icon: Award },
  { id: 'DPPs', label: 'DPPs', Icon: ClipboardList },
  { id: 'Practice', label: 'Practice', Icon: Target },
  { id: 'Formulas', label: 'Formulas', Icon: Bookmark },
  { id: 'Mistakes', label: 'Mistakes', Icon: AlertTriangle },
  { id: 'Syllabus', label: 'Syllabus', Icon: BookOpen },
  { id: 'Revisions', label: 'Revisions', Icon: RotateCcw },
];

const CATEGORY_META: Record<
  StudyDocCategory,
  { badge: string; iconBg: string; iconColor: string; Icon: React.FC<{ className?: string }> }
> = {
  Notes: {
    badge: 'NOTES',
    iconBg: 'bg-sky-100 dark:bg-sky-900/40 border-sky-200 dark:border-sky-800',
    iconColor: 'text-sky-600 dark:text-sky-400',
    Icon: FileText,
  },
  'Test Questions': {
    badge: 'TEST',
    iconBg: 'bg-indigo-100 dark:bg-indigo-900/40 border-indigo-200 dark:border-indigo-800',
    iconColor: 'text-indigo-600 dark:text-indigo-400',
    Icon: Award,
  },
  DPP: {
    badge: 'DPP',
    iconBg: 'bg-amber-100 dark:bg-amber-900/40 border-amber-200 dark:border-amber-800',
    iconColor: 'text-amber-600 dark:text-amber-400',
    Icon: ClipboardList,
  },
  'Practice Questions': {
    badge: 'PRACTICE',
    iconBg: 'bg-violet-100 dark:bg-violet-900/40 border-violet-200 dark:border-violet-800',
    iconColor: 'text-violet-600 dark:text-violet-400',
    Icon: Layers,
  },
};

function inferPaperForSubject(subjectName: string): 'DA' | 'CS' {
  const lower = subjectName.trim().toLowerCase();
  const daPaper = GATE_SYLLABUS_PAPERS.find((p) => p.code === 'DA');
  if (
    daPaper?.sections.some(
      (sec) =>
        sec.title.toLowerCase() === lower ||
        lower.includes('python') ||
        lower.includes('machine learning') ||
        lower.includes('artificial intelligence') ||
        lower === 'ai' ||
        lower.includes('data science') ||
        lower.includes('probability') ||
        lower.includes('optimization') ||
        lower.includes('warehousing')
    )
  ) {
    return 'DA';
  }
  return 'CS';
}

function loadSubjectPaperMap(): Record<string, 'DA' | 'CS'> {
  try {
    const raw = localStorage.getItem(SUBJECT_PAPER_MAP_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export const NotesPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const {
    subjects,
    topics,
    flashcards,
    mistakes,
    mockTests,
    settings,
    addSubject,
    updateSubject,
    seedPresetSubjects,
    addTopic,
    updateTopic,
    markTopicRevised,
    toggleFlashcardReview,
    deleteFlashcard,
    toggleMistakeResolved,
    deleteMistake,
  } = useData();
  const { showToast } = useToast();
  const userId = user?.id || 'local_guest_user';

  const savedNav = (() => {
    try {
      const raw = sessionStorage.getItem('avdhut_notes_nav_state_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  })();

  const [paperFilter, setPaperFilter] = useState<'DA' | 'CS'>(
    savedNav.paperFilter === 'CS' ? 'CS' : 'DA'
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(savedNav.selectedSubjectId || 'ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectPaperMap] = useState<Record<string, 'DA' | 'CS'>>(loadSubjectPaperMap);

  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(savedNav.selectedTopicId || null);
  const [viewMode, setViewMode] = useState<'subjects' | 'chapters' | 'workspace'>(savedNav.viewMode || 'subjects');
  const [subjectSubTab, setSubjectSubTab] = useState<'chapters' | 'syllabus'>(savedNav.subjectSubTab || 'chapters');
  const [mobileChapterOpen, setMobileChapterOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<HubTab>(savedNav.activeTab || 'All');

  useEffect(() => {
    try {
      sessionStorage.setItem(
        'avdhut_notes_nav_state_v1',
        JSON.stringify({
          paperFilter,
          selectedSubjectId,
          selectedTopicId,
          viewMode,
          subjectSubTab,
          activeTab,
        })
      );
    } catch {
      // ignore
    }
  }, [paperFilter, selectedSubjectId, selectedTopicId, viewMode, subjectSubTab, activeTab]);
  const [chapterOrderMap, setChapterOrderMap] = useState<Record<string, string[]>>(loadChapterOrderMap);
  const [subjectSyllabusMdMap, setSubjectSyllabusMdMap] = useState<
    Record<string, { title: string; content: string }>
  >(loadSubjectSyllabusMdMap);
  const syllabusMdInputRef = useRef<HTMLInputElement | null>(null);

  // GATE Score Predictor & Exam Pace (merged from GatePage)
  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [subjectToEdit, setSubjectToEdit] = useState<GateSubject | null>(null);
  const [isSeedModalOpen, setIsSeedModalOpen] = useState(false);
  const [isAddTopicOpen, setIsAddTopicOpen] = useState(false);
  const [topicToEdit, setTopicToEdit] = useState<GateTopic | null>(null);

  const predictor = useMemo(() => {
    const totalWeight = subjects.reduce((acc, s) => acc + (s.weightage_marks || 0), 0) || 100;
    let weightedEarned = 0;
    for (const s of subjects) {
      const sTopics = topics.filter((t) => t.subject_id === s.id);
      const mastery =
        sTopics.length === 0
          ? 0
          : sTopics.reduce((sum, t) => {
              const statusFactor = t.status === 'Completed' ? 1 : t.status === 'In Progress' ? 0.55 : 0.1;
              const confFactor = (t.confidence || 2) / 5;
              return sum + statusFactor * confFactor;
            }, 0) / sTopics.length;
      weightedEarned += (s.weightage_marks || 0) * mastery;
    }
    const avgMockPct =
      mockTests.length > 0
        ? mockTests.reduce((a, m) => a + (m.total_marks > 0 ? m.marks_scored / m.total_marks : 0), 0) / mockTests.length
        : null;
    const syllabusPct = Math.min(100, Math.round((weightedEarned / totalWeight) * 100));
    const predictedScore =
      avgMockPct !== null
        ? Math.round((syllabusPct * 0.5 + avgMockPct * 100 * 0.5) * 10) / 10
        : Math.round(weightedEarned * 10) / 10;
    const remainingTopics = topics.filter((t) => t.status !== 'Completed').length;
    const daysLeft = Math.max(
      1,
      Math.ceil((new Date(`${settings.gate_exam_date}T09:00:00`).getTime() - Date.now()) / 86400000)
    );
    const pacePerDay = (remainingTopics / daysLeft).toFixed(2);
    return { predictedScore, remainingTopics, daysLeft, pacePerDay };
  }, [subjects, topics, mockTests, settings.gate_exam_date]);
  const [draggedTopicId, setDraggedTopicId] = useState<string | null>(null);
  const [dragOverTopicId, setDragOverTopicId] = useState<string | null>(null);

  // Documents
  const [cloudDocs, setCloudDocs] = useState<StudyDocument[]>(() =>
    getCachedStudyDocuments(userId)
  );
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<StudyDocCategory>('Notes');
  const [showUploadBar, setShowUploadBar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Inline / Modal preview for .md docs or chapter notes
  const [previewDoc, setPreviewDoc] = useState<StudyDocument | null>(null);
  const [mdCache, setMdCache] = useState<Record<string, string>>({});
  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'quiz' | 'read'>('read');

  // Inline chapter summary notes editor
  const [viewingInlineNote, setViewingInlineNote] = useState(false);
  const [isEditingInline, setIsEditingInline] = useState(false);
  const [draftNotes, setDraftNotes] = useState('');

  // Saved CBT tests
  const [savedCbtTests, setSavedCbtTests] = useState<SavedCbtTest[]>(() => getSavedCbtTests());
  const [pyqBank, setPyqBank] = useState<PyqBankItem[]>(() => loadPyqBank());
  const [revealedPyqIds, setRevealedPyqIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const refreshBank = () => setPyqBank(loadPyqBank());
    window.addEventListener('avdhut-pyq-bank-updated', refreshBank);
    window.addEventListener('avdhut-realtime-updated', refreshBank);
    if (user?.id) {
      syncPyqBankFromCloud(user.id).then((merged) => setPyqBank(merged));
    }
    return () => {
      window.removeEventListener('avdhut-pyq-bank-updated', refreshBank);
      window.removeEventListener('avdhut-realtime-updated', refreshBank);
    };
  }, [user?.id]);
  const [syllabusModalTest, setSyllabusModalTest] = useState<SavedCbtTest | null>(null);

  // Revision history, formula/mistake modals & delete confirm
  const [historyTopic, setHistoryTopic] = useState<GateTopic | null>(null);
  const [isAddFormulaOpen, setIsAddFormulaOpen] = useState(false);
  const [isAddMistakeOpen, setIsAddMistakeOpen] = useState(false);
  const [docToDelete, setDocToDelete] = useState<StudyDocument | null>(null);

  useEffect(() => {
    setSavedCbtTests(getSavedCbtTests());
    if (!userId) {
      setCloudDocs([]);
      return;
    }
    setCloudDocs(getCachedStudyDocuments(userId));
    fetchStudyDocuments(userId)
      .then((fresh) => setCloudDocs(fresh))
      .catch(() => {});
  }, [userId]);

  // Handle deep-link navigation from Timetable slots
  useEffect(() => {
    const st = location.state as {
      subjectId?: string;
      topicId?: string;
      initialTab?: HubTab;
      openFirstNote?: boolean;
    } | null;
    if (!st) return;

    if (st.subjectId) setSelectedSubjectId(st.subjectId);
    if (st.topicId) {
      setSelectedTopicId(st.topicId);
      setViewMode('workspace');
    } else if (st.subjectId) {
      setViewMode('chapters');
    }
    if (st.initialTab) setActiveTab(st.initialTab);

    if (st.openFirstNote && st.topicId) {
      const targetTopic = topics.find((t) => t.id === st.topicId);
      if (targetTopic?.notes?.trim()) {
        setViewingInlineNote(true);
        setIsEditingInline(false);
      } else {
        const firstNoteDoc = cloudDocs.find(
          (d) => d.topic_id === st.topicId && d.category === 'Notes'
        );
        if (firstNoteDoc) {
          handleViewDoc(firstNoteDoc);
        }
      }
    }
  }, [location.state]);

  const getSubjectPaper = (subjId: string, subjName: string): 'DA' | 'CS' =>
    subjectPaperMap[subjId] || inferPaperForSubject(subjName);

  const subjectMap = useMemo(() => {
    const map = new Map<string, (typeof subjects)[0]>();
    subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [subjects]);

  const filteredSubjects = useMemo(() => {
    return subjects.filter((s) => getSubjectPaper(s.id, s.name) === paperFilter);
  }, [subjects, paperFilter, subjectPaperMap]);

  const filteredTopics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = topics.filter((t) => {
      const subj = subjectMap.get(t.subject_id);
      if (!subj) return false;
      const paper = getSubjectPaper(subj.id, subj.name);
      if (paper !== paperFilter) return false;
      if (selectedSubjectId !== 'ALL' && t.subject_id !== selectedSubjectId) return false;
      if (q) {
        return (
          t.topic_name.toLowerCase().includes(q) ||
          subj.name.toLowerCase().includes(q) ||
          (t.subtopic || '').toLowerCase().includes(q) ||
          (t.notes || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
    const orderForSubject =
      selectedSubjectId !== 'ALL' ? chapterOrderMap[selectedSubjectId] : undefined;
    if (!orderForSubject || orderForSubject.length === 0) return list;
    const rank = new Map(orderForSubject.map((id, idx) => [id, idx]));
    return [...list].sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id)! : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(b.id) ? rank.get(b.id)! : Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
  }, [topics, subjectMap, paperFilter, selectedSubjectId, searchQuery, subjectPaperMap, chapterOrderMap]);

  const reorderChapters = (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const subjectId = selectedSubjectId !== 'ALL' ? selectedSubjectId : activeTopic?.subject_id;
    if (!subjectId) return;
    const currentIds = filteredTopics.map((t) => t.id);
    const fromIdx = currentIds.indexOf(sourceId);
    const toIdx = currentIds.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const nextIds = [...currentIds];
    const [moved] = nextIds.splice(fromIdx, 1);
    nextIds.splice(toIdx, 0, moved);
    const nextMap = { ...chapterOrderMap, [subjectId]: nextIds };
    setChapterOrderMap(nextMap);
    try {
      localStorage.setItem(CHAPTER_ORDER_KEY, JSON.stringify(nextMap));
    } catch {
      // ignore
    }
  };

  const moveChapterByOffset = (topicId: string, delta: -1 | 1) => {
    const currentIds = filteredTopics.map((t) => t.id);
    const idx = currentIds.indexOf(topicId);
    const targetIdx = idx + delta;
    if (idx === -1 || targetIdx < 0 || targetIdx >= currentIds.length) return;
    reorderChapters(topicId, currentIds[targetIdx]);
  };

  const activeTopic = useMemo(() => {
    if (selectedTopicId) {
      const found = filteredTopics.find((t) => t.id === selectedTopicId);
      if (found) return found;
    }
    return filteredTopics[0] || null;
  }, [filteredTopics, selectedTopicId]);

  const activeSubject = activeTopic ? subjectMap.get(activeTopic.subject_id) || null : null;

  // All uploaded docs belonging to activeTopic (or its subject if topic_id is null)
  const chapterDocs = useMemo(() => {
    if (!activeTopic) return [];
    const q = searchQuery.trim().toLowerCase();
    return cloudDocs.filter((d) => {
      const matchesChapter =
        d.topic_id === activeTopic.id ||
        (!d.topic_id && d.subject_id === activeTopic.subject_id);
      if (!matchesChapter) return false;
      if (q) {
        return (
          d.title.toLowerCase().includes(q) ||
          d.file_name.toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [cloudDocs, activeTopic, searchQuery]);

  // Saved CBT tests related to the active chapter or subject
  const chapterCbtTests = useMemo(() => {
    if (!activeTopic) return [];
    const topicLower = activeTopic.topic_name.toLowerCase();
    const subjLower = activeSubject?.name.toLowerCase() || '';
    return savedCbtTests.filter((t) => {
      const titleLower = t.testTitle.toLowerCase();
      const sylLower = (t.syllabus || '').toLowerCase();
      const qMatch = t.questions.some(
        (q) =>
          (q.subject || '').toLowerCase().includes(topicLower) ||
          (subjLower && (q.subject || '').toLowerCase().includes(subjLower))
      );
      return (
        titleLower.includes(topicLower) ||
        sylLower.includes(topicLower) ||
        (subjLower && (titleLower.includes(subjLower) || sylLower.includes(subjLower))) ||
        qMatch
      );
    });
  }, [savedCbtTests, activeTopic, activeSubject]);

  // Docs filtered by current horizontal tab
  const visibleDocs = useMemo(() => {
    if (activeTab === 'All') return chapterDocs;
    if (activeTab === 'Notes') return chapterDocs.filter((d) => d.category === 'Notes');
    if (activeTab === 'Tests') return chapterDocs.filter((d) => d.category === 'Test Questions');
    if (activeTab === 'DPPs') return chapterDocs.filter((d) => d.category === 'DPP');
    if (activeTab === 'Practice') {
      return chapterDocs.filter((d) => d.category === 'Practice Questions');
    }
    return [];
  }, [chapterDocs, activeTab]);

  // Formulas & Mistakes belonging to the active chapter's subject
  const chapterFormulas = useMemo(() => {
    if (!activeTopic) return [];
    const q = searchQuery.trim().toLowerCase();
    return flashcards.filter((f) => {
      if (f.subject_id && f.subject_id !== activeTopic.subject_id) return false;
      if (q) {
        return (
          f.front_prompt.toLowerCase().includes(q) ||
          f.back_answer.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [flashcards, activeTopic, searchQuery]);

  const chapterMistakes = useMemo(() => {
    if (!activeTopic) return [];
    const q = searchQuery.trim().toLowerCase();
    return mistakes.filter((m) => {
      if (m.subject_id && m.subject_id !== activeTopic.subject_id) return false;
      if (q) {
        return (
          m.title.toLowerCase().includes(q) ||
          (m.fix_note || '').toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [mistakes, activeTopic, searchQuery]);

  const chapterPyqs = useMemo(() => {
    if (!activeTopic) return [];
    const matched = matchPyqsToNotes(
      pyqBank,
      activeTopic.topic_name,
      activeTopic.notes || '',
      activeSubject?.name
    );
    const q = searchQuery.trim().toLowerCase();
    if (!q) return matched;
    return matched.filter(
      (p) =>
        p.topic.toLowerCase().includes(q) ||
        p.question.toLowerCase().includes(q) ||
        p.year.toLowerCase().includes(q)
    );
  }, [pyqBank, activeTopic, activeSubject?.name, searchQuery]);

  // Counts for tab badges
  const tabCounts = useMemo(() => {
    const notesCount =
      chapterDocs.filter((d) => d.category === 'Notes').length +
      (activeTopic?.notes?.trim() ? 1 : 0);
    const testsCount =
      chapterDocs.filter((d) => d.category === 'Test Questions').length + chapterCbtTests.length;
    const dppCount = chapterDocs.filter((d) => d.category === 'DPP').length;
    const practiceCount =
      chapterDocs.filter((d) => d.category === 'Practice Questions').length + chapterPyqs.length;
    const formulasCount = chapterFormulas.length;
    const mistakesCount = chapterMistakes.length;
    const allCount = notesCount + testsCount + dppCount + practiceCount;
    return {
      allCount,
      notesCount,
      testsCount,
      dppCount,
      practiceCount,
      formulasCount,
      mistakesCount,
    };
  }, [chapterDocs, activeTopic, chapterCbtTests, chapterFormulas, chapterMistakes]);

  // Subtopics for Syllabus tab
  const chapterSubtopics = useMemo(
    () => parseSubtopics(activeTopic?.subtopic),
    [activeTopic?.subtopic]
  );

  const subtopicStats = useMemo(
    () => countSubtopics(chapterSubtopics),
    [chapterSubtopics]
  );

  // Matching official syllabus section for active chapter/subject
  const matchingSyllabusSections = useMemo(() => {
    if (!activeSubject && !activeTopic) return [];
    const subjLower = (activeSubject?.name || '').toLowerCase();
    const topicLower = (activeTopic?.topic_name || '').toLowerCase();
    const paperCode = activeSubject ? getSubjectPaper(activeSubject.id, activeSubject.name) : 'DA';
    const paper = GATE_SYLLABUS_PAPERS.find((p) => p.code === paperCode) || GATE_SYLLABUS_PAPERS[0];
    return paper.sections.filter(
      (sec) =>
        sec.title.toLowerCase().includes(subjLower) ||
        subjLower.includes(sec.title.toLowerCase()) ||
        sec.title.toLowerCase().includes(topicLower) ||
        sec.groups.some((g) =>
          g.items.some((item) => item.toLowerCase().includes(topicLower))
        )
    );
  }, [activeSubject, activeTopic, subjectPaperMap]);

  // Ensure .md text is loaded when previewing
  const loadMdText = async (doc: StudyDocument): Promise<string | null> => {
    if (mdCache[doc.id] !== undefined) return mdCache[doc.id];
    setLoadingDocId(doc.id);
    try {
      const text = await fetchStudyDocumentText(doc.storage_path);
      setMdCache((prev) => ({ ...prev, [doc.id]: text }));
      return text;
    } catch (err: unknown) {
      showToast({
        type: 'error',
        title: 'Could not load file',
        message: (err as Error).message,
      });
      return null;
    } finally {
      setLoadingDocId(null);
    }
  };

  const handleViewDoc = async (doc: StudyDocument) => {
    const isMd = ['md', 'markdown', 'txt'].includes(doc.file_type.toLowerCase());
    if (!isMd) {
      navigate('/viewer', {
        state: {
          storagePath: doc.storage_path,
          title: doc.title,
          fileType: doc.file_type,
        },
      });
      return;
    }
    const text = await loadMdText(doc);
    if (text === null) return;
    const parsedQs = parseMdQuestions(text);
    setPreviewMode(doc.category !== 'Notes' && parsedQs.length > 0 ? 'quiz' : 'read');
    setPreviewDoc(doc);
  };

  const handleLaunchCbtFromDoc = async (doc: StudyDocument) => {
    const text = await loadMdText(doc);
    if (!text) return;
    const cbtQs = parseMdToCbtQuestions(text);
    if (cbtQs.length === 0) {
      showToast({
        type: 'error',
        title: 'No CBT Questions Found',
        message: 'This file does not contain parseable MCQ/MSQ/NAT questions.',
      });
      return;
    }
    const session: CbtSession = {
      testTitle: doc.title,
      questions: cbtQs,
      totalMinutes: computeRecommendedMinutes(cbtQs),
    };
    navigate('/cbt/exam', { state: { session } });
  };

  const handleLaunchSavedCbt = (test: SavedCbtTest) => {
    const session: CbtSession = {
      testTitle: test.testTitle,
      questions: test.questions,
      totalMinutes: test.totalMinutes,
    };
    navigate('/cbt/exam', { state: { session } });
  };

  const handleDownloadDoc = async (doc: StudyDocument) => {
    try {
      const url = await getStudyDocumentUrl(doc.storage_path);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.file_name;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    } catch (err: unknown) {
      showToast({
        type: 'error',
        title: 'Download Failed',
        message: (err as Error).message,
      });
    }
  };

  const handleToggleSolved = async (doc: StudyDocument) => {
    try {
      const nextSolved = !doc.solved;
      await toggleStudyDocumentSolved(userId, doc.id, nextSolved);
      setCloudDocs((prev) =>
        prev.map((d) => (d.id === doc.id ? { ...d, solved: nextSolved } : d))
      );
    } catch (err: unknown) {
      showToast({
        type: 'error',
        title: 'Update Failed',
        message: (err as Error).message,
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!docToDelete) return;
    try {
      await deleteStudyDocument(userId, docToDelete);
      setCloudDocs((prev) => prev.filter((d) => d.id !== docToDelete.id));
      if (previewDoc?.id === docToDelete.id) setPreviewDoc(null);
      showToast({
        type: 'success',
        title: 'Deleted',
        message: `"${docToDelete.title}" removed.`,
      });
    } catch (err: unknown) {
      showToast({
        type: 'error',
        title: 'Delete Failed',
        message: (err as Error).message,
      });
    } finally {
      setDocToDelete(null);
    }
  };

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    if (!activeTopic) {
      showToast({
        type: 'error',
        title: 'Select a Chapter',
        message: 'Select a chapter from the left sidebar first.',
      });
      e.target.value = '';
      return;
    }
    setUploadingDoc(true);
    try {
      const subj = subjectMap.get(activeTopic.subject_id);
      const paper = subj ? getSubjectPaper(subj.id, subj.name) : 'DA';
      let aiProcessedCount = 0;
      for (const rawFile of files) {
        let fileToUpload = rawFile;
        const lowerName = rawFile.name.toLowerCase();
        const isTextOrPdf =
          lowerName.endsWith('.pdf') ||
          lowerName.endsWith('.md') ||
          lowerName.endsWith('.markdown') ||
          lowerName.endsWith('.txt');

        let rawText = '';
        if (lowerName.endsWith('.pdf')) {
          const converted = await convertPdfToMarkdown(rawFile);
          rawText = converted.markdown;
        } else if (isTextOrPdf) {
          rawText = await rawFile.text();
        }

        if (isTextOrPdf && rawText.trim() && uploadCategory === 'Notes') {
          const processed = await processUploadedNotesWithGemini(
            rawText,
            rawFile.name,
            activeTopic.topic_name
          );
          if (processed.usedAi) aiProcessedCount += 1;
          const baseName = (processed.title || rawFile.name.replace(/\.[^.]+$/, ''))
            .replace(/[^a-z0-9\s_-]+/gi, '')
            .trim()
            .slice(0, 60) || 'notes';
          fileToUpload = new File([processed.processedMarkdown], `${baseName}.md`, {
            type: 'text/markdown;charset=utf-8',
          });
        } else if (lowerName.endsWith('.pdf')) {
          const mdName = rawFile.name.replace(/\.pdf$/i, '.md');
          fileToUpload = new File([rawText], mdName, {
            type: 'text/markdown;charset=utf-8',
          });
        }

        const doc = await uploadStudyDocument({
          userId,
          file: fileToUpload,
          paper,
          subjectId: activeTopic.subject_id,
          topicId: activeTopic.id,
          category: uploadCategory,
        });
        setCloudDocs((prev) => [doc, ...prev]);
        if (['md', 'markdown', 'txt'].includes(doc.file_type.toLowerCase())) {
          const text = await fileToUpload.text();
          setMdCache((prev) => ({ ...prev, [doc.id]: text }));
        }
      }
      showToast({
        type: 'success',
        title: aiProcessedCount > 0 ? 'Processed with Gemini AI & Uploaded' : 'Uploaded',
        message: `Added ${files.length} ${uploadCategory} file${files.length === 1 ? '' : 's'} to ${activeTopic.topic_name}${
          aiProcessedCount > 0 ? ` (${aiProcessedCount} structured by AI)` : ''
        }.`,
      });
      setShowUploadBar(false);
    } catch (err: unknown) {
      showToast({
        type: 'error',
        title: 'Upload Failed',
        message: (err as Error).message,
      });
    } finally {
      setUploadingDoc(false);
      e.target.value = '';
    }
  };

  const handleSaveInlineNote = async () => {
    if (!activeTopic) return;
    await updateTopic(activeTopic.id, { notes: draftNotes });
    setIsEditingInline(false);
    showToast({
      type: 'success',
      title: 'Notes Saved',
      message: `Saved notes for "${activeTopic.topic_name}".`,
    });
  };

  const handleToggleSubtopic = async (subId: string) => {
    if (!activeTopic) return;
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const updatedTree = toggleSubtopicInTree(chapterSubtopics, subId, todayStr);
    await updateTopic(activeTopic.id, { subtopic: serializeSubtopics(updatedTree) });
  };

  const handleTopicStatusChange = async (status: TopicStatus) => {
    if (!activeTopic) return;
    await updateTopic(activeTopic.id, { status });
  };

  const toggleWantToRevise = async (topic: GateTopic) => {
    const isQueued = Boolean(topic.next_revision_date);
    if (isQueued) {
      await updateTopic(topic.id, { next_revision_date: null });
      showToast({
        type: 'info',
        title: 'Removed from Revision Queue',
        message: `"${topic.topic_name}" unchecked from revisions.`,
      });
    } else {
      await updateTopic(topic.id, { next_revision_date: todayStr });
      showToast({
        type: 'success',
        title: 'Added to Revision Queue',
        message: `"${topic.topic_name}" is now marked for revision today.`,
      });
    }
  };

  const renderSubtopicList = (items: SubtopicItem[], depth = 0): React.ReactNode => {
    return items.map((sub) => (
      <div key={sub.id} className={depth > 0 ? 'pl-5 border-l border-slate-200 dark:border-slate-700 ml-2' : ''}>
        <button
          type="button"
          onClick={() => handleToggleSubtopic(sub.id)}
          className="w-full flex items-center gap-2.5 py-2 px-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left transition-colors"
        >
          <span
            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
              sub.done
                ? 'bg-emerald-500 border-emerald-500 text-white'
                : 'border-slate-300 dark:border-slate-600'
            }`}
          >
            {sub.done && <Check className="w-3 h-3" />}
          </span>
          <span
            className={`text-xs font-medium flex-1 ${
              sub.done
                ? 'line-through text-slate-400 dark:text-slate-500'
                : 'text-slate-700 dark:text-slate-200'
            }`}
          >
            {sub.title}
          </span>
          {sub.covered_date && (
            <span className="text-[10px] text-slate-400 tabular-nums">{sub.covered_date}</span>
          )}
        </button>
        {sub.children && sub.children.length > 0 && renderSubtopicList(sub.children, depth + 1)}
      </div>
    ));
  };

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  return (
    <div className="space-y-4 pb-20 md:pb-6 animate-in fade-in duration-200">
      {/* Top Header & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Study Hub
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Notes, Tests, DPPs, Practice Questions, Syllabus & Revisions organized by chapter.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Paper Filter (Separate DA & CS) */}
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
            {(['DA', 'CS'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setPaperFilter(p);
                  setSelectedSubjectId('ALL');
                  setSelectedTopicId(null);
                  setViewMode('subjects');
                }}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  paperFilter === p
                    ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          {/* Subject Filter */}
          <select
            value={selectedSubjectId}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedSubjectId(val);
              setSelectedTopicId(null);
              setViewMode(val === 'ALL' ? 'subjects' : 'chapters');
            }}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">All Subjects</option>
            {filteredSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          {/* Search */}
          <div className="relative w-full sm:w-auto">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chapter or file..."
              className="pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-52"
            />
          </div>

          {/* Upload Trigger */}
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'DPPs') setUploadCategory('DPP');
              else if (activeTab === 'Tests') setUploadCategory('Test Questions');
              else if (activeTab === 'Practice') setUploadCategory('Practice Questions');
              else setUploadCategory('Notes');
              setShowUploadBar((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Upload
          </button>
        </div>
      </div>

      {/* Collapsible Upload Bar */}
      {showUploadBar && (
        <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Upload to {activeTopic ? activeTopic.topic_name : 'selected chapter'}:
            </span>
            <select
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value as StudyDocCategory)}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              <option value="Notes">Notes</option>
              <option value="DPP">DPP</option>
              <option value="Practice Questions">Practice Questions</option>
              <option value="Test Questions">Test Questions</option>
            </select>
          </div>
          <DropZone
            accept=".md,.markdown,.txt,.pdf,.png,.jpg,.jpeg,.webp"
            multiple
            disabled={uploadingDoc || !activeTopic}
            onFiles={(files) => {
              void handleUploadFiles({ target: { files } } as unknown as React.ChangeEvent<HTMLInputElement>);
            }}
            className="flex items-center gap-2 rounded-lg p-0.5 transition-all"
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".md,.markdown,.txt,.pdf,.png,.jpg,.jpeg,.webp"
              onChange={handleUploadFiles}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingDoc || !activeTopic}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold"
              title="Click or drag & drop files here"
            >
              {uploadingDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{uploadingDoc ? 'Uploading...' : 'Select / Drop Files'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowUploadBar(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </DropZone>

          <details className="w-full pt-2 border-t border-indigo-200/60 dark:border-slate-800">
            <summary className="cursor-pointer text-[11px] font-bold text-indigo-700 dark:text-indigo-300 select-none">
              Markdown (.md) Format Samples (Notes · DPP · PYQ)
            </summary>
            <div className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {(
                [
                  { label: 'Notes .md Sample', text: MD_SAMPLE_NOTES },
                  { label: 'DPP .md Sample', text: MD_SAMPLE_DPP },
                  { label: 'PYQ .md Sample', text: MD_SAMPLE_PYQ },
                ] as const
              ).map((s) => (
                <div key={s.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span>{s.label}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(s.text);
                        showToast({ type: 'success', title: 'Copied Sample', message: `${s.label} copied to clipboard.` });
                      }}
                      className="px-2 py-0.5 rounded bg-indigo-600 text-white"
                    >
                      Copy
                    </button>
                  </div>
                  <pre className="text-[10px] font-mono whitespace-pre-wrap bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-2 max-h-36 overflow-y-auto">
                    {s.text}
                  </pre>
                </div>
              ))}
            </div>
          </details>
        </div>
      )}

      {/* Drill-Down Navigation Breadcrumb when inside Chapters or Workspace */}
      {viewMode !== 'subjects' && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (viewMode === 'workspace') {
                setViewMode('chapters');
                setPreviewDoc(null);
                setViewingInlineNote(false);
              } else {
                setViewMode('subjects');
                setSelectedSubjectId('ALL');
                setSelectedTopicId(null);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {viewMode === 'workspace' ? 'All Chapters' : 'All Subjects'}
          </button>
          {selectedSubjectId !== 'ALL' && (
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {subjectMap.get(selectedSubjectId)?.name}
            </span>
          )}
        </div>
      )}

      {viewMode === 'subjects' ? (
        /* LEVEL 1: GATE Score Predictor + Subjects Grid */
        <div className="space-y-4">
          {subjects.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Predicted GATE Score</div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                    {predictor.predictedScore} / 100
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Target className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Burn-Down Pace Needed</div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                    {predictor.pacePerDay} topics/day
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Remaining Syllabus</div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                    {predictor.remainingTopics} topics · {predictor.daysLeft}d left
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSubjectToEdit(null);
                      setIsSubjectModalOpen(true);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold"
                  >
                    + Subject
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSeedModalOpen(true)}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Presets
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredSubjects.length === 0 ? (
              <div className="col-span-full py-12 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <p>No {paperFilter} subjects added yet.</p>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSubjectToEdit(null);
                      setIsSubjectModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                  >
                    + Add Subject
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSeedModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    Load Preset Subjects
                  </button>
                </div>
              </div>
            ) : (
            filteredSubjects.map((s) => {
              const subjTopics = topics.filter((t) => t.subject_id === s.id);
              const completedCount = subjTopics.filter((t) => t.status === 'Completed').length;
              const pct =
                subjTopics.length > 0
                  ? Math.round((completedCount / subjTopics.length) * 100)
                  : 0;
              const mono = s.name
                .replace(/[^A-Za-z0-9]/g, '')
                .slice(0, 2)
                .toUpperCase() || 'SU';
              const sPaper = getSubjectPaper(s.id, s.name);
              const weightage = getSubjectWeightage(s.name, sPaper);

              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedSubjectId(s.id);
                    setSelectedTopicId(null);
                    setSubjectSubTab('chapters');
                    setViewMode('chapters');
                  }}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 hover:shadow-sm transition-all flex items-center justify-between gap-3 text-left group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-indigo-950/60 border border-sky-200/80 dark:border-indigo-800/70 text-sky-700 dark:text-indigo-300 font-bold text-xs flex items-center justify-center shrink-0">
                      {mono}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {s.name}
                      </div>
                      <div className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 mt-0.5 tabular-nums">
                        {sPaper} · {weightage.marksRange}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="w-14 text-right">
                      <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                        {pct}%
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-0.5">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 transition-colors" />
                  </div>
                </button>
              );
            })
          )}
          </div>
        </div>
      ) : viewMode === 'chapters' ? (
        /* LEVEL 2: Subject View with Chapters | Official Syllabus & Weightage Tabs */
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
          <div className="border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 overflow-x-auto">
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => setSubjectSubTab('chapters')}
                className={`py-3.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  subjectSubTab === 'chapters'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Chapters ({filteredTopics.length})
              </button>
              <button
                type="button"
                onClick={() => setSubjectSubTab('syllabus')}
                className={`py-3.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  subjectSubTab === 'syllabus'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Official Syllabus &amp; Weightage
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setTopicToEdit(null);
                setIsAddTopicOpen(true);
              }}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0"
            >
              + Add Chapter
            </button>
          </div>

          <div className="p-4 sm:p-6">
            {subjectSubTab === 'syllabus' ? (
              /* Official GATE Syllabus & Weightage for Selected Subject */
              (() => {
                const subj = subjectMap.get(selectedSubjectId);
                const sName = subj?.name || 'Subject';
                const sPaper = subj ? getSubjectPaper(subj.id, subj.name) : 'CS';
                const weightage = getSubjectWeightage(sName, sPaper);
                const officialSections = findOfficialSectionsForSubject(sName, sPaper);
                const existingNames = new Set(
                  filteredTopics.map((t) => t.topic_name.trim().toLowerCase())
                );

                return (
                  <div className="space-y-5">
                    {/* GATE Weightage Card + Upload .md */}
                    <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                            GATE {sPaper} Weightage
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-600 text-white">
                            {weightage.priority} Priority
                          </span>
                        </div>
                        <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {weightage.marksRange} <span className="text-xs font-normal text-slate-500">out of 100 Marks</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {weightage.note}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          ref={syllabusMdInputRef}
                          type="file"
                          accept=".md,.markdown,.txt"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file || !subj) return;
                            const content = await file.text();
                            const next = {
                              ...subjectSyllabusMdMap,
                              [subj.id]: {
                                title: file.name.replace(/\.[^/.]+$/, ''),
                                content,
                              },
                            };
                            setSubjectSyllabusMdMap(next);
                            try {
                              localStorage.setItem(SUBJECT_SYLLABUS_MD_KEY, JSON.stringify(next));
                            } catch {
                              // ignore
                            }
                            showToast({
                              type: 'success',
                              title: 'Syllabus .md Uploaded',
                              message: `Saved "${file.name}" for ${subj.name}.`,
                            });
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => syllabusMdInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          Upload .md
                        </button>
                      </div>
                    </div>

                    {/* Uploaded Custom .md Syllabus / Weightage File */}
                    {subj && subjectSyllabusMdMap[subj.id] && (
                      <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                          <div>
                            <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                              UPLOADED SYLLABUS (.MD)
                            </div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {subjectSyllabusMdMap[subj.id].title}
                            </h3>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                navigate('/reader', {
                                  state: {
                                    title: subjectSyllabusMdMap[subj.id].title,
                                    subtitle: `${subj.name} • Syllabus & Weightage`,
                                    markdown: subjectSyllabusMdMap[subj.id].content,
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              Read Book
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const next = { ...subjectSyllabusMdMap };
                                delete next[subj.id];
                                setSubjectSyllabusMdMap(next);
                                try {
                                  localStorage.setItem(SUBJECT_SYLLABUS_MD_KEY, JSON.stringify(next));
                                } catch {
                                  // ignore
                                }
                              }}
                              className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30"
                              title="Remove uploaded .md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        <div className="overflow-x-auto">
                          <MarkdownRenderer text={subjectSyllabusMdMap[subj.id].content} />
                        </div>
                      </div>
                    )}

                    {/* Official GATE Syllabus Sections */}
                    {officialSections.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        No exact official GATE section matched "{sName}". You can still view all sections in Study Hub Syllabus.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Official GATE {sPaper} Syllabus
                          </h3>
                          <span className="text-[11px] text-slate-400">
                            Click + Add to study any topic in Chapters
                          </span>
                        </div>

                        {officialSections.map((sec) => (
                          <div
                            key={`${sPaper}-${sec.sectionNumber}-${sec.title}`}
                            className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 space-y-3"
                          >
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: sec.color }}
                              />
                              Section {sec.sectionNumber}: {sec.title}
                            </div>

                            <div className="space-y-3">
                              {sec.groups.map((g, gi) => (
                                <div key={gi} className="space-y-1.5">
                                  {g.label && (
                                    <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                                      {g.label}
                                    </div>
                                  )}
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    {g.items.map((item) => {
                                      const isTracked = existingNames.has(item.trim().toLowerCase());
                                      return (
                                        <div
                                          key={item}
                                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 text-xs"
                                        >
                                          <span className="text-slate-700 dark:text-slate-200 leading-snug">
                                            {item}
                                          </span>
                                          {isTracked ? (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                                              <Check className="w-3 h-3" /> In Chapters
                                            </span>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={async () => {
                                                if (!subj) return;
                                                await addTopic({
                                                  subject_id: subj.id,
                                                  topic_name: item,
                                                  subtopic: null,
                                                  status: 'Not Started',
                                                  confidence: 3,
                                                  pyqs_solved: 0,
                                                  study_hours: 0,
                                                  covered_date: null,
                                                  notes: null,
                                                });
                                                showToast({
                                                  type: 'success',
                                                  title: 'Chapter Added',
                                                  message: `Added "${item}" to ${subj.name} Chapters.`,
                                                });
                                              }}
                                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold shrink-0"
                                            >
                                              <Plus className="w-3 h-3" /> Add
                                            </button>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              /* Chapters Grid (Drag & Drop Reorderable) */
              <div className="space-y-2.5">
                {filteredTopics.length > 1 && (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    Drag any chapter card (or use arrows) to change its order.
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredTopics.length === 0 ? (
              <div className="col-span-full py-16 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                No chapters in this subject yet.
              </div>
            ) : (
              filteredTopics.map((t, idx) => {
                const chNum = String(idx + 1).padStart(2, '0');
                const tDocs = cloudDocs.filter((d) => d.topic_id === t.id);
                const notesC = tDocs.filter((d) => d.category === 'Notes').length;
                const dppC = tDocs.filter((d) => d.category === 'DPP').length;
                const testC = tDocs.filter((d) => d.category === 'Test Questions').length;
                const isDragging = draggedTopicId === t.id;
                const isDragOver = dragOverTopicId === t.id && draggedTopicId !== t.id;
                return (
                  <div
                    key={t.id}
                    data-chapter-id={t.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedTopicId(t.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', t.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverTopicId !== t.id) setDragOverTopicId(t.id);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node) && dragOverTopicId === t.id) {
                        setDragOverTopicId(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const src = draggedTopicId || e.dataTransfer.getData('text/plain');
                      reorderChapters(src, t.id);
                      setDraggedTopicId(null);
                      setDragOverTopicId(null);
                    }}
                    onDragEnd={() => {
                      setDraggedTopicId(null);
                      setDragOverTopicId(null);
                    }}
                    onClick={() => {
                      setSelectedTopicId(t.id);
                      setViewMode('workspace');
                      setPreviewDoc(null);
                      setViewingInlineNote(false);
                    }}
                    className={`p-4 rounded-2xl bg-white dark:bg-slate-900 border transition-all flex items-center justify-between gap-2 text-left group cursor-pointer ${
                      isDragging
                        ? 'opacity-45 border-indigo-400 scale-[0.98]'
                        : isDragOver
                        ? 'border-indigo-500 ring-2 ring-indigo-500/30 shadow-md'
                        : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 hover:shadow-sm'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <span
                        className="mt-1 p-1 -ml-1 text-slate-300 dark:text-slate-600 group-hover:text-slate-500 cursor-grab active:cursor-grabbing shrink-0 touch-none"
                        title="Drag to reorder"
                        onClick={(e) => e.stopPropagation()}
                        onTouchStart={(e) => {
                          e.stopPropagation();
                          setDraggedTopicId(t.id);
                          setDragOverTopicId(t.id);
                        }}
                        onTouchMove={(e) => {
                          const touch = e.touches[0];
                          if (!touch) return;
                          const el = document.elementFromPoint(touch.clientX, touch.clientY);
                          const card = el?.closest('[data-chapter-id]') as HTMLElement | null;
                          const overId = card?.getAttribute('data-chapter-id');
                          if (overId && overId !== dragOverTopicId) {
                            setDragOverTopicId(overId);
                          }
                        }}
                        onTouchEnd={(e) => {
                          e.stopPropagation();
                          if (draggedTopicId && dragOverTopicId && draggedTopicId !== dragOverTopicId) {
                            reorderChapters(draggedTopicId, dragOverTopicId);
                          }
                          setDraggedTopicId(null);
                          setDragOverTopicId(null);
                        }}
                      >
                        <GripVertical className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 space-y-1.5 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-block px-2 py-0.5 rounded bg-sky-50 dark:bg-indigo-950/60 text-sky-700 dark:text-indigo-300 text-[10px] font-bold tracking-wide tabular-nums">
                            CH - {chNum}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleWantToRevise(t);
                            }}
                            title={t.next_revision_date ? 'Marked for revision (click to uncheck)' : 'Checkmark to add to revision queue'}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors ${
                              t.next_revision_date
                                ? 'bg-emerald-50 dark:bg-emerald-900/40 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-indigo-400 hover:text-indigo-600'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                            {t.next_revision_date ? 'Revise ✓' : 'Revise'}
                          </button>
                        </div>
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {t.topic_name}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          Notes: {notesC} • DPPs: {dppC} • Tests: {testC}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <div
                        className="flex flex-col opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveChapterByOffset(t.id, -1)}
                          title="Move earlier"
                          className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 disabled:opacity-25"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === filteredTopics.length - 1}
                          onClick={() => moveChapterByOffset(t.id, 1)}
                          title="Move later"
                          className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 disabled:opacity-25"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 shrink-0 transition-colors" />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
            )}
          </div>
        </div>
      ) : (
      /* LEVEL 3: Main Two-Column Chapter + Content Layout */
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
        {/* Mobile Compact Chapter Switcher */}
        <div className="lg:hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
          <button
            type="button"
            onClick={() => setMobileChapterOpen((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="shrink-0 px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold tabular-nums">
                CH - {String(Math.max(1, filteredTopics.findIndex((t) => t.id === activeTopic?.id) + 1)).padStart(2, '0')}
              </span>
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                {activeTopic?.topic_name || 'Select Chapter'}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
              Chapters
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${mobileChapterOpen ? 'rotate-180' : ''}`} />
            </span>
          </button>

          {mobileChapterOpen && (
            <div className="border-t border-slate-100 dark:border-slate-800 max-h-60 overflow-y-auto p-1.5 space-y-0.5">
              {filteredTopics.map((t, idx) => {
                const isActive = activeTopic?.id === t.id;
                const chNum = String(idx + 1).padStart(2, '0');
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTopicId(t.id);
                      setMobileChapterOpen(false);
                      setPreviewDoc(null);
                      setViewingInlineNote(false);
                      setIsEditingInline(false);
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-xs ${
                      isActive
                        ? 'bg-sky-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="text-[10px] font-bold tabular-nums opacity-75">CH - {chNum}</span>
                    <span className="truncate">{t.topic_name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Left Sidebar: ALL CHAPTERS (Desktop) */}
        <aside className="hidden lg:block lg:col-span-4 xl:col-span-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs lg:sticky lg:top-20">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider uppercase text-slate-600 dark:text-slate-400">
              ALL CHAPTERS
            </span>
            <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
              {filteredTopics.length}
            </span>
          </div>

          <div className="max-h-[340px] lg:max-h-[calc(100vh-14rem)] overflow-y-auto divide-y divide-slate-100/70 dark:divide-slate-800/60 p-1.5 space-y-0.5">
            {filteredTopics.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No chapters found. Add topics in GATE Study or Syllabus first.
              </div>
            ) : (
              filteredTopics.map((t, idx) => {
                const isActive = activeTopic?.id === t.id;
                const chNum = String(idx + 1).padStart(2, '0');
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTopicId(t.id);
                      setPreviewDoc(null);
                      setViewingInlineNote(false);
                      setIsEditingInline(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-all border-l-[3px] ${
                      isActive
                        ? 'bg-sky-50/90 dark:bg-indigo-950/50 border-l-indigo-600 text-slate-900 dark:text-white font-semibold'
                        : 'border-l-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span
                      className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide tabular-nums border ${
                        isActive
                          ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 border-indigo-200 dark:border-indigo-700'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200/80 dark:border-slate-700'
                      }`}
                    >
                      CH - {chNum}
                    </span>
                    <span className="text-xs leading-snug truncate flex-1">{t.topic_name}</span>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Content Pane: Horizontal Tabs + Cards */}
        <section className="lg:col-span-8 xl:col-span-9 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden min-h-[480px]">
          {/* Horizontal Underline Tabs */}
          <div className="border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 overflow-x-auto">
            <div className="flex items-center gap-5 sm:gap-7 min-w-max">
              {HUB_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                const count =
                  tab.id === 'All'
                    ? tabCounts.allCount
                    : tab.id === 'Notes'
                    ? tabCounts.notesCount
                    : tab.id === 'Tests'
                    ? tabCounts.testsCount
                    : tab.id === 'DPPs'
                    ? tabCounts.dppCount
                    : tab.id === 'Practice'
                    ? tabCounts.practiceCount
                    : tab.id === 'Formulas'
                    ? tabCounts.formulasCount
                    : tab.id === 'Mistakes'
                    ? tabCounts.mistakesCount
                    : null;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setPreviewDoc(null);
                      setViewingInlineNote(false);
                    }}
                    className={`py-3.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                      isActive
                        ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
                        : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>
                      <tab.Icon className="w-3.5 h-3.5" />
                    </span>
                    <span>{tab.label}</span>
                    {count !== null && count > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] tabular-nums ${
                          isActive
                            ? 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-6">
            {!activeTopic ? (
              <div className="py-16 text-center text-xs text-slate-400">
                Select a chapter on the left to view Notes, Tests, DPPs, Practice Questions, Syllabus & Revisions.
              </div>
            ) : previewDoc ? (
              /* Inline Markdown / Quiz Previewer */
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      {CATEGORY_META[previewDoc.category].badge}
                    </span>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                      {previewDoc.title}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    {previewDoc.category !== 'Notes' &&
                      parseMdQuestions(mdCache[previewDoc.id] || '').length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewMode((m) => (m === 'quiz' ? 'read' : 'quiz'))
                            }
                            className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                          >
                            {previewMode === 'quiz' ? 'Read Mode' : 'Interactive Quiz'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLaunchCbtFromDoc(previewDoc)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                          >
                            <MonitorPlay className="w-3.5 h-3.5" />
                            Solve in CBT
                          </button>
                        </>
                      )}
                    {previewMode === 'read' && mdCache[previewDoc.id] !== undefined && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate('/reader', {
                            state: {
                              title: previewDoc.title,
                              subtitle: activeTopic.topic_name,
                              markdown: mdCache[previewDoc.id],
                            },
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        Read Book
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Back to List
                    </button>
                  </div>
                </div>

                {loadingDocId === previewDoc.id ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading content...
                  </div>
                ) : previewMode === 'quiz' ? (
                  <MdQuizRunner
                    questions={parseMdQuestions(mdCache[previewDoc.id] || '')}
                  />
                ) : (
                  <div className="prose prose-sm dark:prose-invert max-w-none overflow-x-auto">
                    <MarkdownRenderer text={mdCache[previewDoc.id] || ''} />
                  </div>
                )}
              </div>
            ) : viewingInlineNote ? (
              /* Inline Chapter Summary Notes Viewer / Editor */
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                      CHAPTER NOTES
                    </span>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                      {activeTopic.topic_name} — Summary Notes
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!isEditingInline && activeTopic.notes?.trim() && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate('/reader', {
                            state: {
                              title: `${activeTopic.topic_name} — Notes`,
                              subtitle: activeSubject?.name,
                              markdown: activeTopic.notes || '',
                            },
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                      >
                        <BookOpen className="w-3.5 h-3.5" /> Read Book
                      </button>
                    )}
                    {isEditingInline ? (
                      <button
                        type="button"
                        onClick={handleSaveInlineNote}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        <Save className="w-3.5 h-3.5" /> Save
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftNotes(activeTopic.notes || '');
                          setIsEditingInline(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setViewingInlineNote(false);
                        setIsEditingInline(false);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      Back
                    </button>
                  </div>
                </div>
                {isEditingInline ? (
                  <textarea
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    rows={14}
                    placeholder="Write Markdown & LaTeX ($...$) notes for this chapter..."
                    className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <MarkdownRenderer text={activeTopic.notes || '_No summary notes yet._'} />
                  </div>
                )}
              </div>
            ) : activeTab === 'Syllabus' ? (
              /* Syllabus Tab */
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {activeTopic.topic_name} — Syllabus
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {activeSubject?.name} · {subtopicStats.done}/{subtopicStats.total} subtopics completed
                    </p>
                  </div>
                  <select
                    value={activeTopic.status}
                    onChange={(e) => handleTopicStatusChange(e.target.value as TopicStatus)}
                    className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <option value="Not Started">Not Started</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>

                {chapterSubtopics.length > 0 ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-800">
                    {renderSubtopicList(chapterSubtopics)}
                  </div>
                ) : (
                  <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-400">
                    No subtopics added for this chapter yet.
                  </div>
                )}

                {matchingSyllabusSections.length > 0 && (
                  <div className="space-y-3 pt-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Official GATE Syllabus Reference
                    </h3>
                    {matchingSyllabusSections.map((sec) => (
                      <div
                        key={sec.title}
                        className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-2"
                      >
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          {sec.title}
                        </div>
                        {sec.groups.map((g, gi) => (
                          <div key={gi} className="text-xs text-slate-600 dark:text-slate-400">
                            {g.label && (
                              <span className="font-semibold text-slate-700 dark:text-slate-300">
                                {g.label}:{' '}
                              </span>
                            )}
                            {g.items.join(' • ')}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : activeTab === 'Revisions' ? (
              /* Revisions Tab */
              <div className="space-y-4">
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {activeTopic.topic_name}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 tabular-nums">
                        {activeTopic.revision_count || 0} Revisions
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        Next Revision:{' '}
                        <strong className="text-slate-700 dark:text-slate-200 tabular-nums">
                          {activeTopic.next_revision_date
                            ? format(parseISO(activeTopic.next_revision_date), 'dd MMM yyyy')
                            : 'Not scheduled'}
                        </strong>
                      </span>
                      {activeTopic.next_revision_date &&
                        activeTopic.next_revision_date <= todayStr && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                            {activeTopic.next_revision_date < todayStr ? 'Overdue' : 'Due Today'}
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleWantToRevise(activeTopic)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                        activeTopic.next_revision_date
                          ? 'bg-emerald-50 dark:bg-emerald-900/30 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {activeTopic.next_revision_date ? 'In Revision Queue' : 'Mark to Revise'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryTopic(activeTopic)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <History className="w-3.5 h-3.5" />
                      History
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        markTopicRevised(activeTopic.id);
                        showToast({
                          type: 'success',
                          title: 'Marked Revised',
                          message: `Scheduled next spaced revision for "${activeTopic.topic_name}".`,
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Mark Revised
                    </button>
                  </div>
                </div>

                {/* Current Stage Action Plan + 6-Stage GATE Revision Roadmap */}
                {(() => {
                  const stage = getRevisionStage(activeTopic.revision_count || 0);
                  return (
                    <div className="space-y-3">
                      <div className="p-4 rounded-2xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/30 space-y-1">
                        <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                          Next Step: {stage.title} — {stage.timing}
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {stage.action}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {REVISION_STAGES.map((st) => {
                          const completed = (activeTopic.revision_count || 0) >= st.stageNumber;
                          const isCurrent = st.stageNumber === stage.stageNumber;
                          return (
                            <div
                              key={st.stageNumber}
                              className={`p-3 rounded-xl border text-xs space-y-1 ${
                                isCurrent
                                  ? 'border-indigo-400 dark:border-indigo-600 bg-white dark:bg-slate-900 shadow-2xs'
                                  : completed
                                  ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 opacity-80'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 opacity-75'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-slate-800 dark:text-slate-100">
                                  {st.title} · {st.timing}
                                </span>
                                {completed && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                {st.action}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : activeTab === 'Formulas' ? (
              /* Formulas Tab */
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {activeSubject?.name || activeTopic.topic_name} — Formulas
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Quick-recall formulas & flashcards for this subject.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddFormulaOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Formula
                  </button>
                </div>

                {chapterFormulas.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    No formulas added for {activeSubject?.name || 'this subject'} yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {chapterFormulas.map((card) => (
                      <div
                        key={card.id}
                        className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                            <Bookmark className="w-4 h-4 text-indigo-500 shrink-0" />
                            <MathText text={card.front_prompt} />
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleFlashcardReview(card.id)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                !card.needs_review
                                  ? 'bg-emerald-50 dark:bg-emerald-900/30 border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {!card.needs_review ? 'Reviewed' : 'Mark Reviewed'}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteFlashcard(card.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="pl-6 text-xs text-slate-600 dark:text-slate-300">
                          <MarkdownRenderer text={card.back_answer} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : activeTab === 'Mistakes' ? (
              /* Mistakes Tab */
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {activeSubject?.name || activeTopic.topic_name} — Mistake Log
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Track conceptual gaps, silly errors & fixes.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddMistakeOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" /> Log Mistake
                  </button>
                </div>

                {chapterMistakes.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    No mistakes logged for {activeSubject?.name || 'this subject'} yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {chapterMistakes.map((m) => (
                      <div
                        key={m.id}
                        className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                                <AlertTriangle className="w-3 h-3" />
                                {m.category}
                              </span>
                              {m.is_resolved && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                                  Resolved
                                </span>
                              )}
                            </div>
                            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                              <MathText text={m.title} />
                            </h3>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleMistakeResolved(m.id)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                m.is_resolved
                                  ? 'bg-emerald-50 dark:bg-emerald-900/30 border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {m.is_resolved ? 'Resolved' : 'Mark Resolved'}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteMistake(m.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {m.fix_note && (
                          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-600 dark:text-slate-300">
                            <MathText text={m.fix_note} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              /* Cards List for All / Notes / Tests / DPPs / Practice */
              <div className="space-y-3">
                {/* Inline Chapter Summary Notes Card */}
                {(activeTab === 'All' || activeTab === 'Notes') && (
                  <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex items-start gap-4">
                    <div className="w-12 h-12 rounded-xl bg-sky-100 dark:bg-sky-900/40 border border-sky-200 dark:border-sky-800 flex items-center justify-center shrink-0">
                      <FileText className="w-6 h-6 text-sky-600 dark:text-sky-400" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
                          NOTES • CHAPTER SUMMARY
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {activeTopic.topic_name}: Summary Notes
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {activeTopic.notes?.trim() && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate('/reader', {
                                state: {
                                  title: `${activeTopic.topic_name} — Notes`,
                                  subtitle: activeSubject?.name,
                                  markdown: activeTopic.notes || '',
                                },
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            Read Book
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setViewingInlineNote(true);
                            setIsEditingInline(!activeTopic.notes?.trim());
                            setDraftNotes(activeTopic.notes || '');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {activeTopic.notes?.trim() ? 'View / Edit' : 'Write Note'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Saved CBT Tests matching this chapter */}
                {(activeTab === 'All' || activeTab === 'Tests') &&
                  chapterCbtTests.map((t) => (
                    <div
                      key={t.id}
                      className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex items-start gap-4"
                    >
                      <div className="w-12 h-12 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center shrink-0">
                        <Award className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                      </div>
                      <div className="flex-1 min-w-0 space-y-2.5">
                        <div>
                          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
                            CBT TEST • {t.questions.length} Qs • {t.totalMinutes} Mins • Attempts: {t.attemptCount}
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {t.testTitle}
                          </h3>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleLaunchSavedCbt(t)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold ${
                              t.attemptCount > 0
                                ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/60'
                                : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                            }`}
                          >
                            {t.attemptCount > 0 ? (
                              <RotateCcw className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                            {t.attemptCount > 0 ? 'Reattempt' : 'Start Test'}
                          </button>
                          {t.syllabus && (
                            <button
                              type="button"
                              onClick={() => setSyllabusModalTest(t)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              View Syllabus
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}

                {/* Uploaded Study Documents (Notes / DPPs / Practice / Test Questions) */}
                {visibleDocs.map((doc) => {
                  const meta = CATEGORY_META[doc.category];
                  const Icon = meta.Icon;
                  const isMd = ['md', 'markdown', 'txt'].includes(doc.file_type.toLowerCase());
                  const dateLabel = doc.created_at
                    ? format(new Date(doc.created_at), 'dd MMM')
                    : '';

                  return (
                    <div
                      key={doc.id}
                      className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex items-start gap-4"
                    >
                      <div
                        className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 ${meta.iconBg}`}
                      >
                        <Icon className={`w-6 h-6 ${meta.iconColor}`} />
                      </div>

                      <div className="flex-1 min-w-0 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
                              <span>{meta.badge}</span>
                              {dateLabel && <span>• {dateLabel}</span>}
                              <span>• {formatFileSize(doc.file_size)}</span>
                              {doc.solved && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-[10px]">
                                  <CheckCircle2 className="w-3 h-3" /> Solved
                                </span>
                              )}
                            </div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                              {doc.title}
                            </h3>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {isMd && doc.category === 'Notes' && (
                            <button
                              type="button"
                              onClick={() =>
                                navigate('/reader', {
                                  state: {
                                    title: doc.title,
                                    subtitle: activeTopic.topic_name,
                                    markdown: mdCache[doc.id],
                                    storagePath: mdCache[doc.id] === undefined ? doc.storage_path : undefined,
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              Read Book
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleViewDoc(doc)}
                            disabled={loadingDocId === doc.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                          >
                            {loadingDocId === doc.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                            {doc.category === 'Notes' ? 'View Note' : 'View / Solve'}
                          </button>

                          {isMd && doc.category !== 'Notes' && (
                            <button
                              type="button"
                              onClick={() => handleLaunchCbtFromDoc(doc)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
                            >
                              <MonitorPlay className="w-3.5 h-3.5" />
                              Solve in CBT
                            </button>
                          )}

                          {doc.category !== 'Notes' && (
                            <button
                              type="button"
                              onClick={() => handleToggleSolved(doc)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                                doc.solved
                                  ? 'bg-emerald-50 dark:bg-emerald-900/30 border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {doc.solved ? 'Solved' : 'Mark Solved'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDownloadDoc(doc)}
                            title="Download"
                            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDocToDelete(doc)}
                            title="Delete"
                            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-slate-500 hover:text-rose-600 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Matched PYQs from Uploaded PYQ Bank (.md / papers) */}
                {(activeTab === 'All' || activeTab === 'Practice') && chapterPyqs.length > 0 && (
                  <div className="p-4 rounded-2xl border border-amber-500/35 bg-amber-500/5 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-xs font-extrabold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                        <Award className="w-4 h-4" />
                        <span>
                          GATE PYQs Asked on "{activeTopic.topic_name}" ({chapterPyqs.length})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const session: CbtSession = {
                            testTitle: `PYQs: ${activeTopic.topic_name} (${chapterPyqs.length} Qs)`,
                            totalMinutes: Math.max(5, chapterPyqs.length * 3),
                            questions: chapterPyqs.map((p, idx) => ({
                              id: p.id,
                              number: idx + 1,
                              type: p.options.length > 0 ? 'MCQ' : 'NAT',
                              marks: idx % 2 === 0 ? 1 : 2,
                              subject: p.subject || activeSubject?.name,
                              prompt: `[${/^gate\b/i.test(p.year) ? p.year : `GATE ${p.year}`}] ${p.question}`,
                              options: p.options.slice(0, 4).map((o, oi) => ({
                                key: ['A', 'B', 'C', 'D'][oi] || String(oi + 1),
                                text: o.replace(/^\(?[A-D][.)]\s*/i, ''),
                              })),
                              correctAnswer: p.correctAnswer,
                              explanation: p.explanation,
                            })),
                          };
                          navigate('/cbt/exam', { state: { session } });
                        }}
                        className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
                      >
                        Practice as CBT
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {chapterPyqs.map((p, idx) => {
                        const open = !!revealedPyqIds[p.id];
                        const yrLabel = /^gate\b/i.test(p.year) ? p.year : `GATE ${p.year}`;
                        return (
                          <div
                            key={p.id}
                            className="p-3 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                                {yrLabel} {p.paper && p.paper !== 'BOTH' ? `(${p.paper})` : ''} · {p.topic}
                              </span>
                              <span className="text-[10px] text-slate-400">Q{idx + 1}</span>
                            </div>
                            <p className="font-semibold text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">
                              {p.question}
                            </p>
                            {p.options.length > 0 && (
                              <ul className="space-y-1 pl-1 text-[11px] text-slate-600 dark:text-slate-300">
                                {p.options.map((opt, oi) => (
                                  <li key={oi}>{opt}</li>
                                ))}
                              </ul>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedPyqIds((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                              }
                              className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                            >
                              {open ? 'Hide Answer & Explanation' : 'Show Official Answer & Explanation'}
                            </button>
                            {open && (
                              <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-1 text-[11px]">
                                <div className="font-bold text-emerald-700 dark:text-emerald-300">
                                  Answer: {p.correctAnswer}
                                </div>
                                <div className="text-slate-700 dark:text-slate-200 leading-relaxed">
                                  {p.explanation}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {visibleDocs.length === 0 &&
                  !(activeTab === 'All' || activeTab === 'Notes') &&
                  !(activeTab === 'Tests' && chapterCbtTests.length > 0) &&
                  !(activeTab === 'Practice' && chapterPyqs.length > 0) && (
                    <div className="py-12 text-center text-xs text-slate-400">
                      No {activeTab} uploaded for "{activeTopic.topic_name}" yet. Click{' '}
                      <strong className="text-indigo-500">+ Upload</strong> to add one.
                    </div>
                  )}
              </div>
            )}
          </div>
        </section>
      </div>
      )}

      {/* CBT Syllabus Modal */}
      {syllabusModalTest && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSyllabusModalTest(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {syllabusModalTest.testTitle} — Syllabus
              </h3>
              <button
                type="button"
                onClick={() => setSyllabusModalTest(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
              {syllabusModalTest.syllabus}
            </p>
          </div>

          <details className="w-full pt-2 border-t border-indigo-200/60 dark:border-slate-800">
            <summary className="cursor-pointer text-[11px] font-bold text-indigo-700 dark:text-indigo-300 select-none">
              Markdown (.md) Format Samples (Notes · DPP · PYQ)
            </summary>
            <div className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {(
                [
                  { label: 'Notes .md Sample', text: MD_SAMPLE_NOTES },
                  { label: 'DPP .md Sample', text: MD_SAMPLE_DPP },
                  { label: 'PYQ .md Sample', text: MD_SAMPLE_PYQ },
                ] as const
              ).map((s) => (
                <div key={s.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span>{s.label}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(s.text);
                        showToast({ type: 'success', title: 'Copied Sample', message: `${s.label} copied to clipboard.` });
                      }}
                      className="px-2 py-0.5 rounded bg-indigo-600 text-white"
                    >
                      Copy
                    </button>
                  </div>
                  <pre className="text-[10px] font-mono whitespace-pre-wrap bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-2 max-h-36 overflow-y-auto">
                    {s.text}
                  </pre>
                </div>
              ))}
            </div>
          </details>
        </div>
      )}

      {/* Revision History Modal */}
      <RevisionHistoryModal
        topic={historyTopic}
        onClose={() => setHistoryTopic(null)}
      />

      {/* Add Formula Modal */}
      <AddCardModal
        isOpen={isAddFormulaOpen}
        onClose={() => setIsAddFormulaOpen(false)}
        defaultSubjectId={activeTopic?.subject_id}
      />

      {/* Add Mistake Modal */}
      <AddMistakeModal
        isOpen={isAddMistakeOpen}
        onClose={() => setIsAddMistakeOpen(false)}
      />

      {/* Delete Confirm Modal */}
      <ConfirmModal
        isOpen={Boolean(docToDelete)}
        onClose={() => setDocToDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete File?"
        message={`Are you sure you want to delete "${docToDelete?.title || ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
      />

      {/* Merged Subject & Topic Modals */}
      <SubjectModal
        isOpen={isSubjectModalOpen}
        onClose={() => setIsSubjectModalOpen(false)}
        isEditing={Boolean(subjectToEdit)}
        initialName={subjectToEdit?.name}
        initialColor={subjectToEdit?.color}
        onAdd={async (name, color) => {
          await addSubject(name, color);
          return null;
        }}
        onUpdate={
          subjectToEdit
            ? (name, color) => updateSubject(subjectToEdit.id, name, color)
            : undefined
        }
      />
      <SeedSubjectsModal
        isOpen={isSeedModalOpen}
        onClose={() => setIsSeedModalOpen(false)}
        onSeed={seedPresetSubjects}
      />
      <AddTopicModal
        isOpen={isAddTopicOpen}
        onClose={() => setIsAddTopicOpen(false)}
        topicToEdit={topicToEdit}
        defaultSubjectId={selectedSubjectId !== 'ALL' ? selectedSubjectId : undefined}
      />
    </div>
  );
};
