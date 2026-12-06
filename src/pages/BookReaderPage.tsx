import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MarkdownRenderer } from '../components/common/MarkdownRenderer';
import { fetchStudyDocumentText } from '../lib/studyDocuments';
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
} from 'lucide-react';

interface BookReaderState {
  title?: string;
  subtitle?: string;
  markdown?: string;
  storagePath?: string;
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
  const state = (location.state || {}) as BookReaderState;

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

  const scrollRef = useRef<HTMLDivElement | null>(null);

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

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) {
      setScrollPct(100);
      return;
    }
    setScrollPct(Math.min(100, Math.max(0, Math.round((el.scrollTop / max) * 100))));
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
    }
    if (window.innerWidth < 640) {
      setShowToc(false);
    }
  };

  const themeClasses: Record<ReaderTheme, string> = {
    light: 'bg-white text-slate-800',
    sepia: 'bg-[#fbf5e6] text-[#3d2e1e]',
    night: 'bg-[#0f172a] text-slate-100',
  };

  const barClasses: Record<ReaderTheme, string> = {
    light: 'bg-white/95 border-slate-200 text-slate-800',
    sepia: 'bg-[#f5ecd7]/95 border-[#e3d5b8] text-[#3d2e1e]',
    night: 'bg-slate-900/95 border-slate-800 text-slate-100',
  };

  return (
    <div className={`h-[100dvh] flex flex-col overflow-hidden transition-colors ${themeClasses[theme]}`}>
      {/* Reading Progress Bar */}
      <div className="h-1 w-full bg-black/10 dark:bg-white/10 shrink-0">
        <div
          className="h-full bg-indigo-600 transition-all duration-150"
          style={{ width: `${scrollPct}%` }}
        />
      </div>

      {/* Slim Book Reader Toolbar */}
      <header
        className={`shrink-0 border-b px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2 backdrop-blur-sm ${barClasses[theme]}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-current/15 hover:bg-black/5 dark:hover:bg-white/10 text-xs font-semibold shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-xs sm:text-sm font-bold truncate">
              {state.title || 'Book Reader'}
            </h1>
            {state.subtitle && (
              <p className="text-[10px] opacity-65 truncate">{state.subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Font Size Controls */}
          <div className="inline-flex items-center rounded-xl border border-current/15 overflow-hidden">
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(13, s - 1))}
              title="Smaller text"
              className="px-2 py-1.5 hover:bg-black/5 dark:hover:bg-white/10 text-xs font-bold"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="px-1.5 text-[11px] font-semibold tabular-nums">{fontSize}</span>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.min(22, s + 1))}
              title="Larger text"
              className="px-2 py-1.5 hover:bg-black/5 dark:hover:bg-white/10 text-xs font-bold"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {/* Paper Theme Switcher */}
          <div className="inline-flex items-center rounded-xl border border-current/15 p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setTheme('light')}
              title="Light Paper"
              className={`p-1.5 rounded-lg text-xs ${
                theme === 'light' ? 'bg-indigo-600 text-white' : 'opacity-70 hover:opacity-100'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setTheme('sepia')}
              title="Warm Book Paper"
              className={`p-1.5 rounded-lg text-xs ${
                theme === 'sepia' ? 'bg-amber-700 text-white' : 'opacity-70 hover:opacity-100'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setTheme('night')}
              title="Night Mode"
              className={`p-1.5 rounded-lg text-xs ${
                theme === 'night' ? 'bg-indigo-500 text-white' : 'opacity-70 hover:opacity-100'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Table of Contents */}
          {tocHeadings.length > 0 && (
            <button
              type="button"
              onClick={() => setShowToc((v) => !v)}
              title="Chapters / Contents"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-current/15 text-xs font-semibold ${
                showToc ? 'bg-indigo-600 text-white border-indigo-600' : 'hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Index</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Book Body + Optional TOC Drawer */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {showToc && tocHeadings.length > 0 && (
          <aside
            className={`w-64 sm:w-72 shrink-0 border-r overflow-y-auto p-4 space-y-2 z-20 ${
              theme === 'night'
                ? 'bg-slate-900 border-slate-800'
                : theme === 'sepia'
                ? 'bg-[#f5ecd7] border-[#e3d5b8]'
                : 'bg-slate-50 border-slate-200'
            } absolute inset-y-0 left-0 sm:static shadow-xl sm:shadow-none`}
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
            <div className="space-y-1">
              {tocHeadings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => jumpToHeading(h.text)}
                  style={{ paddingLeft: `${(h.level - 1) * 10 + 8}px` }}
                  className="w-full text-left py-1.5 pr-2 rounded-lg text-xs hover:bg-black/5 dark:hover:bg-white/10 leading-snug truncate"
                >
                  {h.text}
                </button>
              ))}
            </div>
          </aside>
        )}

        {/* Scrollable Book Page */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="flex-1 min-w-0 overflow-y-auto px-4 sm:px-8 py-6 sm:py-10"
        >
          <article
            className="max-w-3xl mx-auto leading-relaxed overflow-x-auto pb-16"
            style={{ fontSize: `${fontSize}px` }}
          >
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
              <div className={theme === 'night' ? 'dark' : ''}>
                <MarkdownRenderer text={markdown} className="!text-[length:inherit]" />
              </div>
            )}
          </article>
        </div>
      </div>
    </div>
  );
};
