import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MarkdownRenderer } from '../components/common/MarkdownRenderer';
import { QrHandoffModal } from '../components/common/QrHandoffModal';
import { GateCalculatorModal } from '../components/common/GateCalculatorModal';
import { ReaderBoardOverlay } from '../components/reader/ReaderBoardOverlay';
import { useAuth } from '../context/AuthContext';
import { useWakeLock } from '../hooks/useWakeLock';
import { pullCloudState, pushCloudState } from '../lib/cloudSync';
import { fetchStudyDocumentText, updateStudyDocumentText } from '../lib/studyDocuments';
import { apiUrl } from '../lib/apiBase';
import { useTimer } from '../context/TimerContext';
import { useMusic } from '../context/MusicContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import {
  summarizeForRevision,
  SummaryResult,
  explainSnippetSimply,
  generateQuizFromNotes,
  QuizQuestion,
  generateMindMapFromNotes,
  MindMapResult,
  generateMistakeTrapQuiz,
  verifyNotesAccuracy,
  fixAndEnrichCodeInNotes,
  matchPyqsToNotesWithAi,
  AiPyqNoteMatch,
} from '../lib/summarizer';
import { saveLastReadingSession, updateBookMarkdownInLibrary } from '../lib/bookLibrary';
import { generateStudioSpeech } from '../lib/geminiClient';
import {
  humanizeTechnicalSpeech,
  splitIntoSpeechChunks,
  speakChunksWithPauses,
} from '../lib/podcastSpeech';
import {
  PyqBankItem,
  loadPyqBank,
  syncPyqBankFromCloud,
  matchPyqsToNotes,
  getPyqMatchKeywords,
} from '../lib/pyqBank';
import { MistakeCategory } from '../types';
import {
  ArrowLeft,
  BookOpen,
  List,
  Minus,
  Plus,
  Sun,
  Moon,
  FileText,
  Loader2,
  X,
  Maximize2,
  Minimize2,
  Play,
  Pause,
  Clock,
  ExternalLink,
  Music,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  QrCode,
  Highlighter,
  PenTool,
  Bookmark,
  AlignJustify,
  Trash2,
  CheckCircle2,
  Download,
  Sparkles,
  Copy,
  Check,
  RefreshCw,
  AlertTriangle,
  Search,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns,
  HelpCircle,
  GitBranch,
  EyeOff,
  Eye,
  Calculator,
  ShieldCheck,
  Award,
  SlidersHorizontal,
} from 'lucide-react';

interface BookReaderState {
  title?: string;
  subtitle?: string;
  markdown?: string;
  storagePath?: string;
  sourceUrl?: string;
  topicId?: string;
  bookId?: string;
}

type ReaderTheme = 'light' | 'sepia' | 'night';

interface TocHeading {
  level: number;
  text: string;
  id: string;
}

export const BookReaderPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const state = useMemo<BookReaderState>(() => {
    const incoming = (location.state || {}) as BookReaderState;
    if (incoming.markdown || incoming.storagePath || incoming.title) {
      try {
        sessionStorage.setItem('avdhut_reader_last_state_v1', JSON.stringify(incoming));
      } catch {
        // ignore
      }
      return incoming;
    }
    const params = new URLSearchParams(location.search);
    const qUrl = params.get('url');
    const qDoc = params.get('doc');
    const qTitle = params.get('title');
    if (qUrl || qDoc) {
      return {
        title: qTitle || 'Shared Reading',
        sourceUrl: qUrl || undefined,
        storagePath: qDoc || undefined,
      };
    }
    try {
      const cached = sessionStorage.getItem('avdhut_reader_last_state_v1');
      if (cached) return JSON.parse(cached) as BookReaderState;
    } catch {
      // ignore
    }
    return {};
  }, [location.state, location.search]);
  const { formattedTime, isRunning, startTimer, pauseTimer } = useTimer();
  const {
    addFlashcard,
    topics,
    revisions,
    mistakes,
    markTopicRevised,
    unmarkTopicRevision,
    addMistake,
    toggleMistakeResolved,
    deleteMistake,
  } = useData();
  const { user } = useAuth();
  useWakeLock(true);
  const { showToast } = useToast();
  const [revisedDone, setRevisedDone] = useState(false);

  const matchedTopic = useMemo(() => {
    if (state.topicId) {
      const byId = topics.find((t) => t.id === state.topicId);
      if (byId) return byId;
    }
    const sub = (state.subtitle || '').trim().toLowerCase();
    const ttl = (state.title || '').trim().toLowerCase();
    return topics.find(
      (t) =>
        (sub && t.topic_name.toLowerCase() === sub) ||
        (ttl && t.topic_name.toLowerCase() === ttl)
    );
  }, [state.topicId, state.subtitle, state.title, topics]);

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const isRevisedToday = useMemo(
    () =>
      Boolean(
        matchedTopic &&
          revisions.some((r) => r.topic_id === matchedTopic.id && r.revised_on === todayStr)
      ),
    [matchedTopic, revisions, todayStr]
  );
  const isTopicRevised = revisedDone || isRevisedToday;

  const handleDownloadPdf = () => {
    if (!articleRef.current || !markdown.trim()) {
      showToast({
        type: 'info',
        title: 'Nothing to Export',
        message: 'Open a note or book before downloading as PDF.',
      });
      return;
    }

    const docTitle = (state.title || 'Tracker_Notes').replace(/[\\/:*?"<>|]/g, '_');
    const contentHtml = articleRef.current.innerHTML;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    if (!win) {
      document.body.removeChild(iframe);
      return;
    }

    win.document.open();
    win.document.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${docTitle}</title>
    <style>
      @page { margin: 18mm 16mm; size: A4; }
      * { box-sizing: border-box; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Georgia, serif;
        color: #111827;
        background: #ffffff;
        line-height: 1.7;
        font-size: 13px;
        margin: 0;
        padding: 0;
      }
      .pdf-header {
        border-bottom: 2px solid #e5e7eb;
        padding-bottom: 10px;
        margin-bottom: 18px;
      }
      .pdf-title { font-size: 20px; font-weight: 800; margin: 0 0 4px; color: #0f172a; }
      .pdf-sub { font-size: 11px; color: #64748b; margin: 0; }
      h1, h2, h3, h4 { color: #0f172a; page-break-after: avoid; margin-top: 1.25em; margin-bottom: 0.4em; }
      h1 { font-size: 18px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
      h2 { font-size: 15px; }
      h3 { font-size: 13.5px; }
      p, li { color: #1f2937; }
      ul, ol { padding-left: 20px; }
      strong { color: #030712; }
      code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        background: #f1f5f9;
        color: #0f172a;
        padding: 1px 4px;
        border-radius: 4px;
        font-size: 0.9em;
      }
      pre {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 8px;
        padding: 10px 12px;
        overflow-x: auto;
        white-space: pre-wrap;
        page-break-inside: avoid;
      }
      pre code { background: transparent; padding: 0; }
      blockquote {
        border-left: 3px solid #6366f1;
        background: #f8fafc;
        margin: 10px 0;
        padding: 6px 12px;
        color: #334155;
      }
      table { width: 100%; border-collapse: collapse; margin: 12px 0; page-break-inside: avoid; }
      th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; font-size: 12px; }
      th { background: #f1f5f9; font-weight: 700; }
      hr { border: 0; border-top: 1px solid #e2e8f0; margin: 16px 0; }
      canvas, button { display: none !important; }
    </style>
  </head>
  <body>
    <div class="pdf-header">
      <div class="pdf-title">${state.title || 'Study Notes'}</div>
      ${state.subtitle ? `<div class="pdf-sub">${state.subtitle}</div>` : ''}
    </div>
    <div>${contentHtml}</div>
  </body>
</html>`);
    win.document.close();

    setTimeout(() => {
      try {
        win.focus();
        win.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1500);
      }
    }, 250);
  };

  const handleMarkRevised = async () => {
    if (!matchedTopic) {
      showToast({
        type: 'info',
        title: 'No Linked Topic',
        message: 'Open a GATE topic note from Study Hub to mark it revised.',
      });
      return;
    }
    if (isTopicRevised) {
      await unmarkTopicRevision(matchedTopic.id);
      setRevisedDone(false);
      return;
    }
    await markTopicRevised(matchedTopic.id, `Revised in Reader (${scrollPct}%)`);
    setRevisedDone(true);
  };
  const [ttsSpeaking, setTtsSpeaking] = useState(false);
  const [ttsRate, setTtsRate] = useState<number>(1.25);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryResult, setSummaryResult] = useState<SummaryResult | null>(null);
  const [summaryCopied, setSummaryCopied] = useState(false);
  const [readingSummary, setReadingSummary] = useState(false);
  const stopSummarySpeechRef = useRef<(() => void) | null>(null);
  const [showMistakesModal, setShowMistakesModal] = useState(false);
  const [mistakeTitle, setMistakeTitle] = useState('');
  const [mistakeCategory, setMistakeCategory] = useState<MistakeCategory>('Conceptual Gap');
  const [mistakeFixNote, setMistakeFixNote] = useState('');

  // Feature 1: In-Book Quiz (3 MCQs)
  const [showQuizModal, setShowQuizModal] = useState(false);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});

  // Feature 2: Search Inside Book (Ctrl+F)
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatchIdx, setSearchMatchIdx] = useState(0);
  const [searchMatchCount, setSearchMatchCount] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Feature 4: E-Book Page-Turn Mode
  const [pageMode, setPageMode] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  // Feature 5: 1-Click "Explain Simply" on Highlighted Text
  const [explainingText, setExplainingText] = useState(false);
  const [snippetExplanation, setSnippetExplanation] = useState<string | null>(null);

  // Feature 6: Chapter-to-Mind-Map Visualizer (AI)
  const [showMindMapModal, setShowMindMapModal] = useState(false);
  const [mindMapLoading, setMindMapLoading] = useState(false);
  const [mindMapResult, setMindMapResult] = useState<MindMapResult | null>(null);

  // Feature 7: Active Recall Cloze / Blur Mode
  const [clozeMode, setClozeMode] = useState(false);

  // Feature 8: Commute Audio Mode (Chapter-by-Chapter Book Podcast + MediaSession)
  const [podcastOpen, setPodcastOpen] = useState(false);
  const [podcastPlaying, setPodcastPlaying] = useState(false);
  const [podcastIdx, setPodcastIdx] = useState(0);
  const [podcastRate, setPodcastRate] = useState(1.25);
  const [showCalcModal, setShowCalcModal] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditResult, setAuditResult] = useState<SummaryResult | null>(null);
  const [pyqBank, setPyqBank] = useState<PyqBankItem[]>(() => loadPyqBank());
  const [aiPyqMatches, setAiPyqMatches] = useState<AiPyqNoteMatch[]>([]);
  const [showPyqModal, setShowPyqModal] = useState(false);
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

  const handleVerifyNotes = async (forceRefresh = false) => {
    if (!markdown.trim()) return;
    setShowAuditModal(true);
    if (auditResult && !forceRefresh) return;
    setAuditLoading(true);
    try {
      const res = await verifyNotesAccuracy(markdown, state.title || state.subtitle);
      setAuditResult(res);
    } finally {
      setAuditLoading(false);
    }
  };

  const jumpToSearchMatch = (idx: number) => {
    if (!articleRef.current || !searchQuery.trim()) return;
    const q = searchQuery.trim().toLowerCase();
    const els = Array.from(articleRef.current.querySelectorAll('p, li, div[data-md-heading], td, th, blockquote, pre')) as HTMLElement[];
    const matches = els.filter((el) => (el.textContent || '').toLowerCase().includes(q));
    setSearchMatchCount(matches.length);
    if (matches.length === 0) return;
    const wrapped = ((idx % matches.length) + matches.length) % matches.length;
    setSearchMatchIdx(wrapped);
    matches[wrapped].scrollIntoView({ behavior: 'smooth', block: 'center' });
    matches[wrapped].classList.add('ring-2', 'ring-amber-400', 'rounded');
    setTimeout(() => matches[wrapped]?.classList.remove('ring-2', 'ring-amber-400', 'rounded'), 1600);
  };

  useEffect(() => {
    if (!showSearchBar || !searchQuery.trim() || !articleRef.current) {
      setSearchMatchCount(0);
      return;
    }
    const q = searchQuery.trim().toLowerCase();
    const els = Array.from(articleRef.current.querySelectorAll('p, li, div[data-md-heading], td, th, blockquote, pre')) as HTMLElement[];
    const matches = els.filter((el) => (el.textContent || '').toLowerCase().includes(q));
    setSearchMatchCount(matches.length);
    setSearchMatchIdx(0);
    if (matches.length > 0) {
      matches[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [searchQuery, showSearchBar]);

  const handleOpenQuiz = async (forceRefresh = false) => {
    if (!markdown.trim()) return;
    setShowQuizModal(true);
    if (quizQuestions.length > 0 && !forceRefresh) return;
    setQuizLoading(true);
    setQuizAnswers({});
    try {
      const res = await generateQuizFromNotes(markdown, state.title || state.subtitle);
      setQuizQuestions(res.questions);
    } finally {
      setQuizLoading(false);
    }
  };

  const handleOpenMindMap = async (forceRefresh = false) => {
    if (!markdown.trim()) return;
    setShowMindMapModal(true);
    if (mindMapResult && !forceRefresh) return;
    setMindMapLoading(true);
    try {
      const res = await generateMindMapFromNotes(markdown, state.title || state.subtitle);
      setMindMapResult(res);
    } finally {
      setMindMapLoading(false);
    }
  };

  const scopedMistakes = useMemo(() => {
    if (matchedTopic?.subject_id) {
      return mistakes.filter((m) => m.subject_id === matchedTopic.subject_id);
    }
    return mistakes;
  }, [mistakes, matchedTopic]);

  const unresolvedMistakeCount = useMemo(
    () => scopedMistakes.filter((m) => !m.is_resolved).length,
    [scopedMistakes]
  );

  const handleOpenSummary = async (forceRefresh = false) => {
    if (!markdown.trim()) {
      showToast({
        type: 'info',
        title: 'No Notes Loaded',
        message: 'Open a note or book to summarize for short revision.',
      });
      return;
    }
    setShowSummaryModal(true);
    if (summaryResult && !forceRefresh) return;
    setSummaryLoading(true);
    try {
      const res = await summarizeForRevision(markdown, state.title || state.subtitle);
      setSummaryResult(res);
    } finally {
      setSummaryLoading(false);
    }
  };
  const [selectedText, setSelectedText] = useState<string>('');
  const [boardMode, setBoardMode] = useState(false);
  const [showAnnotations, setShowAnnotations] = useState(false);
  const [readingRuler, setReadingRuler] = useState(false);
  const [rulerY, setRulerY] = useState(240);
  const [widePage, setWidePage] = useState(false);
  const [highlightNoteInput, setHighlightNoteInput] = useState('');
  const articleRef = useRef<HTMLElement | null>(null);

  type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink';
  interface ReaderHighlight {
    id: string;
    docKey: string;
    text: string;
    color: HighlightColor;
    note?: string;
    createdAt: string;
  }
  interface ReaderBookmark {
    id: string;
    docKey: string;
    pct: number;
    label: string;
    createdAt: string;
  }

  const [highlightsV2, setHighlightsV2] = useState<ReaderHighlight[]>(() => {
    try {
      const raw = localStorage.getItem('avdhut_reader_highlights_v2');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [bookmarks, setBookmarks] = useState<ReaderBookmark[]>(() => {
    try {
      const raw = localStorage.getItem('avdhut_reader_bookmarks_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const {
    playlists,
    activePlaylistId,
    selectPlaylist,
    tracks,
    currentIdx,
    activeTrack,
    isPaused,
    mediaMode,
    setMediaMode,
    autoPlayNext,
    setAutoPlayNext,
    playbackRate,
    setSpeed,
    isMuted,
    toggleMute,
    playTrackAt,
    togglePlayPause,
    playNext,
    playPrev,
  } = useMusic();
  const [showMusicPanel, setShowMusicPanel] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showToolsDrawer, setShowToolsDrawer] = useState(false);

  // If opened via QR handoff (?url=...), extract readable article
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const qUrl = params.get('url');
    if (!qUrl || state.markdown || state.storagePath) return;
    setLoading(true);
    fetch(apiUrl(`/api/read-article?url=${encodeURIComponent(qUrl)}`))
      .then((r) => r.json())
      .then((d) => {
        if (d?.markdown) setMarkdown(d.markdown);
        else setError('Could not extract article on this device.');
      })
      .catch(() => setError('Could not fetch shared article.'))
      .finally(() => setLoading(false));
  }, [location.search, state.markdown, state.storagePath]);

  const [markdown, setMarkdown] = useState<string>(state.markdown || '');
  const [loading, setLoading] = useState<boolean>(
    !state.markdown && Boolean(state.storagePath)
  );
  const [error, setError] = useState<string>('');
  const [theme, setTheme] = useState<ReaderTheme>(() => {
    try {
      const saved = localStorage.getItem('avdhut_reader_theme');
      if (saved === 'light' || saved === 'sepia' || saved === 'night') return saved;
    } catch {
      // ignore
    }
    return 'sepia';
  });
  const [fontSize, setFontSize] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('avdhut_reader_fontsize'));
      if (saved >= 13 && saved <= 22) return saved;
    } catch {
      // ignore
    }
    return 16;
  });
  const [scrollPct, setScrollPct] = useState(0);
  const [showToc, setShowToc] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [activeHeading, setActiveHeading] = useState<string>('');

  const scrollRef = useRef<HTMLDivElement | null>(null);

  const pages = useMemo(() => {
    if (!markdown.trim()) return [''];
    const blocks = markdown.split(/\n{2,}/);
    const result: string[] = [];
    let current = '';
    const PAGE_CHAR_LIMIT = 1800;
    for (const blk of blocks) {
      if (current && current.length + blk.length > PAGE_CHAR_LIMIT) {
        result.push(current.trim());
        current = blk;
      } else {
        current += (current ? '\n\n' : '') + blk;
      }
    }
    if (current.trim()) result.push(current.trim());
    return result.length > 0 ? result : [''];
  }, [markdown]);

  const audioSections = useMemo(() => {
    if (!markdown.trim()) return [];
    const lines = markdown.split(/\r?\n/);
    const secs: Array<{ title: string; text: string }> = [];
    let curTitle = state.title || 'Introduction';
    let buf: string[] = [];
    for (const raw of lines) {
      const h = raw.trim().match(/^#{1,3}\s+(.+)/);
      if (h) {
        const cleanBody = buf.join(' ').replace(/[#*`>_[\]()]/g, ' ').replace(/\s+/g, ' ').trim();
        if (cleanBody.length > 10) secs.push({ title: curTitle, text: cleanBody });
        curTitle = h[1].replace(/[*`]/g, '').trim();
        buf = [];
      } else {
        buf.push(raw);
      }
    }
    const tail = buf.join(' ').replace(/[#*`>_[\]()]/g, ' ').replace(/\s+/g, ' ').trim();
    if (tail.length > 10 || secs.length === 0) {
      secs.push({ title: curTitle, text: tail || markdown.slice(0, 1500) });
    }
    return secs;
  }, [markdown, state.title]);

  // Run AI semantic PYQ-to-Notes mapper automatically (cached per note + bank size)
  useEffect(() => {
    if (loading || !markdown.trim() || pyqBank.length === 0) {
      setAiPyqMatches([]);
      return;
    }
    const cacheKey = `avdhut_ai_pyq_map_v1_${(state.title || matchedTopic?.topic_name || 'note').slice(0, 40)}_${pyqBank.length}`;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          setAiPyqMatches(parsed);
          return;
        }
      }
    } catch {
      // ignore
    }
    let cancelled = false;
    matchPyqsToNotesWithAi(markdown, state.title || matchedTopic?.topic_name || '', pyqBank)
      .then((matches) => {
        if (cancelled) return;
        setAiPyqMatches(matches);
        try {
          localStorage.setItem(cacheKey, JSON.stringify(matches));
        } catch {
          // ignore
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [loading, markdown, state.title, matchedTopic?.topic_name, pyqBank]);

  const aiHeadingByPyqId = useMemo(() => {
    const m = new Map<string, string>();
    for (const item of aiPyqMatches) {
      if (item.matchedHeading) m.set(item.id, item.matchedHeading);
    }
    return m;
  }, [aiPyqMatches]);

  const matchedPyqs = useMemo(() => {
    const kwMatched = matchPyqsToNotes(
      pyqBank,
      state.title || matchedTopic?.topic_name,
      markdown,
      state.subtitle
    );
    const byId = new Map<string, PyqBankItem>();
    for (const p of kwMatched) byId.set(p.id, p);
    for (const aiM of aiPyqMatches) {
      const found = pyqBank.find((p) => p.id === aiM.id);
      if (found && !byId.has(found.id)) byId.set(found.id, found);
    }
    return Array.from(byId.values()).slice(0, 25);
  }, [pyqBank, aiPyqMatches, state.title, matchedTopic, markdown, state.subtitle]);

  // Automatically highlight sections in the notes where matched PYQs were asked (zero clicks needed)
  useEffect(() => {
    const container = articleRef.current;
    if (!container || loading || matchedPyqs.length === 0) return;

    const timer = window.setTimeout(() => {
      const nodes = Array.from(
        container.querySelectorAll('div[data-md-heading], p, li')
      ) as HTMLElement[];

      // Clear previous auto-PYQ highlights
      for (const el of nodes) {
        el.classList.remove(
          'bg-amber-500/10',
          'border-l-2',
          'border-amber-500',
          'pl-2.5',
          'py-0.5',
          'rounded-r'
        );
        el.removeAttribute('data-pyq-hit');
        const oldBadge = el.querySelector('[data-pyq-inline-badge]');
        if (oldBadge) oldBadge.remove();
      }

      let highlightedCount = 0;
      for (const pyq of matchedPyqs.slice(0, 12)) {
        const aiHeading = aiHeadingByPyqId.get(pyq.id)?.toLowerCase();
        const keywords = getPyqMatchKeywords(pyq);
        if (!aiHeading && keywords.length === 0) continue;

        const target =
          (aiHeading &&
            nodes.find((el) => {
              if (el.getAttribute('data-pyq-hit')) return false;
              const txt = (el.textContent || '').toLowerCase();
              return txt.includes(aiHeading);
            })) ||
          nodes.find((el) => {
            if (el.getAttribute('data-pyq-hit')) return false;
            const txt = (el.textContent || '').toLowerCase();
            return keywords.some((kw) => txt.includes(kw));
          });

        if (target) {
          highlightedCount++;
          const yrLabel = /^gate\b/i.test(pyq.year) ? pyq.year : `GATE ${pyq.year}`;
          target.setAttribute('data-pyq-hit', pyq.id);
          target.title = `Asked in ${yrLabel}: ${pyq.topic}`;
          target.classList.add(
            'bg-amber-500/10',
            'border-l-2',
            'border-amber-500',
            'pl-2.5',
            'py-0.5',
            'rounded-r'
          );
          if (highlightedCount <= 10) {
            const badge = document.createElement('span');
            badge.setAttribute('data-pyq-inline-badge', 'true');
            badge.textContent = `Asked in ${yrLabel}`;
            badge.className =
              'ml-2 inline-block align-middle px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-extrabold not-italic';
            target.appendChild(badge);
          }
        }
      }
    }, 120);

    return () => window.clearTimeout(timer);
  }, [matchedPyqs, markdown, loading, pageIndex, pageMode]);

  const stopPodcastRef = useRef<(() => void) | null>(null);

  const speakPodcastSection = (idx: number, rate = podcastRate) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || audioSections.length === 0) return;
    const safeIdx = Math.min(Math.max(0, idx), audioSections.length - 1);
    const sec = audioSections[safeIdx];
    stopPodcastRef.current?.();
    setPodcastIdx(safeIdx);
    setPodcastOpen(true);
    setPodcastPlaying(true);

    const spokenTitle = humanizeTechnicalSpeech(sec.title);
    const spokenBody = humanizeTechnicalSpeech(sec.text);
    const chunks = splitIntoSpeechChunks(`${spokenTitle}. ${spokenBody}`);

    stopPodcastRef.current = speakChunksWithPauses(chunks, {
      rate: Math.min(rate, 1.15),
      pauseMs: 360,
      onDone: () => {
        if (safeIdx + 1 < audioSections.length) {
          speakPodcastSection(safeIdx + 1, rate);
        } else {
          setPodcastPlaying(false);
        }
      },
    });

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: sec.title,
          artist: state.title || 'Book Podcast Revision',
          album: 'Tracker Commute Audio',
        });
        navigator.mediaSession.playbackState = 'playing';
        navigator.mediaSession.setActionHandler('play', () => speakPodcastSection(safeIdx, rate));
        navigator.mediaSession.setActionHandler('pause', () => {
          window.speechSynthesis.cancel();
          setPodcastPlaying(false);
        });
        navigator.mediaSession.setActionHandler('previoustrack', () =>
          speakPodcastSection(Math.max(0, safeIdx - 1), rate)
        );
        navigator.mediaSession.setActionHandler('nexttrack', () =>
          speakPodcastSection(Math.min(audioSections.length - 1, safeIdx + 1), rate)
        );
      } catch {
        // ignore unsupported MediaSession
      }
    }
  };

  useEffect(() => {
    if (pageIndex >= pages.length) setPageIndex(Math.max(0, pages.length - 1));
  }, [pages.length, pageIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowSearchBar(true);
        setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Save Continue Reading session on load / progress
  useEffect(() => {
    if (!markdown.trim() || loading) return;
    saveLastReadingSession({
      title: state.title || matchedTopic?.topic_name || 'Study Notes',
      subtitle: state.subtitle,
      pct: scrollPct,
      storagePath: state.storagePath,
      topicId: state.topicId || matchedTopic?.id,
      bookId: state.bookId,
      sourceUrl: state.sourceUrl,
      markdownPreview: !state.storagePath && !state.bookId ? markdown.slice(0, 12000) : undefined,
      updatedAt: new Date().toISOString(),
    }, user?.id);
  }, [markdown, loading, scrollPct, state.title, state.subtitle, state.storagePath, state.topicId, state.bookId, state.sourceUrl, matchedTopic, user?.id]);

  useEffect(() => {
    if (state.markdown !== undefined) {
      setMarkdown(state.markdown);
      setLoading(false);
      return;
    }
    if (!state.storagePath) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchStudyDocumentText(state.storagePath)
      .then((txt) => {
        if (!cancelled) setMarkdown(txt);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError((err as Error).message || 'Could not load note.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [state.markdown, state.storagePath]);

  useEffect(() => {
    try {
      localStorage.setItem('avdhut_reader_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('avdhut_reader_fontsize', String(fontSize));
    } catch {
      // ignore
    }
  }, [fontSize]);

  // Estimated reading time (200 words/min)
  const readingMinutes = useMemo(() => {
    if (!markdown.trim()) return 0;
    const words = markdown.trim().split(/\s+/).length;
    return Math.max(1, Math.round(words / 200));
  }, [markdown]);

  // Extract headings for Book Table of Contents
  const tocHeadings = useMemo<TocHeading[]>(() => {
    if (!markdown) return [];
    const lines = markdown.split(/\r?\n/);
    const out: TocHeading[] = [];
    let inCode = false;
    lines.forEach((line, idx) => {
      if (line.trim().startsWith('```')) {
        inCode = !inCode;
        return;
      }
      if (inCode) return;
      const m = line.match(/^(#{1,3})\s+(.+)$/);
      if (m) {
        out.push({
          level: m[1].length,
          text: m[2].replace(/[*`]/g, '').trim(),
          id: `toc-${idx}`,
        });
      }
    });
    return out;
  }, [markdown]);

  const docProgressKey = state.storagePath || state.sourceUrl || state.title || '';
  const autoFixedKeyRef = useRef<string>('');

  // Auto-fix code blocks & inject sample stdin inputs once when opening notes with code
  useEffect(() => {
    if (loading || !markdown || !docProgressKey) return;
    if (!markdown.includes('```')) return;
    if (autoFixedKeyRef.current === docProgressKey) return;
    autoFixedKeyRef.current = docProgressKey;

    let cancelled = false;
    fixAndEnrichCodeInNotes(markdown, state.title || state.subtitle)
      .then(({ updatedMarkdown, fixedCount }) => {
        if (!cancelled && fixedCount > 0) {
          setMarkdown(updatedMarkdown);
          if (state.storagePath) {
            void updateStudyDocumentText(state.storagePath, updatedMarkdown);
          }
          void updateBookMarkdownInLibrary(
            {
              bookId: state.bookId,
              storagePath: state.storagePath,
              title: state.title,
              markdown: updatedMarkdown,
            },
            user?.id
          );
          showToast({
            type: 'success',
            title: 'Code Auto-Fixed & Saved to Supabase',
            message: `Updated ${fixedCount} code block${fixedCount > 1 ? 's' : ''} with fixes / sample inputs.`,
          });
        }
      })
      .catch(() => {
        // ignore background AI errors silently
      });

    return () => {
      cancelled = true;
    };
  }, [loading, markdown, docProgressKey, state.title, state.subtitle, showToast]);

  // Restore saved reading scroll % when markdown finishes loading
  useEffect(() => {
    if (!markdown || !docProgressKey) return;
    const el = scrollRef.current;
    if (!el) return;
    try {
      const raw = localStorage.getItem('avdhut_reader_progress_v1');
      const map = raw ? JSON.parse(raw) : {};
      const pct = Number(map[docProgressKey] || 0);
      if (pct > 2 && pct < 99) {
        window.setTimeout(() => {
          const max = el.scrollHeight - el.clientHeight;
          if (max > 0) el.scrollTop = (pct / 100) * max;
        }, 180);
      }
    } catch {
      // ignore
    }
  }, [markdown, docProgressKey]);

  // Stop TTS on unmount
  useEffect(() => {
    return () => {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
    };
  }, []);

  const toggleTts = () => {
    if (!('speechSynthesis' in window)) {
      showToast({ type: 'error', title: 'TTS Unavailable', message: 'Text-to-Speech not supported in this browser' });
      return;
    }
    if (ttsSpeaking) {
      window.speechSynthesis.cancel();
      setTtsSpeaking(false);
      return;
    }
    const plain = markdown
      .replace(/```[\s\S]*?```/g, ' code block ')
      .replace(/[#*_`>\[\]]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 12000);
    if (!plain) return;
    const utter = new SpeechSynthesisUtterance(plain);
    utter.rate = ttsRate;
    utter.onend = () => setTtsSpeaking(false);
    utter.onerror = () => setTtsSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
    setTtsSpeaking(true);
  };

  const docHighlights = useMemo(
    () => highlightsV2.filter((h) => !docProgressKey || h.docKey === docProgressKey),
    [highlightsV2, docProgressKey]
  );
  const docBookmarks = useMemo(
    () => bookmarks.filter((b) => !docProgressKey || b.docKey === docProgressKey),
    [bookmarks, docProgressKey]
  );

  useEffect(() => {
    if (!user?.id) return;
    pullCloudState<ReaderHighlight[]>(user.id, 'reader_highlights').then((remote) => {
      if (Array.isArray(remote) && remote.length > 0) {
        setHighlightsV2(remote);
        try {
          localStorage.setItem('avdhut_reader_highlights_v2', JSON.stringify(remote));
        } catch {
          // ignore
        }
      }
    });
    pullCloudState<ReaderBookmark[]>(user.id, 'reader_bookmarks').then((remoteBm) => {
      if (Array.isArray(remoteBm) && remoteBm.length > 0) {
        setBookmarks(remoteBm);
        try {
          localStorage.setItem('avdhut_reader_bookmarks_v1', JSON.stringify(remoteBm));
        } catch {
          // ignore
        }
      }
    });
    pullCloudState<Record<string, number>>(user.id, 'reader_progress').then((remoteProg) => {
      if (remoteProg && typeof remoteProg === 'object') {
        try {
          const raw = localStorage.getItem('avdhut_reader_progress_v1');
          const merged = { ...(raw ? JSON.parse(raw) : {}), ...remoteProg };
          localStorage.setItem('avdhut_reader_progress_v1', JSON.stringify(merged));
        } catch {
          // ignore
        }
      }
    });
  }, [user?.id]);

  // Visually apply <mark> highlights inside rendered article text nodes
  useEffect(() => {
    const root = articleRef.current;
    if (!root || loading || !markdown) return;

    // Clear previous marks
    const oldMarks = root.querySelectorAll('mark[data-reader-hl]');
    oldMarks.forEach((m) => {
      const parent = m.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(m.textContent || ''), m);
        parent.normalize();
      }
    });

    if (docHighlights.length === 0) return;

    const colorClassMap: Record<HighlightColor, string> = {
      yellow: 'bg-yellow-300/60 dark:bg-yellow-400/35 text-inherit rounded px-0.5',
      green: 'bg-emerald-300/55 dark:bg-emerald-400/30 text-inherit rounded px-0.5',
      blue: 'bg-sky-300/55 dark:bg-sky-400/30 text-inherit rounded px-0.5',
      pink: 'bg-pink-300/55 dark:bg-pink-400/30 text-inherit rounded px-0.5',
    };

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const el = node.parentElement;
      if (!el) continue;
      if (el.closest('pre, code, .katex, mark, button, script, style')) continue;
      if (node.textContent && node.textContent.trim().length > 2) {
        textNodes.push(node as Text);
      }
    }

    for (const hl of docHighlights) {
      const needle = hl.text.trim();
      if (needle.length < 4) continue;
      const snippet = needle.slice(0, 120);
      for (const tn of textNodes) {
        const val = tn.nodeValue;
        if (!val) continue;
        const idx = val.indexOf(snippet);
        if (idx === -1) continue;
        const before = document.createTextNode(val.slice(0, idx));
        const mark = document.createElement('mark');
        mark.setAttribute('data-reader-hl', hl.id);
        mark.className = colorClassMap[hl.color] || colorClassMap.yellow;
        if (hl.note) mark.title = hl.note;
        mark.textContent = val.slice(idx, idx + snippet.length);
        const after = document.createTextNode(val.slice(idx + snippet.length));
        const p = tn.parentNode;
        if (p) {
          p.replaceChild(after, tn);
          p.insertBefore(mark, after);
          p.insertBefore(before, mark);
        }
        break;
      }
    }
  }, [markdown, loading, docHighlights, theme, fontSize]);

  const handleSaveHighlight = (color: HighlightColor, asFlashcard = false) => {
    const clean = selectedText.trim();
    if (!clean) return;
    const entry: ReaderHighlight = {
      id: `hl-${Date.now()}`,
      docKey: docProgressKey,
      text: clean,
      color,
      note: highlightNoteInput.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    const nextH = [entry, ...highlightsV2].slice(0, 100);
    setHighlightsV2(nextH);
    try {
      localStorage.setItem('avdhut_reader_highlights_v2', JSON.stringify(nextH));
    } catch {
      // ignore
    }
    pushCloudState(user?.id, 'reader_highlights', nextH);
    if (asFlashcard) {
      addFlashcard(null, `From: ${state.title || 'Reader Highlight'}`, clean);
    }
    setSelectedText('');
    setHighlightNoteInput('');
    showToast({
      type: 'success',
      title: asFlashcard ? 'Highlight + Flashcard' : 'Text Highlighted',
      message: asFlashcard ? 'Saved highlight & Flashcard!' : `Highlighted in ${color}`,
    });
  };

  const handleAddBookmark = () => {
    const b: ReaderBookmark = {
      id: `bm-${Date.now()}`,
      docKey: docProgressKey,
      pct: scrollPct,
      label: activeHeading || `Page position ${scrollPct}%`,
      createdAt: new Date().toISOString(),
    };
    const next = [b, ...bookmarks].slice(0, 50);
    setBookmarks(next);
    try {
      localStorage.setItem('avdhut_reader_bookmarks_v1', JSON.stringify(next));
    } catch {
      // ignore
    }
    pushCloudState(user?.id, 'reader_bookmarks', next);
    showToast({ type: 'success', title: 'Bookmark Added', message: `Bookmarked at ${scrollPct}%` });
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) {
      setScrollPct(100);
    } else {
      const pct = Math.min(100, Math.max(0, Math.round((el.scrollTop / max) * 100)));
      setScrollPct(pct);
      if (docProgressKey && pct % 5 === 0) {
        try {
          const raw = localStorage.getItem('avdhut_reader_progress_v1');
          const map = raw ? JSON.parse(raw) : {};
          map[docProgressKey] = pct;
          localStorage.setItem('avdhut_reader_progress_v1', JSON.stringify(map));
          pushCloudState(user?.id, 'reader_progress', map, 2500);
        } catch {
          // ignore
        }
      }
    }

    // Track currently visible section heading
    const headingEls = Array.from(el.querySelectorAll('[data-md-heading]')) as HTMLElement[];
    const containerTop = el.getBoundingClientRect().top;
    let current = '';
    for (const h of headingEls) {
      if (h.getBoundingClientRect().top - containerTop <= 120) {
        current = h.getAttribute('data-md-heading') || '';
      } else {
        break;
      }
    }
    if (current && current !== activeHeading) {
      setActiveHeading(current);
    }
  };

  const jumpToHeading = (headingText: string) => {
    const el = scrollRef.current;
    if (!el) return;
    const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
    const wanted = norm(headingText);
    const headings = Array.from(el.querySelectorAll('[data-md-heading], h1, h2, h3, h4'));
    const target =
      headings.find((node) => {
        const attr = node.getAttribute('data-md-heading');
        return norm(attr || node.textContent || '') === wanted;
      }) ||
      headings.find((node) => {
        const attr = node.getAttribute('data-md-heading');
        return norm(attr || node.textContent || '').includes(wanted);
      });
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveHeading(headingText);
    }
    if (window.innerWidth < 640) {
      setShowToc(false);
    }
  };

  const themeClasses: Record<ReaderTheme, string> = {
    light: 'bg-[#fcfcfd] text-slate-800',
    sepia: 'bg-[#faf4e8] text-[#3a2c1d]',
    night: 'bg-[#0b1120] text-slate-200',
  };

  const barClasses: Record<ReaderTheme, string> = {
    light: 'bg-white/90 border-slate-200/80 text-slate-800',
    sepia: 'bg-[#f4ebd8]/90 border-[#e2d4b7] text-[#3a2c1d]',
    night: 'bg-slate-900/90 border-slate-800/80 text-slate-100',
  };

  return (
    <div className={`h-[100dvh] flex flex-col overflow-hidden transition-colors duration-300 ${themeClasses[theme]}`}>
      {/* Slim Top Reading Progress Bar */}
      <div className="h-1 w-full bg-black/10 dark:bg-white/10 shrink-0">
        <div
          className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-200"
          style={{ width: `${scrollPct}%` }}
        />
      </div>

      {/* Distraction-Free Toolbar (Hidden in Focus Mode) */}
      {!focusMode && (
        <header
          className={`shrink-0 border-b px-3 sm:px-6 py-2 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2 backdrop-blur-md transition-all ${barClasses[theme]}`}
        >
          <div className="flex items-center justify-between gap-2 min-w-0 xl:flex-1">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-current/15 hover:bg-black/5 dark:hover:bg-white/10 text-xs font-semibold shrink-0 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Back</span>
              </button>
              <div className="min-w-0">
                <h1 className="text-xs sm:text-sm font-bold truncate">
                  {state.title || 'Book Reader'}
                </h1>
                <div className="flex items-center gap-2 text-[10px] opacity-65 truncate">
                  {state.subtitle && <span className="truncate">{state.subtitle}</span>}
                  {readingMinutes > 0 && (
                    <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
                      • <Clock className="w-2.5 h-2.5" /> {readingMinutes} min read • {scrollPct}%
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* 1-Click Mark / Unmark Topic Revised */}
            {matchedTopic && (
              <button
                type="button"
                onClick={handleMarkRevised}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold shrink-0 transition-colors ${
                  isTopicRevised
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/25'
                }`}
                title={
                  isTopicRevised
                    ? `Unmark revision for "${matchedTopic.topic_name}"`
                    : `Mark "${matchedTopic.topic_name}" Revised`
                }
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isTopicRevised ? 'Revised' : 'Revise'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Live Study Timer Pill */}
            <button
              type="button"
              onClick={() => (isRunning ? pauseTimer() : startTimer())}
              title={isRunning ? 'Pause study timer' : 'Start study timer'}
              className={`inline-flex shrink-0 items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold tabular-nums transition-colors ${
                isRunning
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                  : 'border-current/15 hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              {isRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              {formattedTime}
            </button>

            {/* Table of Contents */}
            {tocHeadings.length > 0 && (
              <button
                type="button"
                onClick={() => setShowToc((v) => !v)}
                title="Table of Contents"
                className={`shrink-0 p-2 rounded-xl border transition-colors ${
                  showToc ? 'bg-indigo-600 text-white border-indigo-600' : 'border-current/15 hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            )}

            {/* All Reader Tools Drawer Button */}
            <button
              type="button"
              onClick={() => setShowToolsDrawer(true)}
              title="Open Reader Tools Drawer"
              className={`relative shrink-0 inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border transition-colors ${
                showToolsDrawer
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-current/15 hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              {(matchedPyqs.length > 0 || unresolvedMistakeCount > 0 || docHighlights.length + docBookmarks.length > 0) && (
                <span className="w-2 h-2 rounded-full bg-indigo-500" />
              )}
            </button>
          </div>
        </header>
      )}

      {/* Slide-Over Reader Tools Drawer */}
      {showToolsDrawer && (
        <div
          className="fixed inset-0 z-[75] bg-slate-950/55 backdrop-blur-xs flex justify-end"
          onClick={() => setShowToolsDrawer(false)}
        >
          <div
            className="w-full max-w-sm h-full bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col animate-in slide-in-from-right duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-indigo-500" />
                <span className="text-sm font-extrabold">Reader Tools &amp; Controls</span>
              </div>
              <button
                type="button"
                onClick={() => setShowToolsDrawer(false)}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Reading & Display */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Reading &amp; Display
                </div>
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-bold">Text Size</span>
                  <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setFontSize((s) => Math.max(13, s - 1))}
                      className="px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-2.5 text-xs font-extrabold tabular-nums">{fontSize}</span>
                    <button
                      type="button"
                      onClick={() => setFontSize((s) => Math.min(22, s + 1))}
                      className="px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-bold">Paper Theme</span>
                  <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 gap-1">
                    <button
                      type="button"
                      onClick={() => setTheme('light')}
                      title="Light Paper"
                      className={`p-1.5 rounded-md ${theme === 'light' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme('sepia')}
                      title="Warm Book Paper"
                      className={`p-1.5 rounded-md ${theme === 'sepia' ? 'bg-amber-700 text-white' : 'text-slate-500'}`}
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme('night')}
                      title="Night Mode"
                      className={`p-1.5 rounded-md ${theme === 'night' ? 'bg-indigo-500 text-white' : 'text-slate-500'}`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => { setPageMode((v) => !v); setShowToolsDrawer(false); }}
                    className={`p-2.5 rounded-xl border text-center flex flex-col items-center gap-1 text-[11px] font-bold ${
                      pageMode ? 'bg-amber-600 text-white border-amber-600' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <Columns className="w-4 h-4" />
                    Page Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => { setReadingRuler((v) => !v); setShowToolsDrawer(false); }}
                    className={`p-2.5 rounded-xl border text-center flex flex-col items-center gap-1 text-[11px] font-bold ${
                      readingRuler ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <AlignJustify className="w-4 h-4" />
                    Ruler
                  </button>
                  <button
                    type="button"
                    onClick={() => { setFocusMode(true); setShowToc(false); setShowToolsDrawer(false); }}
                    className="p-2.5 rounded-xl border bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400 text-center flex flex-col items-center gap-1 text-[11px] font-bold"
                  >
                    <Maximize2 className="w-4 h-4" />
                    Focus
                  </button>
                </div>
              </div>

              {/* AI & Study Tools */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  AI &amp; Revision Tools
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => { handleOpenSummary(false); setShowToolsDrawer(false); }}
                    className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                      showSummaryModal ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="truncate">AI Summary</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { handleOpenMindMap(false); setShowToolsDrawer(false); }}
                    className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                      showMindMapModal ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                    }`}
                  >
                    <GitBranch className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="truncate">Mind Map</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { handleOpenQuiz(false); setShowToolsDrawer(false); }}
                    className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                      showQuizModal ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                    }`}
                  >
                    <HelpCircle className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="truncate">Quiz Me</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setClozeMode((v) => !v); setShowToolsDrawer(false); }}
                    className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                      clozeMode ? 'bg-purple-600 text-white border-purple-600' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-purple-400'
                    }`}
                  >
                    {clozeMode ? <Eye className="w-4 h-4 shrink-0" /> : <EyeOff className="w-4 h-4 text-purple-500 shrink-0" />}
                    <span className="truncate">Cloze Blur</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { handleVerifyNotes(false); setShowToolsDrawer(false); }}
                    className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                      showAuditModal ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-emerald-400'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="truncate">Verify Notes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowPyqModal(true); setShowToolsDrawer(false); }}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold ${
                      showPyqModal ? 'bg-amber-600 text-white border-amber-600' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-amber-400'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <Award className="w-4 h-4 text-amber-500 shrink-0" />
                      GATE PYQs
                    </span>
                    {matchedPyqs.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-bold">
                        {matchedPyqs.length}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Audio, Notes & Utilities */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Audio, Notes &amp; Utilities
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (podcastOpen && podcastPlaying) {
                        window.speechSynthesis?.cancel();
                        setPodcastPlaying(false);
                      } else {
                        speakPodcastSection(podcastIdx);
                      }
                      setShowToolsDrawer(false);
                    }}
                    className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                      podcastOpen ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-emerald-400'
                    }`}
                  >
                    <Volume2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="truncate">Commute Audio</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowMusicPanel((v) => !v); setShowToolsDrawer(false); }}
                    className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                      showMusicPanel || activeTrack ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                    }`}
                  >
                    <Music className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="truncate">Focus Music</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setBoardMode((v) => !v); setShowToolsDrawer(false); }}
                    className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                      boardMode ? 'bg-amber-500 text-slate-950 border-amber-500' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-amber-400'
                    }`}
                  >
                    <PenTool className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="truncate">Pen Board</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowAnnotations((v) => !v); setShowToolsDrawer(false); }}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold ${
                      showAnnotations ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <Bookmark className="w-4 h-4 text-indigo-500 shrink-0" />
                      Bookmarks
                    </span>
                    {docHighlights.length + docBookmarks.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                        {docHighlights.length + docBookmarks.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedText && !mistakeTitle.trim()) {
                        setMistakeTitle(selectedText.slice(0, 140));
                      }
                      setShowMistakesModal(true);
                      setShowToolsDrawer(false);
                    }}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold ${
                      showMistakesModal ? 'bg-rose-600 text-white border-rose-600' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-rose-400'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                      Mistakes
                    </span>
                    {unresolvedMistakeCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                        {unresolvedMistakeCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSearchBar(true);
                      setShowToolsDrawer(false);
                      setTimeout(() => searchInputRef.current?.focus(), 60);
                    }}
                    className="p-2.5 rounded-xl border bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400 flex items-center gap-2 text-xs font-bold"
                  >
                    <Search className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="truncate">Find in Note</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowCalcModal(true); setShowToolsDrawer(false); }}
                    className="p-2.5 rounded-xl border bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400 flex items-center gap-2 text-xs font-bold"
                  >
                    <Calculator className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="truncate">Calculator</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { handleDownloadPdf(); setShowToolsDrawer(false); }}
                    className="p-2.5 rounded-xl border bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400 flex items-center gap-2 text-xs font-bold"
                  >
                    <Download className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="truncate">Save PDF</span>
                  </button>
                  {(state.sourceUrl || state.storagePath) && (
                    <button
                      type="button"
                      onClick={() => { setShowQrModal(true); setShowToolsDrawer(false); }}
                      className="p-2.5 rounded-xl border bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400 flex items-center gap-2 text-xs font-bold"
                    >
                      <QrCode className="w-4 h-4 text-indigo-500 shrink-0" />
                      <span className="truncate">Phone QR</span>
                    </button>
                  )}
                  {state.sourceUrl && (
                    <a
                      href={state.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setShowToolsDrawer(false)}
                      className="p-2.5 rounded-xl border bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400 flex items-center gap-2 text-xs font-bold"
                    >
                      <ExternalLink className="w-4 h-4 text-indigo-500 shrink-0" />
                      <span className="truncate">Open Source</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* QR Handoff Modal */}
      <QrHandoffModal
        isOpen={showQrModal}
        onClose={() => setShowQrModal(false)}
        title={state.title || 'Book Reader'}
        subtitle="Scan with your phone camera to continue reading"
        handoffUrl={
          state.storagePath
            ? `${window.location.origin}/reader?doc=${encodeURIComponent(state.storagePath)}&title=${encodeURIComponent(state.title || '')}`
            : `${window.location.origin}/reader?url=${encodeURIComponent(state.sourceUrl || '')}&title=${encodeURIComponent(state.title || '')}`
        }
      />

      {/* Combined Music & Playlist Bar inside Reader */}
      {!focusMode && showMusicPanel && (
        <div
          className={`shrink-0 border-b px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs ${
            theme === 'night'
              ? 'bg-slate-900/95 border-slate-800 text-slate-200'
              : theme === 'sepia'
              ? 'bg-[#f4ebd8]/95 border-[#e2d4b7] text-[#3d2e1e]'
              : 'bg-slate-50/95 border-slate-200 text-slate-800'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {/* Playlist Switcher */}
            {playlists.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto max-w-full">
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => selectPlaylist(pl.id)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold truncate max-w-[140px] transition-colors ${
                      pl.id === activePlaylistId
                        ? 'bg-indigo-600 text-white'
                        : 'border border-current/15 opacity-80 hover:opacity-100'
                    }`}
                  >
                    {pl.name}
                  </button>
                ))}
              </div>
            )}

            {/* Track Picker */}
            {tracks.length > 0 ? (
              <select
                value={currentIdx}
                onChange={(e) => playTrackAt(Number(e.target.value))}
                className="px-2 py-1 rounded-lg border border-current/20 bg-transparent text-[11px] font-medium max-w-[220px] truncate"
              >
                {tracks.map((tr, idx) => (
                  <option key={tr.videoId} value={idx} className="text-slate-900 bg-white">
                    {idx + 1}. {tr.title}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/music')}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold"
              >
                Add Playlist in Music
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={playPrev}
              disabled={tracks.length === 0}
              title="Previous track"
              className="p-1.5 rounded-lg border border-current/15 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => (activeTrack ? togglePlayPause() : playTrackAt(currentIdx))}
              disabled={tracks.length === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold disabled:opacity-40"
            >
              {activeTrack && !isPaused ? (
                <Pause className="w-3 h-3" />
              ) : (
                <Play className="w-3 h-3" />
              )}
              {activeTrack ? (isPaused ? 'Continue' : 'Pause') : 'Play'}
            </button>
            <button
              type="button"
              onClick={playNext}
              disabled={tracks.length === 0}
              title="Next track"
              className="p-1.5 rounded-lg border border-current/15 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setAutoPlayNext(!autoPlayNext)}
              title="Auto-play next song"
              className={`px-2 py-1 rounded-lg text-[10px] font-bold ${
                autoPlayNext
                  ? 'bg-emerald-600 text-white'
                  : 'border border-current/15 opacity-70'
              }`}
            >
              Auto-Next
            </button>

            {/* MP3 / MP4 Toggle */}
            <div className="inline-flex items-center rounded-lg border border-current/15 p-0.5 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => setMediaMode('mp3')}
                className={`px-1.5 py-0.5 rounded ${
                  mediaMode === 'mp3' ? 'bg-indigo-600 text-white' : 'opacity-70'
                }`}
              >
                MP3
              </button>
              <button
                type="button"
                onClick={() => setMediaMode('mp4')}
                className={`px-1.5 py-0.5 rounded ${
                  mediaMode === 'mp4' ? 'bg-indigo-600 text-white' : 'opacity-70'
                }`}
              >
                MP4
              </button>
            </div>

            {/* Speed */}
            <select
              value={playbackRate}
              onChange={(e) => setSpeed(Number(e.target.value))}
              title="Playback speed"
              className="px-1.5 py-1 rounded-lg border border-current/15 bg-transparent text-[10px] font-bold"
            >
              {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                <option key={r} value={r} className="text-slate-900 bg-white">
                  {r}x
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={toggleMute}
              title={isMuted ? 'Unmute' : 'Mute'}
              className="p-1.5 rounded-lg border border-current/15 hover:bg-black/5 dark:hover:bg-white/10"
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => navigate('/music')}
              className="px-2 py-1 rounded-lg border border-current/15 text-[10px] font-semibold hover:bg-black/5 dark:hover:bg-white/10"
            >
              Full Player
            </button>
          </div>
        </div>
      )}

      {/* Main Book Body + Optional TOC Drawer */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {!focusMode && showToc && tocHeadings.length > 0 && (
          <aside
            className={`w-64 sm:w-72 shrink-0 border-r overflow-y-auto p-4 space-y-2 z-20 transition-all ${
              theme === 'night'
                ? 'bg-slate-900/95 border-slate-800'
                : theme === 'sepia'
                ? 'bg-[#f4ebd8]/95 border-[#e2d4b7]'
                : 'bg-slate-50/95 border-slate-200'
            } absolute inset-y-0 left-0 sm:static shadow-xl sm:shadow-none backdrop-blur-sm`}
          >
            <div className="flex items-center justify-between pb-2 border-b border-current/10">
              <span className="text-[11px] font-bold uppercase tracking-wider opacity-70">
                Table of Contents
              </span>
              <button
                type="button"
                onClick={() => setShowToc(false)}
                className="p-1 rounded-lg sm:hidden"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-0.5">
              {tocHeadings.map((h) => {
                const isCurrent =
                  activeHeading &&
                  activeHeading.toLowerCase() === h.text.toLowerCase();
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => jumpToHeading(h.text)}
                    style={{ paddingLeft: `${(h.level - 1) * 10 + 10}px` }}
                    className={`w-full text-left py-1.5 pr-2 rounded-lg text-xs leading-snug truncate transition-colors ${
                      isCurrent
                        ? 'bg-indigo-600/15 text-indigo-600 dark:text-indigo-300 font-bold'
                        : 'hover:bg-black/5 dark:hover:bg-white/10 opacity-85 hover:opacity-100'
                    }`}
                  >
                    {h.text}
                  </button>
                );
              })}
            </div>
          </aside>
        )}

        {/* Scrollable Book Page */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          onMouseMove={(e) => {
            if (readingRuler) setRulerY(e.clientY);
          }}
          onMouseUp={() => {
            if (boardMode) return;
            const sel = window.getSelection()?.toString().trim() || '';
            setSelectedText(sel.length > 4 ? sel.slice(0, 500) : '');
          }}
          className="flex-1 min-w-0 overflow-y-auto scroll-smooth px-4 sm:px-10 py-6 sm:py-12 relative"
        >
          {/* Reading Ruler Focus Strip */}
          {readingRuler && (
            <div
              style={{ top: `${rulerY - 18}px` }}
              className="fixed inset-x-0 h-9 pointer-events-none z-10 bg-indigo-500/10 border-y border-indigo-400/30"
            />
          )}

          {/* Multi-Color Highlighter + Margin Note Floating Toolbar */}
          {selectedText && (
            <div className="fixed bottom-20 left-3 right-3 sm:left-auto sm:right-6 sm:w-72 z-50 flex flex-col gap-2 p-3 rounded-2xl bg-slate-900 text-white shadow-2xl border border-slate-700 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold flex items-center gap-1.5 text-amber-300">
                  <Highlighter className="w-3.5 h-3.5" />
                  Highlight Text
                </span>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ['yellow', '#facc15'],
                      ['green', '#4ade80'],
                      ['blue', '#38bdf8'],
                      ['pink', '#f472b6'],
                    ] as const
                  ).map(([cName, hex]) => (
                    <button
                      key={cName}
                      type="button"
                      onClick={() => handleSaveHighlight(cName, false)}
                      style={{ backgroundColor: hex }}
                      title={`Highlight ${cName}`}
                      className="w-5 h-5 rounded-full hover:scale-110 transition-transform ring-1 ring-white/40"
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedText('')}
                  className="opacity-70 hover:opacity-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                type="text"
                value={highlightNoteInput}
                onChange={(e) => setHighlightNoteInput(e.target.value)}
                placeholder="Optional margin note..."
                className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[11px] text-white"
              />
              <button
                type="button"
                onClick={() => handleSaveHighlight('yellow', true)}
                className="w-full py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 font-bold text-[11px]"
              >
                Highlight + Save to Flashcards
              </button>
              <button
                type="button"
                disabled={explainingText}
                onClick={async () => {
                  setExplainingText(true);
                  setSnippetExplanation(null);
                  try {
                    const res = await explainSnippetSimply(selectedText, state.title || state.subtitle);
                    setSnippetExplanation(res.explanation);
                  } finally {
                    setExplainingText(false);
                  }
                }}
                className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 font-bold text-[11px] inline-flex items-center justify-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                {explainingText ? 'Explaining...' : 'Explain Simply'}
              </button>
              {snippetExplanation && (
                <div className="p-2 rounded-lg bg-slate-800/95 border border-emerald-500/40 text-[11px] leading-relaxed text-slate-100 max-h-40 overflow-y-auto">
                  {snippetExplanation}
                </div>
              )}
            </div>
          )}

          {/* Floating Search Inside Book Bar */}
          {showSearchBar && (
            <div className="sticky top-2 z-30 max-w-md mx-auto mb-3 p-2 rounded-xl bg-slate-900/95 text-white border border-slate-700 shadow-xl flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') jumpToSearchMatch(e.shiftKey ? searchMatchIdx - 1 : searchMatchIdx + 1);
                  if (e.key === 'Escape') setShowSearchBar(false);
                }}
                placeholder="Find in notes..."
                className="flex-1 bg-transparent text-xs outline-none placeholder:text-slate-400 min-w-0"
              />
              <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                {searchMatchCount > 0 ? `${searchMatchIdx + 1}/${searchMatchCount}` : '0/0'}
              </span>
              <button
                type="button"
                onClick={() => jumpToSearchMatch(searchMatchIdx - 1)}
                className="p-1 rounded hover:bg-slate-800"
                title="Previous match"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => jumpToSearchMatch(searchMatchIdx + 1)}
                className="p-1 rounded hover:bg-slate-800"
                title="Next match"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowSearchBar(false)}
                className="p-1 rounded hover:bg-slate-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <article
            ref={articleRef}
            onTouchStart={(e) => {
              if (!pageMode) return;
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (!pageMode || touchStartX.current === null) return;
              const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
              touchStartX.current = null;
              if (dx < -50 && pageIndex < pages.length - 1) setPageIndex((p) => p + 1);
              if (dx > 50 && pageIndex > 0) setPageIndex((p) => p - 1);
            }}
            className={`${widePage ? 'max-w-[92ch]' : 'max-w-[70ch]'} mx-auto leading-[1.85] overflow-x-auto pb-24 relative`}
            style={{ fontSize: `${fontSize}px` }}
          >
            {/* Whiteboard / Freehand Pen & Marker Overlay */}
            <ReaderBoardOverlay
              docKey={docProgressKey}
              active={boardMode}
              onClose={() => setBoardMode(false)}
            />
            {loading ? (
              <div className="py-24 flex flex-col items-center justify-center gap-3 text-xs opacity-65">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
                Opening book...
              </div>
            ) : error ? (
              <div className="py-20 text-center space-y-2 text-xs text-rose-500">
                <p>{error}</p>
              </div>
            ) : !markdown.trim() ? (
              <div className="py-24 text-center space-y-2 opacity-60 text-sm">
                <FileText className="w-8 h-8 mx-auto opacity-50" />
                <p>No notes content to read yet.</p>
              </div>
            ) : (
              <div
                onClick={(e) => {
                  if (!clozeMode) return;
                  const target = (e.target as HTMLElement)?.closest('strong, code, pre');
                  if (target) {
                    const cur = target.getAttribute('data-revealed') === 'true';
                    target.setAttribute('data-revealed', cur ? 'false' : 'true');
                  }
                }}
                className={`${
                  theme === 'night'
                    ? 'dark'
                    : theme === 'sepia'
                    ? '[&_[data-md-heading]]:!text-[#2c1f12] [&_[data-md-heading]]:!border-[#d6c5a3] [&_h1]:!text-[#2c1f12] [&_h2]:!text-[#332415] [&_h3]:!text-[#3a2a19] [&_h4]:!text-[#3a2a19] [&_p]:!text-[#3a2c1d] [&_li]:!text-[#3a2c1d] [&_strong]:!text-[#1f140a] [&_em]:!text-[#4a3723] [&_blockquote]:!text-[#4a3723] [&_blockquote]:!bg-[#efe3ca] [&_a]:!text-amber-800 [&_hr]:!border-[#d6c5a3] [&_th]:!text-[#2c1f12] [&_td]:!text-[#3a2c1d]'
                    : '[&_[data-md-heading]]:!text-slate-900 [&_[data-md-heading]]:!border-slate-200 [&_h1]:!text-slate-900 [&_h2]:!text-slate-900 [&_h3]:!text-slate-800 [&_h4]:!text-slate-800 [&_p]:!text-slate-700 [&_li]:!text-slate-700 [&_strong]:!text-slate-950 [&_em]:!text-slate-700 [&_blockquote]:!text-slate-700 [&_blockquote]:!bg-slate-100 [&_a]:!text-indigo-700 [&_hr]:!border-slate-200 [&_th]:!text-slate-900 [&_td]:!text-slate-700'
                } ${
                  clozeMode
                    ? '[&_strong]:blur-[5px] [&_strong]:cursor-pointer [&_strong]:transition-all [&_strong:hover]:blur-none [&_strong[data-revealed=true]]:!blur-none [&_code]:blur-[5px] [&_code]:cursor-pointer [&_code]:transition-all [&_code:hover]:blur-none [&_code[data-revealed=true]]:!blur-none'
                    : ''
                }`}
              >
                <MarkdownRenderer
                  text={pageMode ? pages[pageIndex] || '' : markdown}
                  className="!text-[length:inherit] space-y-1.5"
                />
                {pageMode && pages.length > 1 && (
                  <div className="mt-8 pt-4 border-t border-current/15 flex items-center justify-between gap-2 text-xs font-bold">
                    <button
                      type="button"
                      disabled={pageIndex === 0}
                      onClick={() => {
                        setPageIndex((p) => Math.max(0, p - 1));
                        scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-current/20 disabled:opacity-35 hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev Page
                    </button>
                    <span className="tabular-nums opacity-75">
                      Page {pageIndex + 1} / {pages.length}
                    </span>
                    <button
                      type="button"
                      disabled={pageIndex >= pages.length - 1}
                      onClick={() => {
                        setPageIndex((p) => Math.min(pages.length - 1, p + 1));
                        scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-current/20 disabled:opacity-35 hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      Next Page
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Auto-Visible PYQs Asked on This Topic (Zero clicks required) */}
            {!loading && matchedPyqs.length > 0 && (
              <details
                open
                className="mt-10 rounded-2xl border border-amber-500/35 bg-amber-500/5 p-4 space-y-3 text-xs"
              >
                <summary className="cursor-pointer font-extrabold text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2 select-none">
                  <span className="inline-flex items-center gap-2">
                    <Award className="w-4 h-4" />
                    GATE PYQs Asked on This Topic ({matchedPyqs.length})
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      const session = {
                        testTitle: `PYQ Drill: ${state.title || matchedTopic?.topic_name || 'Topic'}`,
                        totalMinutes: Math.max(5, matchedPyqs.length * 3),
                        questions: matchedPyqs.map((p, idx) => ({
                          id: p.id,
                          number: idx + 1,
                          type: (p.options.length > 0 ? 'MCQ' : 'NAT') as 'MCQ' | 'NAT',
                          marks: (idx % 2 === 0 ? 1 : 2) as 1 | 2,
                          subject: p.subject,
                          prompt: `[GATE ${p.year}] ${p.question}`,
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
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
                  >
                    Practice in CBT
                  </button>
                </summary>

                <div className="space-y-3 pt-2">
                  {matchedPyqs.map((p, idx) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl border border-current/15 bg-black/5 dark:bg-white/5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                          {/^gate\b/i.test(p.year) ? p.year : `GATE ${p.year}`} {p.paper && p.paper !== 'BOTH' ? `(${p.paper})` : ''} · {p.topic}
                        </span>
                        <span className="text-[10px] opacity-60">Q{idx + 1}</span>
                      </div>
                      <p className="font-semibold leading-relaxed">{p.question}</p>
                      {p.options.length > 0 && (
                        <ul className="space-y-1 pl-1 text-[11px] opacity-85">
                          {p.options.map((opt, oi) => (
                            <li key={oi}>{opt}</li>
                          ))}
                        </ul>
                      )}
                      <details className="pt-1">
                        <summary className="cursor-pointer text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                          Answer &amp; Proper Explanation
                        </summary>
                        <div className="mt-1.5 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-1 text-[11px]">
                          <div className="font-bold text-emerald-700 dark:text-emerald-300">
                            Answer: {p.correctAnswer}
                          </div>
                          <div className="leading-relaxed opacity-90">{p.explanation}</div>
                        </div>
                      </details>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </article>
        </div>

        {/* Right Drawer: Highlights, Margin Notes & Bookmarks */}
        {!focusMode && showAnnotations && (
          <aside
            className={`w-72 sm:w-80 shrink-0 border-l overflow-y-auto p-4 space-y-4 z-20 ${
              theme === 'night'
                ? 'bg-slate-900/95 border-slate-800'
                : theme === 'sepia'
                ? 'bg-[#f4ebd8]/95 border-[#e2d4b7]'
                : 'bg-slate-50/95 border-slate-200'
            } absolute inset-y-0 right-0 sm:static shadow-xl sm:shadow-none backdrop-blur-sm`}
          >
            <div className="flex items-center justify-between pb-2 border-b border-current/10">
              <span className="text-[11px] font-bold uppercase tracking-wider opacity-75">
                Book Annotations
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWidePage((w) => !w)}
                  className="px-2 py-0.5 rounded border border-current/20 text-[10px] font-bold"
                >
                  {widePage ? 'Narrow' : 'Wide'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAnnotations(false)}
                  className="p-1 rounded-lg sm:hidden"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Bookmarks */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold">Bookmarks ({docBookmarks.length})</span>
                <button
                  type="button"
                  onClick={handleAddBookmark}
                  className="px-2 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold"
                >
                  + Bookmark ({scrollPct}%)
                </button>
              </div>
              {docBookmarks.map((b) => (
                <div
                  key={b.id}
                  className="p-2 rounded-xl border border-current/15 flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const el = scrollRef.current;
                      if (el) el.scrollTop = (b.pct / 100) * (el.scrollHeight - el.clientHeight);
                    }}
                    className="text-left truncate flex-1 font-semibold hover:underline"
                  >
                    {b.pct}% — {b.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = bookmarks.filter((x) => x.id !== b.id);
                      setBookmarks(next);
                      localStorage.setItem('avdhut_reader_bookmarks_v1', JSON.stringify(next));
                      pushCloudState(user?.id, 'reader_bookmarks', next);
                    }}
                    className="opacity-60 hover:opacity-100 text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Highlights */}
            <div className="space-y-2 pt-2 border-t border-current/10">
              <span className="text-xs font-extrabold">Highlights ({docHighlights.length})</span>
              {docHighlights.length === 0 ? (
                <p className="text-[11px] opacity-65">
                  Select any text in the book to highlight in Yellow, Green, Sky, or Pink.
                </p>
              ) : (
                docHighlights.map((hl) => (
                  <div
                    key={hl.id}
                    className="p-2.5 rounded-xl border border-current/15 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase opacity-70">{hl.color}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = highlightsV2.filter((x) => x.id !== hl.id);
                          setHighlightsV2(next);
                          localStorage.setItem('avdhut_reader_highlights_v2', JSON.stringify(next));
                          pushCloudState(user?.id, 'reader_highlights', next);
                        }}
                        className="opacity-60 hover:opacity-100 text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const mark = articleRef.current?.querySelector(`mark[data-reader-hl="${hl.id}"]`);
                        mark?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }}
                      className="text-left line-clamp-3 italic hover:underline"
                    >
                      &ldquo;{hl.text}&rdquo;
                    </button>
                    {hl.note && (
                      <div className="text-[11px] font-semibold text-indigo-500">Note: {hl.note}</div>
                    )}
                  </div>
                ))
              )}
            </div>
          </aside>
        )}

        {/* Floating Exit Focus Mode Pill */}
        {focusMode && (
          <button
            type="button"
            onClick={() => setFocusMode(false)}
            className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-900/85 hover:bg-slate-900 text-white text-xs font-semibold shadow-lg backdrop-blur-md border border-white/15 transition-all"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            Exit Focus ({scrollPct}%)
          </button>
        )}
      </div>

      {/* Short Revision Summary Modal */}
      {showSummaryModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setShowSummaryModal(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold truncate">Short Revision Summary</h2>
                  {summaryResult && (
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {summaryResult.source === 'openrouter'
                        ? 'OpenRouter Free AI'
                        : summaryResult.source === 'groq'
                        ? 'Groq Free AI'
                        : summaryResult.source === 'gemini'
                        ? 'Gemini Free AI'
                        : 'Offline Smart Summary'}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={summaryLoading}
                  onClick={() => handleOpenSummary(true)}
                  title="Regenerate summary"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${summaryLoading ? 'animate-spin' : ''}`} />
                </button>
                {summaryResult && (
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(summaryResult.summary);
                      setSummaryCopied(true);
                      setTimeout(() => setSummaryCopied(false), 1800);
                    }}
                    title="Copy summary"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold"
                  >
                    {summaryCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">{summaryCopied ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowSummaryModal(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 text-sm">
              {summaryLoading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
                  <span>Summarizing notes for quick revision...</span>
                </div>
              ) : summaryResult ? (
                <MarkdownRenderer text={summaryResult.summary} className="space-y-2 text-xs sm:text-sm" />
              ) : null}
            </div>

            {summaryResult && !summaryLoading && (
              <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap bg-slate-50/70 dark:bg-slate-950/40">
                <button
                  type="button"
                  onClick={async () => {
                    await addFlashcard(
                      matchedTopic?.subject_id || null,
                      `Short Revision: ${state.title || matchedTopic?.topic_name || 'Notes'}`,
                      summaryResult.summary
                    );
                    showToast({
                      type: 'success',
                      title: 'Saved to Flashcards',
                      message: 'Short revision summary added to your Formula/Revision deck.',
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>Save as Flashcard</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (readingSummary) {
                      stopSummarySpeechRef.current?.();
                      setReadingSummary(false);
                      return;
                    }
                    const spoken = humanizeTechnicalSpeech(summaryResult.summary);
                    const chunks = splitIntoSpeechChunks(spoken);
                    setReadingSummary(true);
                    stopSummarySpeechRef.current = speakChunksWithPauses(chunks, {
                      rate: 0.98,
                      pauseMs: 340,
                      onDone: () => setReadingSummary(false),
                    });
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                    readingSummary
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>{readingSummary ? 'Stop Reading' : 'Read Summary'}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!summaryResult?.summary) return;
                    try {
                      const { audioUrl } = await generateStudioSpeech(summaryResult.summary, 'kore');
                      const audio = new Audio(audioUrl);
                      audio.play().catch(() => {});
                    } catch (err) {
                      window.alert((err as Error).message || 'Studio AI Voice failed.');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-xs font-semibold transition-colors"
                  title="Gemini 3.8 Flash TTS (10 RPD Studio Voice)"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Studio AI Voice</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mistake Notebook Modal */}
      {showMistakesModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setShowMistakesModal(false)}
        >
          <div
            className="w-full max-w-xl max-h-[85vh] rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold truncate">Mistake Notebook</h2>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {matchedTopic
                      ? `Filtered by subject (${scopedMistakes.length} logged, ${unresolvedMistakeCount} open)`
                      : `All mistakes (${scopedMistakes.length} logged, ${unresolvedMistakeCount} open)`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {scopedMistakes.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        setShowMistakesModal(false);
                        setShowQuizModal(true);
                        setQuizLoading(true);
                        setQuizAnswers({});
                        try {
                          const res = await generateMistakeTrapQuiz(scopedMistakes);
                          setQuizQuestions(res.questions);
                        } finally {
                          setQuizLoading(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold"
                      title="Generate 5-question AI quiz targeting your mistakes"
                    >
                      <Sparkles className="w-3 h-3" />
                      AI Quiz (5 Qs)
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setShowMistakesModal(false);
                        showToast({
                          type: 'info',
                          title: 'Building AI Mistake Test...',
                          message: 'Creating a GATE CBT test from your mistakes.',
                        });
                        const res = await generateMistakeTrapQuiz(scopedMistakes);
                        const session = {
                          testTitle: `AI Mistake Trap Test (${res.questions.length} Qs)`,
                          totalMinutes: Math.max(5, res.questions.length * 3),
                          questions: res.questions.map((q, idx) => ({
                            id: `mistake-cbt-${Date.now()}-${idx}`,
                            number: idx + 1,
                            type: 'MCQ' as const,
                            marks: (q.marks || 2) as 1 | 2,
                            subject: state.title || 'Mistake Trap Drill',
                            prompt: q.question,
                            options: q.options.map((opt, oi) => ({
                              key: ['A', 'B', 'C', 'D'][oi] || String(oi + 1),
                              text: opt.replace(/^\(?[A-D][.)]\s*/i, ''),
                            })),
                            correctAnswer: ['A', 'B', 'C', 'D'][q.correctIndex] || 'A',
                            explanation: q.explanation,
                          })),
                        };
                        navigate('/cbt/exam', { state: { session } });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold"
                      title="Launch full GATE CBT exam from your mistakes"
                    >
                      <Play className="w-3 h-3" />
                      CBT Test
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setShowMistakesModal(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!mistakeTitle.trim()) return;
                await addMistake({
                  subject_id: matchedTopic?.subject_id || null,
                  mock_test_id: null,
                  title: mistakeTitle.trim(),
                  category: mistakeCategory,
                  fix_note: mistakeFixNote.trim() || null,
                  image_url: null,
                });
                setMistakeTitle('');
                setMistakeFixNote('');
              }}
              className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-slate-50/70 dark:bg-slate-950/40"
            >
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={mistakeTitle}
                  onChange={(e) => setMistakeTitle(e.target.value)}
                  placeholder="What went wrong or trap to remember..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none focus:ring-2 focus:ring-rose-500"
                />
                <select
                  value={mistakeCategory}
                  onChange={(e) => setMistakeCategory(e.target.value as MistakeCategory)}
                  className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
                >
                  <option value="Conceptual Gap">Conceptual Gap</option>
                  <option value="Formula Forgotten">Formula Forgotten</option>
                  <option value="Silly / Calculation">Silly / Calculation</option>
                  <option value="Time Pressure">Time Pressure</option>
                </select>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={mistakeFixNote}
                  onChange={(e) => setMistakeFixNote(e.target.value)}
                  placeholder="Fix / rule to remember next time (optional)"
                  className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none focus:ring-2 focus:ring-rose-500"
                />
                <button
                  type="submit"
                  disabled={!mistakeTitle.trim()}
                  className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold shrink-0"
                >
                  + Log Mistake
                </button>
              </div>
            </form>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {scopedMistakes.length === 0 ? (
                <p className="text-center py-8 text-xs text-slate-500 dark:text-slate-400">
                  No mistakes logged here yet. Add any trap or conceptual gap above.
                </p>
              ) : (
                scopedMistakes.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-xl border text-xs space-y-1.5 transition-colors ${
                      m.is_resolved
                        ? 'border-emerald-500/30 bg-emerald-500/5 opacity-75'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleMistakeResolved(m.id)}
                        className="flex items-start gap-2 text-left flex-1 min-w-0"
                      >
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            m.is_resolved ? 'text-emerald-500' : 'text-slate-400'
                          }`}
                        />
                        <span
                          className={`font-semibold ${
                            m.is_resolved ? 'line-through text-slate-400' : ''
                          }`}
                        >
                          {m.title}
                        </span>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[10px] font-bold">
                          {m.category}
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteMistake(m.id)}
                          className="p-1 text-slate-400 hover:text-rose-500"
                          title="Delete mistake"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {m.fix_note && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 pl-6">
                        Fix: {m.fix_note}
                      </p>
                    )}
                  </div>
                ))
              )}
              {!quizLoading && quizQuestions.length > 0 && Object.keys(quizAnswers).length === quizQuestions.length && (
                <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-between text-xs font-bold">
                  <span>GATE Score Summary</span>
                  <span className="tabular-nums text-indigo-600 dark:text-indigo-300">
                    {quizQuestions.reduce((acc, q, i) => {
                      const m = q.marks || (i === 0 ? 1 : 2);
                      return acc + (quizAnswers[i] === q.correctIndex ? m : -(m / 3));
                    }, 0).toFixed(2)}{' '}
                    / {quizQuestions.reduce((acc, q, i) => acc + (q.marks || (i === 0 ? 1 : 2)), 0)} Marks
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* In-Book Quick Quiz Modal (3 MCQs) */}
      {showQuizModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setShowQuizModal(false)}
        >
          <div
            className="w-full max-w-xl max-h-[85vh] rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-indigo-500" />
                <div>
                  <h2 className="text-sm font-bold">GATE Practice Quiz (3 Questions)</h2>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Tailored for GATE CS/DA · +1/+2 marks &amp; -1/3 negative marking
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={quizLoading}
                  onClick={() => handleOpenQuiz(true)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="New Questions"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${quizLoading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowQuizModal(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {quizLoading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
                  <span>Generating 3 quick MCQs from your notes...</span>
                </div>
              ) : (
                quizQuestions.map((q, qi) => {
                  const chosen = quizAnswers[qi];
                  const answered = chosen !== undefined;
                  return (
                    <div key={qi} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                          {q.tag || 'GATE MCQ'}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500">
                          {q.marks || (qi === 0 ? 1 : 2)} {(q.marks || (qi === 0 ? 1 : 2)) === 1 ? 'Mark' : 'Marks'}
                        </span>
                      </div>
                      <div className="text-xs sm:text-sm font-bold">
                        Q{qi + 1}. {q.question}
                      </div>
                      <div className="space-y-1.5">
                        {q.options.map((opt, oi) => {
                          const isCorrect = oi === q.correctIndex;
                          const isChosen = chosen === oi;
                          let cls = 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60';
                          if (answered) {
                            if (isCorrect) cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold';
                            else if (isChosen) cls = 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300';
                          }
                          return (
                            <button
                              key={oi}
                              type="button"
                              disabled={answered}
                              onClick={() => setQuizAnswers((prev) => ({ ...prev, [qi]: oi }))}
                              className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors ${cls}`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {answered && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 p-2 rounded-lg">
                          {q.explanation}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
              {!quizLoading && quizQuestions.length > 0 && Object.keys(quizAnswers).length === quizQuestions.length && (
                <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-between text-xs font-bold">
                  <span>GATE Score Summary</span>
                  <span className="tabular-nums text-indigo-600 dark:text-indigo-300">
                    {quizQuestions.reduce((acc, q, i) => {
                      const m = q.marks || (i === 0 ? 1 : 2);
                      return acc + (quizAnswers[i] === q.correctIndex ? m : -(m / 3));
                    }, 0).toFixed(2)}{' '}
                    / {quizQuestions.reduce((acc, q, i) => acc + (q.marks || (i === 0 ? 1 : 2)), 0)} Marks
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Chapter-to-Mind-Map Visualizer Modal */}
      {showMindMapModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setShowMindMapModal(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[88vh] rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <GitBranch className="w-4 h-4 text-indigo-500 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold truncate">Chapter-to-Mind-Map Visualizer</h2>
                  {mindMapResult && (
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {mindMapResult.source === 'openrouter'
                        ? 'OpenRouter Free AI'
                        : mindMapResult.source === 'groq'
                        ? 'Groq Free AI'
                        : mindMapResult.source === 'gemini'
                        ? 'Gemini Free AI'
                        : 'Structured Concept Tree'}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={mindMapLoading}
                  onClick={() => handleOpenMindMap(true)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Regenerate Mind Map"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${mindMapLoading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowMindMapModal(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              {mindMapLoading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
                  <span>Building interactive concept map...</span>
                </div>
              ) : mindMapResult ? (
                <div className="space-y-6">
                  {/* Root Node */}
                  <div className="flex justify-center">
                    <div className="px-5 py-2.5 rounded-2xl bg-indigo-600 text-white font-extrabold text-sm shadow-md text-center">
                      {mindMapResult.root}
                    </div>
                  </div>

                  {/* Visual Connector */}
                  <div className="h-4 w-px bg-indigo-400/50 mx-auto -my-4" />

                  {/* Branch Cards Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {mindMapResult.branches.map((branch, bi) => {
                      const accents = [
                        'border-indigo-500/40 bg-indigo-500/5',
                        'border-emerald-500/40 bg-emerald-500/5',
                        'border-amber-500/40 bg-amber-500/5',
                        'border-rose-500/40 bg-rose-500/5',
                        'border-sky-500/40 bg-sky-500/5',
                        'border-purple-500/40 bg-purple-500/5',
                      ];
                      return (
                        <div
                          key={bi}
                          className={`rounded-2xl border p-3.5 space-y-2 ${accents[bi % accents.length]}`}
                        >
                          <div className="text-xs font-extrabold text-slate-900 dark:text-slate-100 pb-1.5 border-b border-current/10">
                            {branch.title}
                          </div>
                          <ul className="space-y-1.5">
                            {branch.nodes.map((node, ni) => (
                              <li
                                key={ni}
                                className="text-[11px] leading-snug text-slate-700 dark:text-slate-300 flex items-start gap-1.5"
                              >
                                <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 mt-1.5 shrink-0" />
                                <span>{node}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              {!quizLoading && quizQuestions.length > 0 && Object.keys(quizAnswers).length === quizQuestions.length && (
                <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-between text-xs font-bold">
                  <span>GATE Score Summary</span>
                  <span className="tabular-nums text-indigo-600 dark:text-indigo-300">
                    {quizQuestions.reduce((acc, q, i) => {
                      const m = q.marks || (i === 0 ? 1 : 2);
                      return acc + (quizAnswers[i] === q.correctIndex ? m : -(m / 3));
                    }, 0).toFixed(2)}{' '}
                    / {quizQuestions.reduce((acc, q, i) => acc + (q.marks || (i === 0 ? 1 : 2)), 0)} Marks
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Commute Audio Mode Floating Player Bar */}
      {podcastOpen && audioSections.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[94vw] max-w-lg rounded-2xl bg-slate-900/95 text-white border border-slate-700 shadow-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 backdrop-blur-md">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
              Commute Audio · Section {podcastIdx + 1}/{audioSections.length}
            </div>
            <div className="text-xs font-semibold truncate">
              {audioSections[podcastIdx]?.title}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={podcastIdx === 0}
              onClick={() => speakPodcastSection(podcastIdx - 1)}
              className="p-1.5 rounded-lg hover:bg-slate-800 disabled:opacity-35"
              title="Previous section"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (podcastPlaying) {
                  window.speechSynthesis?.cancel();
                  setPodcastPlaying(false);
                } else {
                  speakPodcastSection(podcastIdx);
                }
              }}
              className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
              title={podcastPlaying ? 'Pause' : 'Play'}
            >
              {podcastPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              disabled={podcastIdx >= audioSections.length - 1}
              onClick={() => speakPodcastSection(podcastIdx + 1)}
              className="p-1.5 rounded-lg hover:bg-slate-800 disabled:opacity-35"
              title="Next section"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                const nextRate = podcastRate >= 2 ? 1 : Number((podcastRate + 0.25).toFixed(2));
                setPodcastRate(nextRate);
                if (podcastPlaying) speakPodcastSection(podcastIdx, nextRate);
              }}
              className="px-2 py-1 rounded-lg bg-slate-800 text-[10px] font-bold tabular-nums"
              title="Playback speed"
            >
              {podcastRate}x
            </button>
            <button
              type="button"
              onClick={() => {
                window.speechSynthesis?.cancel();
                setPodcastPlaying(false);
                setPodcastOpen(false);
              }}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
              title="Close audio mode"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* GATE Virtual Scientific Calculator */}
      <GateCalculatorModal isOpen={showCalcModal} onClose={() => setShowCalcModal(false)} />

      {/* AI Note Accuracy & Fact-Check Modal */}
      {showAuditModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setShowAuditModal(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold truncate">AI Note Fact-Check &amp; GATE Audit</h2>
                  {auditResult && (
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {auditResult.source === 'openrouter'
                        ? 'OpenRouter Free AI'
                        : auditResult.source === 'groq'
                        ? 'Groq Free AI'
                        : auditResult.source === 'gemini'
                        ? 'Gemini Free AI'
                        : 'Offline Structural Check'}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={auditLoading}
                  onClick={() => handleVerifyNotes(true)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Re-audit notes"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${auditLoading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowAuditModal(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 text-sm">
              {auditLoading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
                  <span>Fact-checking formulas, definitions &amp; GATE corner cases...</span>
                </div>
              ) : auditResult ? (
                <MarkdownRenderer text={auditResult.summary} className="space-y-2 text-xs sm:text-sm" />
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* GATE PYQs Asked on This Topic Modal */}
      {showPyqModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setShowPyqModal(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Award className="w-4 h-4 text-amber-500 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold truncate">
                    GATE PYQs Asked Here ({matchedPyqs.length})
                  </h2>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Matched from your uploaded PYQ papers ({pyqBank.length} total in bank)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {matchedPyqs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const session = {
                        testTitle: `PYQ Drill: ${state.title || matchedTopic?.topic_name || 'Topic'}`,
                        totalMinutes: Math.max(5, matchedPyqs.length * 3),
                        questions: matchedPyqs.map((p, idx) => ({
                          id: p.id,
                          number: idx + 1,
                          type: (p.options.length > 0 ? 'MCQ' : 'NAT') as 'MCQ' | 'NAT',
                          marks: (idx % 2 === 0 ? 1 : 2) as 1 | 2,
                          subject: p.subject,
                          prompt: `[GATE ${p.year}] ${p.question}`,
                          options: p.options.slice(0, 4).map((o, oi) => ({
                            key: ['A', 'B', 'C', 'D'][oi] || String(oi + 1),
                            text: o.replace(/^\(?[A-D][.)]\s*/i, ''),
                          })),
                          correctAnswer: p.correctAnswer,
                          explanation: p.explanation,
                        })),
                      };
                      setShowPyqModal(false);
                      navigate('/cbt/exam', { state: { session } });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
                  >
                    Practice in CBT
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPyqModal(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              {matchedPyqs.length === 0 ? (
                <div className="py-10 text-center space-y-2 text-xs text-slate-500 dark:text-slate-400">
                  <p>
                    {pyqBank.length === 0
                      ? 'No PYQ papers uploaded yet. Go to MD Reader → Upload PYQ Paper to extract questions.'
                      : 'No PYQs matched this exact topic title yet.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/md-reader')}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-semibold text-xs"
                  >
                    Open MD Reader to Upload PYQ Paper
                  </button>
                </div>
              ) : (
                matchedPyqs.map((p, idx) => {
                  const open = Boolean(revealedPyqIds[p.id]);
                  return (
                    <div
                      key={p.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                          GATE {p.year} · {p.topic}
                        </span>
                        <span className="text-[10px] text-slate-400">Q{idx + 1}</span>
                      </div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100 leading-relaxed">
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
                        {open ? 'Hide Answer & Explanation' : 'Show Answer & Proper Explanation'}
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
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
