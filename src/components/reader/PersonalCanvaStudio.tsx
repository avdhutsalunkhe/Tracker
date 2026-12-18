import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  FolderOpen,
  Palette,
  Plus,
  QrCode,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { pullCloudState, pushCloudState, subscribeCloudState } from '../../lib/cloudSync';
import { getFirebaseRtdbUrl } from '../../lib/firebaseSync';
import { apiUrl } from '../../lib/apiBase';
import { markdownToHtml } from '../../utils/mdHtmlConverter';
import { MarkdownRenderer } from '../common/MarkdownRenderer';

export interface PersonalDocument {
  id: string;
  title: string;
  content: string;
  themeId: 'auto' | 'midnight' | 'slate';
  updatedAt: string;
}

const STORAGE_KEY = 'avdhut_personal_canva_boards_v1';

function generateHexId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function getRequestedDocIdFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const qId = params.get('id');
    if (qId) return qId.trim();
    const rawSearch = window.location.search;
    const colonMatch = rawSearch.match(/[?&]id:([a-zA-Z0-9_-]+)/);
    if (colonMatch?.[1]) return colonMatch[1].trim();
  } catch {
    // ignore
  }
  return null;
}

const THEMES = {
  auto: {
    name: 'App Theme (High Contrast)',
    dot: '#F8FAFC',
    boxClass: 'bg-white dark:bg-[#0f172a] text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-800',
  },
  midnight: {
    name: 'Deep Midnight',
    dot: '#090D16',
    boxClass: 'bg-[#090d16] text-slate-100 border-slate-800 dark',
  },
  slate: {
    name: 'Warm Slate',
    dot: '#1E293B',
    boxClass: 'bg-[#1e293b] text-slate-100 border-slate-700 dark',
  },
} as const;

const WELCOME_DOC: PersonalDocument = {
  id: 'personal-welcome',
  title: 'Personal Document Studio',
  themeId: 'auto',
  updatedAt: new Date().toISOString(),
  content: `# Welcome to Personal Document Studio

Store, read, edit, and share any personal document — **100% separate from GATE**.

- **Read Mode:** Full-width formatted view with tables, code blocks, math, and headings.
- **Open in /reader:** Launch any document in the distraction-free book reader.
- **Share & QR Code:** Share via link or scan QR code to open on your phone.
- **Drag & Drop:** Drop any \`.md\` or \`.txt\` file anywhere on this page to open and save it.
`,
};

function normalizeLegacyBoard(raw: any): PersonalDocument | null {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.content === 'string') {
    return {
      id: raw.id || `doc-${Date.now()}`,
      title: raw.title || 'Untitled Document',
      content: raw.content,
      themeId: THEMES[raw.themeId as keyof typeof THEMES] ? raw.themeId : 'auto',
      updatedAt: raw.updatedAt || new Date().toISOString(),
    };
  }
  if (Array.isArray(raw.blocks)) {
    const md = raw.blocks
      .map((b: any) => {
        if (b.type === 'heading') return `## ${b.content || ''}`;
        if (b.type === 'callout') return `> ${b.content || ''}`;
        if (b.type === 'checklist') {
          return String(b.content || '')
            .split('\n')
            .filter(Boolean)
            .map((line: string) => `- ${line}`)
            .join('\n');
        }
        return b.content || '';
      })
      .join('\n\n');
    return {
      id: raw.id || `doc-${Date.now()}`,
      title: raw.title || 'Untitled Document',
      content: md,
      themeId: THEMES[raw.themeId as keyof typeof THEMES] ? raw.themeId : 'auto',
      updatedAt: raw.updatedAt || new Date().toISOString(),
    };
  }
  return null;
}

export const PersonalCanvaStudio: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [docs, setDocs] = useState<PersonalDocument[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = parsed.map(normalizeLegacyBoard).filter(Boolean) as PersonalDocument[];
          if (normalized.length > 0) return normalized;
        }
      }
    } catch {
      // ignore
    }
    return [WELCOME_DOC];
  });

  const [activeId, setActiveId] = useState<string>(() => {
    const urlId = getRequestedDocIdFromUrl();
    if (urlId && docs.some((d) => d.id === urlId)) return urlId;
    return docs[0]?.id || WELCOME_DOC.id;
  });
  const [mode, setMode] = useState<'read' | 'edit'>('read');
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const activeDoc = docs.find((d) => d.id === activeId) || docs[0] || WELCOME_DOC;
  const theme = THEMES[activeDoc.themeId] || THEMES.auto;

  const persistDocs = (next: PersonalDocument[]) => {
    setDocs(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (user?.id) {
      pushCloudState(user.id, 'personal_canva_boards_v1', next, 350);
    }
  };

  const publishPublicDoc = async (doc: PersonalDocument) => {
    try {
      await fetch(apiUrl('/api/shared-doc'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(doc),
      });
    } catch {
      // ignore network error
    }
    const rtdb = getFirebaseRtdbUrl();
    if (rtdb) {
      try {
        await fetch(`${rtdb}/shared_docs/${encodeURIComponent(doc.id)}.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(doc),
        });
      } catch {
        // ignore
      }
    }
  };

  // Load shared doc by ?id=<hex> WITHOUT requiring login
  useEffect(() => {
    const urlId = getRequestedDocIdFromUrl();
    if (!urlId || urlId === 'personal-welcome') return;
    if (docs.some((d) => d.id === urlId)) return;

    let cancelled = false;
    (async () => {
      let fetched: PersonalDocument | null = null;
      try {
        const res = await fetch(apiUrl(`/api/shared-doc?id=${encodeURIComponent(urlId)}`));
        if (res.ok) {
          const data = await res.json();
          if (data?.doc) fetched = normalizeLegacyBoard(data.doc);
        }
      } catch {
        // fallback to Firebase RTDB
      }
      if (!fetched) {
        const rtdb = getFirebaseRtdbUrl();
        if (rtdb) {
          try {
            const r = await fetch(`${rtdb}/shared_docs/${encodeURIComponent(urlId)}.json`);
            if (r.ok) {
              const json = await r.json();
              if (json) fetched = normalizeLegacyBoard(json);
            }
          } catch {
            // ignore
          }
        }
      }
      if (!cancelled && fetched) {
        setDocs((prev) => (prev.some((d) => d.id === fetched!.id) ? prev : [fetched!, ...prev]));
        setActiveId(fetched.id);
        setMode('read');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load shared doc from URL hash (#share=...) if present
  useEffect(() => {
    try {
      const hash = window.location.hash;
      if (hash.startsWith('#share=')) {
        const encoded = decodeURIComponent(hash.slice('#share='.length));
        const parsed = JSON.parse(decodeURIComponent(escape(atob(encoded))));
        if (parsed && typeof parsed.content === 'string') {
          const sharedDoc: PersonalDocument = {
            id: `shared-${Date.now()}`,
            title: parsed.title || 'Shared Document',
            content: parsed.content,
            themeId: 'auto',
            updatedAt: new Date().toISOString(),
          };
          setDocs((prev) => [sharedDoc, ...prev]);
          setActiveId(sharedDoc.id);
          setMode('read');
          window.history.replaceState(null, '', window.location.pathname);
        }
      }
    } catch {
      // ignore invalid share hash
    }
  }, []);

  // Keep URL synced with ?id=<hexadecimal>
  useEffect(() => {
    if (!activeDoc?.id) return;
    const target = `/md-reader?id=${encodeURIComponent(activeDoc.id)}`;
    if (`${window.location.pathname}${window.location.search}` !== target) {
      window.history.replaceState(null, '', target);
    }
  }, [activeDoc?.id]);

  // Sync personal docs with Supabase (completely separate from GATE)
  useEffect(() => {
    if (!user?.id) return;
    pullCloudState<any[]>(user.id, 'personal_canva_boards_v1').then((cloud) => {
      if (Array.isArray(cloud) && cloud.length > 0) {
        const normalized = cloud.map(normalizeLegacyBoard).filter(Boolean) as PersonalDocument[];
        if (normalized.length > 0) {
          setDocs(normalized);
          const urlId = getRequestedDocIdFromUrl();
          if (urlId && normalized.some((d) => d.id === urlId)) {
            setActiveId(urlId);
          }
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
          } catch {
            // ignore
          }
        }
      }
    });
    return subscribeCloudState<any[]>(user.id, 'personal_canva_boards_v1', (cloud) => {
      if (Array.isArray(cloud) && cloud.length > 0) {
        const normalized = cloud.map(normalizeLegacyBoard).filter(Boolean) as PersonalDocument[];
        if (normalized.length > 0) setDocs(normalized);
      }
    });
  }, [user?.id]);

  const updateActiveDoc = (patch: Partial<PersonalDocument>) => {
    const next = docs.map((d) =>
      d.id === activeDoc.id ? { ...d, ...patch, updatedAt: new Date().toISOString() } : d
    );
    persistDocs(next);
  };

  const handleCreateNew = () => {
    const nb: PersonalDocument = {
      id: generateHexId(),
      title: 'Untitled Document',
      content: '# Untitled Document\n\nStart writing or paste your notes here...',
      themeId: activeDoc.themeId,
      updatedAt: new Date().toISOString(),
    };
    persistDocs([nb, ...docs]);
    setActiveId(nb.id);
    setMode('edit');
  };

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const titleLine = raw.split(/\r?\n/).find((l) => l.startsWith('# '));
      const title = titleLine
        ? titleLine.replace(/^#\s+/, '').trim()
        : file.name.replace(/\.[^.]+$/, '');
      const nb: PersonalDocument = {
        id: generateHexId(),
        title: title || 'Imported Document',
        content: raw,
        themeId: activeDoc.themeId,
        updatedAt: new Date().toISOString(),
      };
      persistDocs([nb, ...docs]);
      setActiveId(nb.id);
      setMode('read');
      showToast({
        type: 'success',
        title: 'File Opened',
        message: `"${nb.title}" saved in your Personal Studio.`,
      });
    };
    reader.readAsText(file);
  };

  const buildShareUrl = () => {
    return `${window.location.origin}/md-reader?id=${encodeURIComponent(activeDoc.id)}`;
  };

  const handleShare = async () => {
    await publishPublicDoc(activeDoc);
    const url = buildShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      showToast({
        type: 'success',
        title: 'Public Share Link Copied',
        message: 'Anyone can open this link without logging in.',
      });
    } catch {
      showToast({ type: 'info', title: 'Share Link Ready', message: 'Use QR Code to share.' });
    }
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(activeDoc.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleExportMd = () => {
    const blob = new Blob([activeDoc.content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeDoc.title.replace(/[^a-z0-9-_]+/gi, '_') || 'document'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    if (!activeDoc.content.trim()) {
      showToast({ type: 'error', title: 'Empty document', message: 'Write or open a note before exporting PDF.' });
      return;
    }

    const docTitle = activeDoc.title.trim() || 'Personal Document';
    const bodyHtml = markdownToHtml(activeDoc.content);
    const escapedTitle = docTitle.replace(/[&<>"']/g, (ch) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch)
    );

    const printHtml = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapedTitle}</title>
  <style>
    @page { size: A4; margin: 10mm 11mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      line-height: 1.48;
      font-size: 10.5px;
      width: 100%;
      margin: 0;
      overflow-wrap: anywhere;
    }
    .doc-header {
      border-bottom: 1.5px solid #e2e8f0;
      padding-bottom: 6px;
      margin-bottom: 12px;
    }
    .doc-header h1 { margin: 0 0 2px 0; font-size: 16px; color: #0f172a; }
    .doc-meta { font-size: 9.5px; color: #64748b; }
    h1, h2, h3, h4 { color: #0f172a; margin-top: 1em; margin-bottom: 0.35em; page-break-after: avoid; break-after: avoid; }
    h1 { font-size: 15px; }
    h2 { font-size: 13px; border-bottom: 1px solid #e2e8f0; padding-bottom: 2px; }
    h3 { font-size: 11.5px; }
    p { margin: 0.45em 0; }
    ul, ol { padding-left: 18px; margin: 0.45em 0; }
    blockquote {
      border-left: 3px solid #6366f1;
      margin: 0.6em 0;
      padding: 4px 10px;
      background: #f8fafc;
      color: #334155;
    }
    pre {
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 7px 9px;
      white-space: pre-wrap;
      word-break: break-word;
      font-size: 9.5px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      background: #f1f5f9;
      padding: 1px 3px;
      border-radius: 3px;
      font-size: 9.5px;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    pre code { background: transparent; padding: 0; }
    table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      margin: 0.8em 0;
      font-size: 9.5px;
      page-break-inside: auto;
    }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 4px 6px;
      text-align: left;
      vertical-align: top;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    th { background: #f8fafc; font-weight: 700; }
    hr { border: none; border-top: 1px solid #e2e8f0; margin: 0.9em 0; }
  </style>
</head>
<body>
  <div class="doc-header">
    <h1>${escapedTitle}</h1>
    <div class="doc-meta">Exported from Tracker · ${new Date().toLocaleDateString('en-IN')}</div>
  </div>
  ${bodyHtml}
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      iframe.remove();
      showToast({ type: 'error', title: 'PDF Export Failed', message: 'Unable to open print frame.' });
      return;
    }

    doc.open();
    doc.write(printHtml);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => iframe.remove(), 1500);
      }
    }, 150);
  };

  const handleOpenInReader = () => {
    navigate('/reader', {
      state: {
        title: activeDoc.title,
        subtitle: 'Personal Document',
        markdown: activeDoc.content,
      },
    });
  };

  return (
    <div
      className="space-y-4 animate-in fade-in duration-200"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        const f = e.dataTransfer.files?.[0];
        if (f) {
          e.preventDefault();
          setIsDragging(false);
          handleImportFile(f);
        }
      }}
    >
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-indigo-600/20 backdrop-blur-xs border-4 border-dashed border-indigo-500 flex items-center justify-center pointer-events-none">
          <div className="bg-white dark:bg-slate-900 px-8 py-6 rounded-2xl shadow-2xl text-center space-y-2">
            <Upload className="w-10 h-10 text-indigo-500 mx-auto" />
            <div className="text-base font-bold">Drop .md or .txt file to open</div>
          </div>
        </div>
      )}

      {/* Clean Top Toolbar (Full-width, NO sidebars, NO GATE clutter) */}
      <div className="rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-3.5 sm:p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <FileText className="w-5 h-5 text-orange-500 shrink-0" />
            <input
              type="text"
              value={activeDoc.title}
              onChange={(e) => updateActiveDoc({ title: e.target.value })}
              placeholder="Document Title..."
              className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100"
            />
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[11px] font-bold self-start sm:self-auto shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" />
            Personal Vault
          </span>
        </div>

        {/* Action Buttons Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <Upload className="w-3.5 h-3.5" />
              Open .md
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".md,.markdown,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportFile(f);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={handleCreateNew}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>

            <button
              type="button"
              onClick={handleOpenInReader}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Open in /reader
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-orange-500/40 bg-orange-500/10 text-orange-600 dark:text-orange-300 hover:bg-orange-500/20 text-xs font-bold"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share
            </button>

            <button
              type="button"
              onClick={() => {
                publishPublicDoc(activeDoc);
                setShowQrModal(true);
              }}
              title="Share via QR Code"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-xs font-bold"
            >
              <QrCode className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleExportMd}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              Export .md
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:border-rose-400 text-xs font-bold"
              title="Export formatted note as PDF"
            >
              <FileText className="w-3.5 h-3.5" />
              Export PDF
            </button>

            <button
              type="button"
              onClick={() => setShowSavedDrawer((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold ${
                showSavedDrawer
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Saved ({docs.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Compact Paper Theme Picker */}
            <div className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              <Palette className="w-3.5 h-3.5 text-slate-400 mr-0.5" />
              {(Object.keys(THEMES) as Array<keyof typeof THEMES>).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => updateActiveDoc({ themeId: k })}
                  title={THEMES[k].name}
                  className={`w-4 h-4 rounded-full border ${
                    activeDoc.themeId === k ? 'ring-2 ring-orange-500 scale-110' : 'opacity-75'
                  }`}
                  style={{ backgroundColor: THEMES[k].dot }}
                />
              ))}
            </div>

            {/* Read / Edit Switch */}
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-xs font-bold">
              <button
                type="button"
                onClick={() => setMode('read')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 ${
                  mode === 'read' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Read
              </button>
              <button
                type="button"
                onClick={() => setMode('edit')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 ${
                  mode === 'edit' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              title="Copy Markdown"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Collapsible Saved Personal Files Bar */}
        {showSavedDrawer && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
            {docs.map((d) => (
              <div
                key={d.id}
                onClick={() => {
                  setActiveId(d.id);
                  setShowSavedDrawer(false);
                }}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                  d.id === activeDoc.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <span className="truncate max-w-[180px]">{d.title}</span>
                {docs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rest = docs.filter((x) => x.id !== d.id);
                      persistDocs(rest);
                      if (d.id === activeDoc.id && rest[0]) setActiveId(rest[0].id);
                    }}
                    className="opacity-70 hover:opacity-100"
                    title="Delete document"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Full-Width Document Surface (Proper High-Contrast Markdown Render or Clean Editor) */}
      <div
        className={`rounded-2xl border p-5 sm:p-8 shadow-sm min-h-[65vh] transition-colors ${theme.boxClass}`}
      >
        {mode === 'read' ? (
          <MarkdownRenderer text={activeDoc.content} />
        ) : (
          <textarea
            value={activeDoc.content}
            onChange={(e) => updateActiveDoc({ content: e.target.value })}
            rows={24}
            placeholder="Write or paste Markdown here..."
            className="w-full min-h-[60vh] bg-transparent font-mono text-xs sm:text-sm leading-relaxed focus:outline-none resize-y"
          />
        )}
      </div>

      {/* QR Code Share Modal */}
      {showQrModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowQrModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-extrabold">Scan QR to Open Document</span>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="inline-block p-4 bg-white rounded-2xl border border-slate-200">
              <QRCodeSVG value={buildShareUrl()} size={190} />
            </div>
            <p className="text-xs text-slate-500">
              Scan on your phone or tablet to view &ldquo;{activeDoc.title}&rdquo; directly.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
