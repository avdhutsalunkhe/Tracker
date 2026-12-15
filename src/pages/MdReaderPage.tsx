import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { useData } from '../context/DataContext';
import { useWakeLock } from '../hooks/useWakeLock';
import { MarkdownRenderer } from '../components/common/MarkdownRenderer';
import { AuthModal } from '../components/auth/AuthModal';
import { QrHandoffModal } from '../components/common/QrHandoffModal';
import { PersonalCanvaStudio } from '../components/reader/PersonalCanvaStudio';
import { markdownToHtml, htmlToMarkdown } from '../utils/mdHtmlConverter';
import { convertPdfToMarkdown } from '../lib/pdfToMarkdown';
import { extractPyqQuestionsFromPaper, analyzeAndTitleMarkdownNote, MdNoteAnalysis, mergeTranscriptMissingPointsIntoNotes } from '../lib/summarizer';
import { fetchMatchingLectureTranscripts } from '../lib/lectureTranscripts';
import {
  PyqBankItem,
  PyqPaperDomain,
  loadPyqBank,
  savePyqItemsToBank,
  syncPyqBankFromCloud,
} from '../lib/pyqBank';
import { MD_SAMPLE_NOTES, MD_SAMPLE_DPP, MD_SAMPLE_PYQ } from '../lib/mdSamples';
import {
  MdLibraryBook,
  loadBookLibrary,
  loadBookLibraryFromIdb,
  saveBookToLibrary,
  deleteBookFromLibrary,
  syncBookLibraryFromCloud,
} from '../lib/bookLibrary';
import {
  StudyDocument,
  StudyDocCategory,
  fetchStudyDocuments,
  getCachedStudyDocuments,
  fetchStudyDocumentText,
  uploadStudyDocument,
  deleteStudyDocument,
  formatFileSize,
} from '../lib/studyDocuments';
import {
  BookOpen,
  Edit3,
  Code2,
  Columns,
  Upload,
  Save,
  Download,
  Copy,
  Check,
  FileText,
  FolderOpen,
  Lock,
  LogIn,
  Plus,
  Sun,
  Moon,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  Quote,
  Heading1,
  Heading2,
  Heading3,
  Undo2,
  Redo2,
  Link as LinkIcon,
  Minus,
  Trash2,
  Loader2,
  ListTree,
  ZoomIn,
  ZoomOut,
  X,
  ArrowLeft,
  Share2,
  QrCode,
  Search,
  AlertTriangle,
} from 'lucide-react';

function encodeMdShare(md: string): string {
  try {
    const bytes = new TextEncoder().encode(md);
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}

function decodeMdShare(b64: string): string {
  try {
    const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
    const pad = norm + '='.repeat((4 - (norm.length % 4)) % 4);
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

type AccessMode = 'read' | 'edit' | 'source' | 'split';

const DEFAULT_WELCOME_MD = `# Welcome to Markdown Reader & Visual Editor

Open any \`.md\` file from your computer or start writing right here — **no login required** for reading or editing!

## Features Available Without Login
- **Read Mode**: Clean formatted view with math, tables, and runnable code blocks.
- **Text Edit Mode**: Edit directly in formatted text (headings, bold, lists, quotes) — no need to type raw Markdown syntax.
- **Raw .md Mode & Split View**: Switch anytime if you want to inspect or paste raw Markdown.
- **Open & Export**: Drag & drop any \`.md\` file to read/edit, or download your changes as \`.md\`.

## Cloud Save (Login Required)
Click **Save to Account** whenever you want to store your document permanently in your Study Hub. If you're not signed in yet, you'll be prompted to log in without losing your current work.
`;

const CATEGORIES: StudyDocCategory[] = [
  'Notes',
  'DPP',
  'Practice Questions',
  'Test Questions',
];

export const MdReaderPage: React.FC = () => {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const { mistakes } = useData();
  useWakeLock(true);
  const navigate = useNavigate();
  const location = useLocation();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const pyqInputRef = useRef<HTMLInputElement | null>(null);
  const [libraryBooks, setLibraryBooks] = useState<MdLibraryBook[]>(() => loadBookLibrary());
  const [convertingPdf, setConvertingPdf] = useState<string | null>(null);
  const [pyqBank, setPyqBank] = useState<PyqBankItem[]>(() => loadPyqBank());
  const [pyqDomain, setPyqDomain] = useState<PyqPaperDomain>('BOTH');
  const [analyzingPyq, setAnalyzingPyq] = useState<string | null>(null);
  const [noteAnalysis, setNoteAnalysis] = useState<MdNoteAnalysis | null>(null);
  const [globalLibQuery, setGlobalLibQuery] = useState('');

  useEffect(() => {
    loadBookLibraryFromIdb().then((books) => {
      if (books.length > 0) setLibraryBooks(books);
    });
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    syncBookLibraryFromCloud(user.id).then((merged) => setLibraryBooks(merged));
    syncPyqBankFromCloud(user.id).then((merged) => setPyqBank(merged));
  }, [user?.id]);

  const handlePyqPaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setAnalyzingPyq('Extracting text...');
      let text = '';
      if (file.name.toLowerCase().endsWith('.pdf')) {
        const res = await convertPdfToMarkdown(file, (p, total) => {
          setAnalyzingPyq(`Reading page ${p}/${total}...`);
        });
        text = res.markdown;
      } else {
        text = await file.text();
      }
      setAnalyzingPyq('AI analyzing PYQs...');
      const { items } = await extractPyqQuestionsFromPaper(
        text,
        file.name.replace(/\.(pdf|md|txt)$/i, ''),
        pyqDomain === 'BOTH' ? undefined : pyqDomain
      );
      const updated = savePyqItemsToBank(items, user?.id);
      setPyqBank(updated);
      showToast({
        type: 'success',
        title: 'PYQ Paper Analyzed!',
        message: `Extracted ${items.length} PYQs (${updated.length} total in bank). Open any topic notes to see matching PYQs!`,
      });
    } catch (err: unknown) {
      const error = err as Error;
      showToast({
        type: 'error',
        title: 'PYQ Analysis Failed',
        message: error.message || 'Could not parse this PYQ paper.',
      });
    } finally {
      setAnalyzingPyq(null);
      if (pyqInputRef.current) pyqInputRef.current.value = '';
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setConvertingPdf('Starting...');
      const res = await convertPdfToMarkdown(file, (p, total) => {
        setConvertingPdf(`Page ${p}/${total}`);
      });
      const book: MdLibraryBook = {
        id: `book-${Date.now()}`,
        title: res.title,
        markdown: res.markdown,
        pageCount: res.pageCount,
        originalBytes: res.originalBytes,
        markdownBytes: res.markdownBytes,
        createdAt: new Date().toISOString(),
      };
      const updated = saveBookToLibrary(book, user?.id);
      setLibraryBooks(updated);
      setTitle(res.title);
      lastHtmlSyncRef.current = '';
      setMarkdown(res.markdown);
      setMode('read');
      showToast({
        type: 'success',
        title: 'PDF Converted to .md Book',
        message: `${formatFileSize(res.originalBytes)} PDF → ${formatFileSize(res.markdownBytes)} .md (${res.savedPct}% smaller)`,
      });
    } catch (err: unknown) {
      const error = err as Error;
      showToast({
        type: 'error',
        title: 'PDF Conversion Failed',
        message: error.message || 'Could not extract text from this PDF.',
      });
    } finally {
      setConvertingPdf(null);
      if (pdfInputRef.current) pdfInputRef.current.value = '';
    }
  };
  const visualEditorRef = useRef<HTMLDivElement>(null);
  const lastHtmlSyncRef = useRef<string>('');

  const [title, setTitle] = useState('Untitled Document');
  const [markdown, setMarkdown] = useState<string>(DEFAULT_WELCOME_MD);
  const [mode, setMode] = useState<AccessMode>('read');
  const [fontScale, setFontScale] = useState<'sm' | 'base' | 'lg'>('base');
  const [showToc, setShowToc] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<'md' | 'canva'>('md');

  // Load shared markdown from URL (#share=... or ?doc=...)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const qTitle = params.get('title');
    const qDoc = params.get('doc');
    const hash = window.location.hash || '';
    if (hash.startsWith('#share=')) {
      const decoded = decodeMdShare(hash.slice(7));
      if (decoded) {
        if (qTitle) setTitle(qTitle);
        setMarkdown(decoded);
        setMode('read');
        return;
      }
    }
    if (qDoc) {
      if (qTitle) setTitle(qTitle);
      fetchStudyDocumentText(qDoc)
        .then((txt) => {
          setMarkdown(txt);
          setMode('read');
        })
        .catch(() => {});
    }
  }, [location.search]);

  const shareUrl = useMemo(() => {
    const origin = 'https://avdhutsalunkhegatetracker.vercel.app';
    const encoded = encodeMdShare(markdown);
    if (encoded && encoded.length <= 28000) {
      return `${origin}/md-reader?title=${encodeURIComponent(title || 'Shared Note')}#share=${encoded}`;
    }
    return `${origin}/md-reader?title=${encodeURIComponent(title || 'Shared Note')}`;
  }, [markdown, title]);

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: title || 'Shared Markdown Note',
          text: `Open "${title || 'Markdown Note'}" in Tracker`,
          url: shareUrl,
        });
        return;
      } catch {
        // user cancelled or unsupported -> fall back to QR/Copy modal
      }
    }
    setShowShareModal(true);
  };

  // Auth & Save state
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [showSavePanel, setShowSavePanel] = useState(false);
  const [saveCategory, setSaveCategory] = useState<StudyDocCategory>('Notes');
  const [savePaper, setSavePaper] = useState<'CS' | 'DA'>('CS');
  const [saving, setSaving] = useState(false);
  const [pendingSaveAfterLogin, setPendingSaveAfterLogin] = useState(false);

  // Saved docs drawer
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [savedDocs, setSavedDocs] = useState<StudyDocument[]>([]);

  const globalSearchResults = useMemo(() => {
    const q = globalLibQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: Array<{
      kind: 'book' | 'doc' | 'mistake';
      id: string;
      title: string;
      snippet: string;
      book?: MdLibraryBook;
      doc?: StudyDocument;
    }> = [];

    for (const b of libraryBooks) {
      const idx = b.markdown.toLowerCase().indexOf(q);
      if (b.title.toLowerCase().includes(q) || idx !== -1) {
        const start = Math.max(0, idx - 45);
        const snippet = idx !== -1
          ? `...${b.markdown.slice(start, idx + 110).replace(/\s+/g, ' ')}...`
          : `${b.pageCount} pages · Converted .md Book`;
        results.push({ kind: 'book', id: b.id, title: b.title, snippet, book: b });
      }
    }

    const docs = savedDocs.length > 0 ? savedDocs : getCachedStudyDocuments(user?.id || '');
    for (const d of docs) {
      if (d.title.toLowerCase().includes(q) || (d.category || '').toLowerCase().includes(q)) {
        results.push({
          kind: 'doc',
          id: d.id,
          title: d.title,
          snippet: `${d.category} · ${d.paper} · Study Hub`,
          doc: d,
        });
      }
    }

    for (const m of mistakes) {
      if (
        m.title.toLowerCase().includes(q) ||
        (m.fix_note || '').toLowerCase().includes(q)
      ) {
        results.push({
          kind: 'mistake',
          id: m.id,
          title: m.title,
          snippet: m.fix_note ? `Fix: ${m.fix_note}` : `${m.category} · Mistake Notebook`,
        });
      }
    }

    return results.slice(0, 15);
  }, [globalLibQuery, libraryBooks, savedDocs, user?.id, mistakes]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);

  // Load saved .md documents when logged in
  const loadSavedDocs = useCallback(async () => {
    if (!user) {
      setSavedDocs([]);
      return;
    }
    setLoadingDocs(true);
    try {
      const cached = getCachedStudyDocuments(user.id).filter((d) =>
        ['md', 'markdown', 'txt'].includes(d.file_type.toLowerCase())
      );
      setSavedDocs(cached);
      const fresh = await fetchStudyDocuments(user.id);
      setSavedDocs(
        fresh.filter((d) =>
          ['md', 'markdown', 'txt'].includes(d.file_type.toLowerCase())
        )
      );
    } finally {
      setLoadingDocs(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      loadSavedDocs();
      if (pendingSaveAfterLogin) {
        setPendingSaveAfterLogin(false);
        setShowSavePanel(true);
      }
    } else {
      setSavedDocs([]);
    }
  }, [user, loadSavedDocs, pendingSaveAfterLogin]);

  // Sync Markdown -> Visual Editor HTML whenever entering visual edit or split mode
  useEffect(() => {
    if ((mode === 'edit' || mode === 'split') && visualEditorRef.current) {
      const html = markdownToHtml(markdown);
      if (lastHtmlSyncRef.current !== html) {
        visualEditorRef.current.innerHTML = html;
        lastHtmlSyncRef.current = html;
      }
    }
  }, [mode, markdown]);

  const handleVisualInput = () => {
    if (!visualEditorRef.current) return;
    const currentHtml = visualEditorRef.current.innerHTML;
    lastHtmlSyncRef.current = currentHtml;
    const nextMd = htmlToMarkdown(currentHtml);
    setMarkdown(nextMd);
  };

  const execFormat = (command: string, value?: string) => {
    if (!visualEditorRef.current) return;
    visualEditorRef.current.focus();
    document.execCommand(command, false, value);
    handleVisualInput();
  };

  const handleInsertLink = () => {
    const url = window.prompt('Enter URL (https://...):', 'https://');
    if (url && url.trim()) {
      execFormat('createLink', url.trim());
    }
  };

  const handleInsertInlineCode = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const selectedText = sel.toString();
    if (!selectedText) {
      execFormat('insertHTML', '<code>code</code>');
    } else {
      const escaped = selectedText
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      execFormat('insertHTML', `<code>${escaped}</code>`);
    }
  };

  // Extract headings for Table of Contents
  const headings = useMemo(() => {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const list: { level: number; text: string }[] = [];
    let inFence = false;
    for (const line of lines) {
      if (line.trim().startsWith('```')) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      const m = line.trim().match(/^(#{1,3})\s+(.+)$/);
      if (m) {
        list.push({ level: m[1].length, text: m[2].replace(/[*_`]/g, '') });
      }
    }
    return list;
  }, [markdown]);

  const stats = useMemo(() => {
    const words = markdown.trim() ? markdown.trim().split(/\s+/).length : 0;
    const mins = Math.max(1, Math.ceil(words / 200));
    return { words, chars: markdown.length, mins };
  }, [markdown]);

  // Open local .md file
  const openLocalFile = async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['md', 'markdown', 'txt'].includes(ext)) {
      showToast({
        type: 'error',
        title: 'Unsupported File',
        message: 'Please choose a .md, .markdown, or .txt file.',
      });
      return;
    }
    const text = await file.text();
    const rawName = file.name.replace(/\.(md|markdown|txt)$/i, '');
    const quickPretty = rawName
      .replace(/[_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim();
    setTitle(quickPretty || 'Untitled Document');
    lastHtmlSyncRef.current = '';
    setMarkdown(text);
    setMode('read');
    showToast({
      type: 'success',
      title: 'File Opened',
      message: 'AI is generating a proper title & analyzing your notes...',
    });
    analyzeAndTitleMarkdownNote(text, rawName).then(async (analysis) => {
      setTitle(analysis.properTitle);
      setNoteAnalysis(analysis);
      if (user?.id) {
        try {
          const transcripts = await fetchMatchingLectureTranscripts(user.id, analysis.properTitle, text);
          if (transcripts.length > 0) {
            const combined = transcripts.map((t) => t.transcript).join('\n\n');
            const merged = await mergeTranscriptMissingPointsIntoNotes(text, combined, analysis.properTitle);
            if (merged.addedCount > 0) {
              lastHtmlSyncRef.current = '';
              setMarkdown(merged.updatedMarkdown);
              showToast({
                type: 'success',
                title: `Merged ${merged.addedCount} Missed Lecture Points`,
                message: 'Added missing points from your recorded lecture audio transcript!',
              });
              return;
            }
          }
        } catch {
          // ignore
        }
      }
      showToast({
        type: 'success',
        title: `Analyzed: ${analysis.properTitle}`,
        message: analysis.analysisSummary,
      });
    }).catch(() => {});
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) openLocalFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) openLocalFile(file);
  };

  const handleDownloadMd = () => {
    const safeName = (title.trim() || 'document').replace(/[^a-zA-Z0-9._-\s]/g, '_') + '.md';
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyContent = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      showToast({ type: 'error', title: 'Copy failed', message: 'Clipboard permission denied.' });
    }
  };

  // Save button click: requires login!
  const handleSaveClick = () => {
    if (!user) {
      setPendingSaveAfterLogin(true);
      setIsAuthOpen(true);
      showToast({
        type: 'info',
        title: 'Login Required to Save',
        message: 'Sign in to save your .md file to your account. Your edits are preserved.',
      });
      return;
    }
    setShowSavePanel((v) => !v);
  };

  const handleConfirmSaveToAccount = async () => {
    if (!user) {
      setPendingSaveAfterLogin(true);
      setIsAuthOpen(true);
      return;
    }
    if (!markdown.trim()) {
      showToast({ type: 'error', title: 'Empty Document', message: 'Add some content before saving.' });
      return;
    }
    setSaving(true);
    try {
      const safeFileName = `${(title.trim() || 'untitled').replace(/\.(md|markdown|txt)$/i, '')}.md`;
      const file = new File([markdown], safeFileName, { type: 'text/markdown' });
      await uploadStudyDocument({
        userId: user.id,
        file,
        paper: savePaper,
        category: saveCategory,
      });
      setShowSavePanel(false);
      await loadSavedDocs();
      showToast({
        type: 'success',
        title: 'Saved to Account',
        message: `"${safeFileName}" saved under ${saveCategory} (${savePaper}).`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Save Failed',
        message: (err as Error).message || 'Could not save document.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleOpenSavedDoc = async (doc: StudyDocument) => {
    setLoadingDocId(doc.id);
    try {
      const text = await fetchStudyDocumentText(doc.storage_path, doc.id);
      setTitle(doc.title);
      lastHtmlSyncRef.current = '';
      setMarkdown(text);
      setShowSavedDrawer(false);
      setMode('read');
      showToast({
        type: 'success',
        title: 'Document Loaded',
        message: `Opened "${doc.title}"`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Load Failed',
        message: (err as Error).message || 'Could not load document.',
      });
    } finally {
      setLoadingDocId(null);
    }
  };

  const handleDeleteSavedDoc = async (doc: StudyDocument) => {
    if (!user) return;
    try {
      await deleteStudyDocument(user.id, doc);
      setSavedDocs((prev) => prev.filter((d) => d.id !== doc.id));
      showToast({ type: 'info', title: 'Deleted', message: `Removed "${doc.title}"` });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Delete Failed',
        message: (err as Error).message || 'Could not delete document.',
      });
    }
  };

  const fontSizeClass =
    fontScale === 'sm' ? 'text-xs' : fontScale === 'lg' ? 'text-base' : 'text-sm';

  return (
    <div
      className={`min-h-screen flex flex-col bg-lightBg dark:bg-darkBg text-slate-900 dark:text-slate-100 transition-colors ${
        !user ? 'px-3 sm:px-6 py-4 max-w-6xl mx-auto' : 'space-y-4 pb-12'
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      {/* Public Guest Top Bar (shown only when NOT logged in) */}
      {!user && (
        <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-lightBorder dark:border-darkBorder flex-wrap">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-darkCard text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Login Screen
            </button>
            <div>
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                Markdown Reader &amp; Visual Editor
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Read &amp; edit freely without login · Login required only to save
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              title="Toggle Theme"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-600" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setIsAuthOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In to Save
            </button>
          </div>
        </div>
      )}

      {/* Logged-in Header */}
      {user && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              Markdown Reader &amp; Personal Canva Studio
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Switch between GATE Markdown Notes and your private Canva-style Visual Studio (stored separately from GATE).
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-xs font-bold">
            <button
              type="button"
              onClick={() => setWorkspaceMode('md')}
              className={`px-3 py-1.5 transition-colors ${
                workspaceMode === 'md'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              MD Reader &amp; GATE
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('canva')}
              className={`px-3 py-1.5 transition-colors ${
                workspaceMode === 'canva'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              Canva Studio (Personal)
            </button>
          </div>
        </div>
      )}

      {workspaceMode === 'canva' ? (
        <PersonalCanvaStudio />
      ) : (
        <>

      {/* Drag & Drop Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-indigo-600/20 backdrop-blur-xs border-4 border-dashed border-indigo-500 flex items-center justify-center pointer-events-none">
          <div className="bg-white dark:bg-slate-900 px-8 py-6 rounded-2xl shadow-2xl text-center space-y-2">
            <Upload className="w-10 h-10 text-indigo-500 mx-auto" />
            <div className="text-base font-bold">Drop your .md file to open</div>
            <div className="text-xs text-slate-500">Opens instantly in Read &amp; Edit modes</div>
          </div>
        </div>
      )}

      {/* Main Toolbar Card */}
      <div className="bg-white dark:bg-darkCard rounded-2xl border border-lightBorder dark:border-darkBorder p-3.5 sm:p-4 shadow-sm space-y-3">
        {/* Top Row: Document Title + File Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Document Title..."
              className="flex-1 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              Open .md
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".md,.markdown,.txt"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              disabled={Boolean(convertingPdf)}
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-700 dark:text-amber-300 text-xs font-bold transition-colors disabled:opacity-60"
              title="Upload any PDF, convert to compact .md & add to your Book Library"
            >
              {convertingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5" />}
              {convertingPdf ? convertingPdf : 'PDF → .md Book'}
            </button>
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={handlePdfUpload}
              className="hidden"
            />

            <div className="inline-flex items-center rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/70 dark:bg-purple-950/30 overflow-hidden">
              <select
                value={pyqDomain}
                onChange={(e) => setPyqDomain(e.target.value as PyqPaperDomain)}
                title="Select Paper Domain for PYQ"
                className="px-2 py-1.5 bg-transparent text-purple-700 dark:text-purple-300 text-xs font-bold outline-none border-r border-purple-200 dark:border-purple-800"
              >
                <option value="BOTH">Auto</option>
                <option value="CS">CS</option>
                <option value="DA">DA</option>
              </select>
              <button
                type="button"
                disabled={Boolean(analyzingPyq)}
                onClick={() => pyqInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 hover:bg-purple-100 dark:hover:bg-purple-900/40 text-purple-700 dark:text-purple-300 text-xs font-bold transition-colors disabled:opacity-60"
                title={`Upload GATE PYQ Paper for AI analysis (${pyqBank.length} PYQs banked)`}
              >
                {analyzingPyq ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                {analyzingPyq ? analyzingPyq : `PYQ Paper (${pyqBank.length})`}
              </button>
            </div>
            <input
              ref={pyqInputRef}
              type="file"
              accept="application/pdf,.pdf,.md,.txt"
              onChange={handlePyqPaperUpload}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => {
                setTitle('Untitled Document');
                lastHtmlSyncRef.current = '';
                setMarkdown('');
                setMode('edit');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>

            <button
              type="button"
              onClick={handleDownloadMd}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
              title="Download as .md file"
            >
              <Download className="w-3.5 h-3.5" />
              Export .md
            </button>

            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-bold transition-colors"
              title="Share link via WhatsApp / Telegram / Copy"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share
            </button>

            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              title="Share via QR Code"
            >
              <QrCode className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (!user) {
                  setIsAuthOpen(true);
                  showToast({
                    type: 'info',
                    title: 'Login Required',
                    message: 'Sign in to view your saved .md files.',
                  });
                } else {
                  setShowSavedDrawer((v) => !v);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5 text-amber-500" />
              Saved Files {user && savedDocs.length > 0 ? `(${savedDocs.length})` : ''}
            </button>

            <button
              type="button"
              onClick={handleSaveClick}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm transition-colors"
            >
              {user ? <Save className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {user ? 'Save to Account' : 'Save (Login Required)'}
            </button>
          </div>
        </div>

        {/* Save Options Panel (Logged-in only) */}
        {showSavePanel && user && (
          <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-3 animate-in fade-in duration-150">
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-xs font-bold text-indigo-800 dark:text-indigo-200">
                Save &ldquo;{title.trim() || 'Untitled'}&rdquo; to Account:
              </div>
              <select
                value={savePaper}
                onChange={(e) => setSavePaper(e.target.value as 'CS' | 'DA')}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                <option value="CS">GATE CS</option>
                <option value="DA">GATE DA</option>
              </select>
              <select
                value={saveCategory}
                onChange={(e) => setSaveCategory(e.target.value as StudyDocCategory)}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmSaveToAccount}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                {saving ? 'Saving...' : 'Confirm Save'}
              </button>
              <button
                type="button"
                onClick={() => setShowSavePanel(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Access Modes Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl">
            {(
              [
                { id: 'read', label: 'Read', icon: BookOpen },
                { id: 'edit', label: 'Text Edit (Visual)', icon: Edit3 },
                { id: 'source', label: 'Raw .md', icon: Code2 },
                { id: 'split', label: 'Split View', icon: Columns },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setMode(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  id === 'split' ? 'hidden md:inline-flex' : ''
                } ${
                  mode === id
                    ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="hidden sm:inline font-medium">
              {stats.words} words · ~{stats.mins} min read
            </span>

            <button
              type="button"
              onClick={() => setShowToc((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                showToc
                  ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
              title="Toggle Outline"
            >
              <ListTree className="w-3.5 h-3.5" />
              Outline ({headings.length})
            </button>

            <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setFontScale((s) => (s === 'lg' ? 'base' : 'sm'))}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Smaller text"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setFontScale((s) => (s === 'sm' ? 'base' : 'lg'))}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 border-l border-slate-200 dark:border-slate-700"
                title="Larger text"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopyContent}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      </div>

      {/* Visual Text Editor Formatting Toolbar */}
      {(mode === 'edit' || mode === 'split') && (
        <div className="bg-white dark:bg-darkCard rounded-xl border border-lightBorder dark:border-darkBorder px-3 py-2 flex flex-wrap items-center gap-1 shadow-xs">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('undo');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Undo"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('redo');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Redo"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-1" />

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('formatBlock', 'P');
            }}
            className="px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold"
            title="Normal Text"
          >
            Text
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('formatBlock', 'H1');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Heading 1"
          >
            <Heading1 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('formatBlock', 'H2');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Heading 2"
          >
            <Heading2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('formatBlock', 'H3');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Heading 3"
          >
            <Heading3 className="w-4 h-4" />
          </button>

          <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-1" />

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('bold');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Bold"
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('italic');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Italic"
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('underline');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Underline"
          >
            <Underline className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('strikeThrough');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Strikethrough"
          >
            <Strikethrough className="w-4 h-4" />
          </button>

          <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-1" />

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('insertUnorderedList');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Bullet List"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('insertOrderedList');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Numbered List"
          >
            <ListOrdered className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('formatBlock', 'BLOCKQUOTE');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Quote"
          >
            <Quote className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleInsertInlineCode();
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Inline Code"
          >
            <Code2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleInsertLink();
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Insert Link"
          >
            <LinkIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execFormat('insertHorizontalRule');
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Divider Line"
          >
            <Minus className="w-4 h-4" />
          </button>

          <span className="ml-auto text-[11px] text-slate-400 hidden sm:inline">
            Visual Text Editor — edit formatted text directly
          </span>
        </div>
      )}

      {/* Workspace Grid */}
      <div className="flex-1 flex gap-4 min-h-[60vh]">
        {/* Optional Outline Sidebar */}
        {showToc && (
          <aside className="hidden lg:block w-60 shrink-0 bg-white dark:bg-darkCard rounded-2xl border border-lightBorder dark:border-darkBorder p-4 space-y-2 h-fit sticky top-20">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Document Outline
            </div>
            {headings.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No headings found.</p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {headings.map((h, i) => (
                  <li
                    key={i}
                    style={{ paddingLeft: `${(h.level - 1) * 10}px` }}
                    className="text-slate-700 dark:text-slate-300 truncate font-medium"
                    title={h.text}
                  >
                    {h.text}
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}

        {/* Main Content Area */}
        <div className={`flex-1 min-w-0 grid gap-4 ${mode === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
          {/* Visual Text Editor */}
          {(mode === 'edit' || mode === 'split') && (
            <div className="bg-white dark:bg-darkCard rounded-2xl border border-lightBorder dark:border-darkBorder p-5 sm:p-7 shadow-sm flex flex-col">
              <div
                ref={visualEditorRef}
                contentEditable
                suppressContentEditableWarning
                onInput={handleVisualInput}
                onBlur={handleVisualInput}
                className={`flex-1 min-h-[55vh] outline-none prose dark:prose-invert max-w-none leading-relaxed ${fontSizeClass}
                  [&_h1]:text-2xl [&_h1]:font-extrabold [&_h1]:mt-4 [&_h1]:mb-2
                  [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mt-4 [&_h2]:mb-2
                  [&_h3]:text-base [&_h3]:font-bold [&_h3]:mt-3 [&_h3]:mb-1.5
                  [&_p]:my-2
                  [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2
                  [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-2
                  [&_blockquote]:border-l-4 [&_blockquote]:border-indigo-400 [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-slate-600 dark:[&_blockquote]:text-slate-400 [&_blockquote]:my-3
                  [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:bg-slate-100 dark:[&_code]:bg-slate-800 [&_code]:font-mono [&_code]:text-[0.9em]
                  [&_pre]:p-3 [&_pre]:rounded-xl [&_pre]:bg-slate-950 [&_pre]:text-slate-100 [&_pre]:font-mono [&_pre]:text-xs [&_pre]:overflow-x-auto [&_pre]:my-3
                  [&_a]:text-indigo-600 dark:[&_a]:text-indigo-400 [&_a]:underline
                  [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_th]:border [&_th]:border-slate-300 dark:[&_th]:border-slate-700 [&_th]:px-3 [&_th]:py-1.5 [&_th]:bg-slate-50 dark:[&_th]:bg-slate-800 [&_td]:border [&_td]:border-slate-300 dark:[&_td]:border-slate-700 [&_td]:px-3 [&_td]:py-1.5`}
              />
            </div>
          )}

          {/* Raw Markdown Source Editor */}
          {mode === 'source' && (
            <div className="bg-white dark:bg-darkCard rounded-2xl border border-lightBorder dark:border-darkBorder p-4 shadow-sm flex flex-col">
              <textarea
                value={markdown}
                onChange={(e) => {
                  lastHtmlSyncRef.current = '';
                  setMarkdown(e.target.value);
                }}
                placeholder="Write or paste raw Markdown here..."
                className="w-full flex-1 min-h-[60vh] bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 rounded-xl p-4 font-mono text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y leading-relaxed"
              />
            </div>
          )}

          {/* Rendered Read View */}
          {(mode === 'read' || mode === 'split') && (
            <div className="bg-white dark:bg-darkCard rounded-2xl border border-lightBorder dark:border-darkBorder p-5 sm:p-8 shadow-sm overflow-y-auto">
              {markdown.trim() ? (
                <div className={fontSizeClass}>
                  <MarkdownRenderer text={markdown} />
                </div>
              ) : (
                <div className="py-16 text-center text-sm text-slate-400">
                  Document is empty. Switch to <strong>Text Edit (Visual)</strong> or{' '}
                  <strong>Open .md</strong> to start reading or writing.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Saved Documents Modal/Drawer (Logged-in users) */}
      {showSavedDrawer && user && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setShowSavedDrawer(false)}
          />
          <div className="relative w-full max-w-md bg-white dark:bg-[#0F172A] border-l border-slate-200 dark:border-slate-800 h-full p-5 overflow-y-auto shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-amber-500" />
                  Saved Markdown Files
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Click any file to open in Reader &amp; Visual Editor
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSavedDrawer(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingDocs ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading saved files...
              </div>
            ) : savedDocs.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 space-y-2">
                <p>No saved .md files yet.</p>
                <p>Click &ldquo;Save to Account&rdquo; to save your current document.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {savedDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenSavedDoc(doc)}
                      disabled={loadingDocId === doc.id}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {doc.title}
                      </div>
                      <div className="text-[10px] text-slate-500 flex items-center gap-2 mt-0.5">
                        <span>{doc.category}</span>
                        <span>·</span>
                        <span>{doc.paper}</span>
                        <span>·</span>
                        <span>{formatFileSize(doc.file_size)}</span>
                      </div>
                    </button>
                    {loadingDocId === doc.id ? (
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-500 shrink-0" />
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedDoc(doc)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 transition-colors shrink-0"
                        title="Delete file"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* AI Note Analysis Banner (shown after uploading/opening .md notes) */}
      {noteAnalysis && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                AI Note Analysis · {noteAnalysis.detectedSubject}
              </span>
              {noteAnalysis.keyTopics.slice(0, 4).map((kt, i) => (
                <span
                  key={i}
                  className="px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-800 text-[10px] font-semibold"
                >
                  {kt}
                </span>
              ))}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              {noteAnalysis.analysisSummary}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setNoteAnalysis(null)}
            className="self-end sm:self-center p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
            title="Dismiss analysis"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Markdown Format Samples (Notes · DPP · PYQ) */}
      <details className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
        <summary className="px-4 py-3 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer flex items-center gap-2 select-none">
          <FileText className="w-3.5 h-3.5 text-indigo-500" />
          Markdown (.md) Format Samples (Notes · DPP · PYQ Paper)
        </summary>
        <div className="px-4 pb-4 grid grid-cols-1 lg:grid-cols-3 gap-3">
          {(
            [
              { label: 'Study Notes Sample', title: 'Sample Study Notes', text: MD_SAMPLE_NOTES },
              { label: 'DPP / Practice Sample', title: 'Sample DPP', text: MD_SAMPLE_DPP },
              { label: 'PYQ Paper Sample', title: 'Sample GATE PYQ', text: MD_SAMPLE_PYQ },
            ] as const
          ).map((sample) => (
            <div key={sample.label} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">{sample.label}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(sample.text);
                      showToast({ type: 'success', title: 'Copied Sample', message: `${sample.label} copied!` });
                    }}
                    className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-semibold"
                  >
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTitle(sample.title);
                      lastHtmlSyncRef.current = '';
                      setMarkdown(sample.text);
                      setMode('edit');
                    }}
                    className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-semibold"
                  >
                    Load
                  </button>
                </div>
              </div>
              <pre className="text-[10px] font-mono whitespace-pre-wrap bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 max-h-48 overflow-y-auto text-slate-600 dark:text-slate-300">
                {sample.text}
              </pre>
            </div>
          ))}
        </div>
      </details>

      {/* My Markdown Book Library (PDF -> MD Converted Books) */}
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-amber-500" />
              My Book Library ({libraryBooks.length})
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              PDFs converted to ultra-lightweight `.md` books stored offline in your library.
            </p>
          </div>
          <button
            type="button"
            disabled={Boolean(convertingPdf)}
            onClick={() => pdfInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-2xs disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" />
            Add PDF Book
          </button>
        </div>

        {/* Global Search Across Books + Study Hub + Mistakes */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={globalLibQuery}
            onChange={(e) => setGlobalLibQuery(e.target.value)}
            placeholder="Search across all converted books, Study Hub notes & Mistake Notebook..."
            className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {globalLibQuery && (
            <button
              type="button"
              onClick={() => setGlobalLibQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {globalLibQuery.trim().length >= 2 && (
          <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-2.5 space-y-1.5 max-h-60 overflow-y-auto">
            {globalSearchResults.length === 0 ? (
              <div className="text-[11px] text-slate-500 py-2 text-center">
                No matches found for &ldquo;{globalLibQuery}&rdquo; across your library.
              </div>
            ) : (
              globalSearchResults.map((r) => (
                <button
                  key={`${r.kind}-${r.id}`}
                  type="button"
                  onClick={() => {
                    if (r.kind === 'book' && r.book) {
                      navigate('/reader', {
                        state: {
                          title: r.book.title,
                          subtitle: `${r.book.pageCount} pages · MD Library`,
                          markdown: r.book.markdown,
                          storagePath: r.book.storagePath,
                          bookId: r.book.id,
                        },
                      });
                    } else if (r.kind === 'doc' && r.doc) {
                      navigate('/reader', {
                        state: {
                          title: r.doc.title,
                          subtitle: `${r.doc.category} · ${r.doc.paper}`,
                          storagePath: r.doc.storage_path,
                          topicId: r.doc.topic_id || undefined,
                        },
                      });
                    } else {
                      navigate('/notes');
                    }
                  }}
                  className="w-full text-left p-2 rounded-lg hover:bg-white dark:hover:bg-slate-800/80 transition-colors flex items-start gap-2"
                >
                  {r.kind === 'book' ? (
                    <BookOpen className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  ) : r.kind === 'doc' ? (
                    <FileText className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {r.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                      {r.snippet}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {libraryBooks.length === 0 ? (
          <p className="text-xs text-slate-400 py-3">
            No converted books yet. Click <strong>Add PDF Book</strong> to convert any PDF into a tiny Markdown book.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {libraryBooks.map((book) => {
              const savedPct = book.originalBytes > 0
                ? Math.max(0, Math.round((1 - book.markdownBytes / book.originalBytes) * 100))
                : 0;
              return (
                <div
                  key={book.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 flex flex-col justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {book.title}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span>{book.pageCount} pages</span>
                      <span>·</span>
                      <span>{formatFileSize(book.markdownBytes)}</span>
                      {savedPct > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                          ({savedPct}% smaller)
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        navigate('/reader', {
                          state: {
                            title: book.title,
                            subtitle: `${book.pageCount} pages · MD Library`,
                            markdown: book.markdown,
                            bookId: book.id,
                          },
                        })
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold"
                    >
                      <BookOpen className="w-3 h-3" />
                      Read Book
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTitle(book.title);
                        lastHtmlSyncRef.current = '';
                        setMarkdown(book.markdown);
                        setMode('read');
                      }}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([book.markdown], { type: 'text/markdown;charset=utf-8' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `${book.title.replace(/[^a-z0-9_-]+/gi, '_')}.md`;
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      title="Download .md"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLibraryBooks(deleteBookFromLibrary(book.id, user?.id))}
                      title="Remove from library"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Login Modal for Save Action */}
      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />

      {/* Share Link & QR Code Modal */}
      <QrHandoffModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        title={title || 'Markdown Document'}
        subtitle="Anyone with this link can read it directly (no login needed)"
        handoffUrl={shareUrl}
      />
        </>
      )}
    </div>
  );
};
