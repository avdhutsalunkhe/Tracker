import React, { useEffect, useState } from 'react';
import {
  Palette,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Download,
  Type,
  AlignLeft,
  CheckSquare,
  Sparkles,
  Image as ImageIcon,
  Columns,
  Layout,
  ShieldCheck,
  Upload,
  FileText,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { pullCloudState, pushCloudState, subscribeCloudState } from '../../lib/cloudSync';

type CanvasBlockType = 'heading' | 'text' | 'callout' | 'checklist' | 'columns' | 'image';

interface CanvasBlock {
  id: string;
  type: CanvasBlockType;
  content: string;
  secondary?: string; // used for right column or image caption
  bgTint?: string;
}

interface CanvaDesignBoard {
  id: string;
  title: string;
  themeId: string;
  accentColor: string;
  rounded: 'lg' | '2xl' | '3xl';
  blocks: CanvasBlock[];
  updatedAt: string;
}

const CANVA_STORAGE_KEY = 'avdhut_personal_canva_boards_v1';

const CANVAS_THEMES = [
  { id: 'paper', name: 'Warm Paper', bg: '#FCFBF8', text: '#1E293B', border: '#E5DED2' },
  { id: 'white', name: 'Crisp White', bg: '#FFFFFF', text: '#0F172A', border: '#E2E8F0' },
  { id: 'sunset', name: 'Warm Sunset', bg: 'linear-gradient(135deg, #FFF7ED 0%, #FFEDD5 100%)', text: '#431407', border: '#FDBA74' },
  { id: 'mint', name: 'Soft Mint', bg: 'linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 100%)', text: '#064E3B', border: '#6EE7B7' },
  { id: 'sky', name: 'Sky Breeze', bg: 'linear-gradient(135deg, #F0F9FF 0%, #E0F2FE 100%)', text: '#0C4A6E', border: '#7DD3FC' },
  { id: 'midnight', name: 'Midnight Studio', bg: 'linear-gradient(135deg, #0F172A 0%, #1E293B 100%)', text: '#F8FAFC', border: '#334155' },
];

const ACCENT_COLORS = ['#EA580C', '#4F46E5', '#059669', '#DB2777', '#0284C7', '#D97706'];

function createDefaultBoard(template: 'blank' | 'poster' | 'checklist' | 'comparison' = 'poster'): CanvaDesignBoard {
  const id = `canva-${Date.now()}`;
  const now = new Date().toISOString();

  if (template === 'checklist') {
    return {
      id,
      title: 'My Personal Action Board',
      themeId: 'mint',
      accentColor: '#059669',
      rounded: '2xl',
      updatedAt: now,
      blocks: [
        { id: 'b1', type: 'heading', content: 'Personal Goals & Visual Checklist' },
        { id: 'b2', type: 'checklist', content: '[ ] Morning routine\n[ ] Personal project milestone\n[x] Design board created' },
        { id: 'b3', type: 'callout', content: 'Tip: Keep this space strictly for personal plans, ideas, and visual notes (separate from GATE).' },
      ],
    };
  }

  if (template === 'comparison') {
    return {
      id,
      title: 'Two-Column Visual Comparison',
      themeId: 'sky',
      accentColor: '#0284C7',
      rounded: '2xl',
      updatedAt: now,
      blocks: [
        { id: 'b1', type: 'heading', content: 'Option A vs Option B' },
        { id: 'b2', type: 'columns', content: 'Pros & Highlights:\n• Fast setup\n• Clean design', secondary: 'Things to Watch:\n• Cost or effort\n• Timeline' },
      ],
    };
  }

  if (template === 'blank') {
    return {
      id,
      title: 'Untitled Canva Board',
      themeId: 'white',
      accentColor: '#EA580C',
      rounded: '2xl',
      updatedAt: now,
      blocks: [{ id: 'b1', type: 'heading', content: 'Your Visual Title Here' }],
    };
  }

  return {
    id,
    title: 'Personal Visual Poster',
    themeId: 'sunset',
    accentColor: '#EA580C',
    rounded: '3xl',
    updatedAt: now,
    blocks: [
      { id: 'b1', type: 'heading', content: 'My Creative Visual Note' },
      { id: 'b2', type: 'text', content: 'Design posters, mind-notes, personal ideas, or clean visual cards here—just like Canva, completely separate from GATE data.' },
      { id: 'b3', type: 'callout', content: 'Key Idea: Add headings, checklists, two-column comparisons, or images from the left toolbar.' },
    ],
  };
}

export const PersonalCanvaStudio: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [boards, setBoards] = useState<CanvaDesignBoard[]>(() => {
    try {
      const raw = localStorage.getItem(CANVA_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [createDefaultBoard('poster')];
  });

  const [activeId, setActiveId] = useState<string>(() => boards[0]?.id || '');

  // Sync ONLY to personal_canva_boards_v1 (never mixed with GATE data)
  useEffect(() => {
    if (!user?.id) return;
    pullCloudState<CanvaDesignBoard[]>(user.id, 'personal_canva_boards_v1').then((cloud) => {
      if (Array.isArray(cloud) && cloud.length > 0) {
        setBoards(cloud);
        setActiveId((prev) => (cloud.some((b) => b.id === prev) ? prev : cloud[0].id));
        try {
          localStorage.setItem(CANVA_STORAGE_KEY, JSON.stringify(cloud));
        } catch {
          // ignore
        }
      }
    });
    const unsub = subscribeCloudState<CanvaDesignBoard[]>(
      user.id,
      'personal_canva_boards_v1',
      (cloud) => {
        if (Array.isArray(cloud) && cloud.length > 0) {
          setBoards(cloud);
          try {
            localStorage.setItem(CANVA_STORAGE_KEY, JSON.stringify(cloud));
          } catch {
            // ignore
          }
        }
      }
    );
    return unsub;
  }, [user?.id]);

  const persistBoards = (next: CanvaDesignBoard[]) => {
    setBoards(next);
    try {
      localStorage.setItem(CANVA_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (user?.id) {
      pushCloudState(user.id, 'personal_canva_boards_v1', next, 350);
    }
  };

  const activeBoard = boards.find((b) => b.id === activeId) || boards[0];
  const theme = CANVAS_THEMES.find((t) => t.id === activeBoard?.themeId) || CANVAS_THEMES[0];

  const updateActiveBoard = (patch: Partial<CanvaDesignBoard>) => {
    if (!activeBoard) return;
    const updated = { ...activeBoard, ...patch, updatedAt: new Date().toISOString() };
    persistBoards(boards.map((b) => (b.id === activeBoard.id ? updated : b)));
  };

  const addBlock = (type: CanvasBlockType) => {
    if (!activeBoard) return;
    const defaults: Record<CanvasBlockType, Partial<CanvasBlock>> = {
      heading: { content: 'New Section Heading' },
      text: { content: 'Write your paragraph or notes here...' },
      callout: { content: 'Highlight Box: Key point or reminder...' },
      checklist: { content: '[ ] First item\n[ ] Second item' },
      columns: { content: 'Left Column\n• Point 1', secondary: 'Right Column\n• Point 2' },
      image: { content: '', secondary: 'Image caption' },
    };
    const nb: CanvasBlock = {
      id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      type,
      content: defaults[type].content || '',
      secondary: defaults[type].secondary,
    };
    updateActiveBoard({ blocks: [...activeBoard.blocks, nb] });
  };

  const updateBlock = (blkId: string, patch: Partial<CanvasBlock>) => {
    if (!activeBoard) return;
    updateActiveBoard({
      blocks: activeBoard.blocks.map((b) => (b.id === blkId ? { ...b, ...patch } : b)),
    });
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    if (!activeBoard) return;
    const target = idx + dir;
    if (target < 0 || target >= activeBoard.blocks.length) return;
    const copy = [...activeBoard.blocks];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    updateActiveBoard({ blocks: copy });
  };

  const deleteBlock = (blkId: string) => {
    if (!activeBoard) return;
    updateActiveBoard({ blocks: activeBoard.blocks.filter((b) => b.id !== blkId) });
  };

  const mdFileRef = React.useRef<HTMLInputElement | null>(null);

  const handleImportMarkdown = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const lines = raw.split(/\r?\n/);
      const titleLine = lines.find((l) => l.startsWith('# '));
      const title = titleLine ? titleLine.replace(/^#\s+/, '').trim() : file.name.replace(/\.[^.]+$/, '');
      const blocks: CanvasBlock[] = [];
      let buf: string[] = [];
      const flushBuf = () => {
        const text = buf.join('\n').trim();
        if (text) {
          blocks.push({ id: `b-${Date.now()}-${blocks.length}`, type: 'text', content: text });
        }
        buf = [];
      };
      for (const line of lines) {
        if (line.startsWith('# ')) continue;
        if (line.startsWith('## ') || line.startsWith('### ')) {
          flushBuf();
          blocks.push({
            id: `b-${Date.now()}-${blocks.length}`,
            type: 'heading',
            content: line.replace(/^#{2,3}\s+/, '').trim(),
          });
        } else if (line.startsWith('> ')) {
          flushBuf();
          blocks.push({
            id: `b-${Date.now()}-${blocks.length}`,
            type: 'callout',
            content: line.replace(/^>\s+/, '').trim(),
          });
        } else if (/^- \[[ xX]\] /.test(line)) {
          flushBuf();
          blocks.push({
            id: `b-${Date.now()}-${blocks.length}`,
            type: 'checklist',
            content: line.replace(/^- \[[ xX]\]\s*/, '').trim(),
          });
        } else {
          buf.push(line);
        }
      }
      flushBuf();
      const nb: CanvaDesignBoard = {
        id: `canva-${Date.now()}`,
        title: title || 'Imported Document',
        themeId: 'paper',
        accentColor: '#EA580C',
        rounded: '2xl',
        blocks: blocks.length ? blocks : [{ id: `b-${Date.now()}`, type: 'text', content: raw }],
        updatedAt: new Date().toISOString(),
      };
      persistBoards([nb, ...boards]);
      setActiveId(nb.id);
      showToast({ type: 'success', title: 'Document Imported', message: `"${nb.title}" saved to your personal studio.` });
    };
    reader.readAsText(file);
  };

  const handleExportMd = () => {
    const mdLines = [`# ${activeBoard.title}\n`];
    for (const b of activeBoard.blocks) {
      if (b.type === 'heading') mdLines.push(`## ${b.content}\n`);
      else if (b.type === 'callout') mdLines.push(`> ${b.content}\n`);
      else if (b.type === 'checklist') {
        b.content.split('\n').filter(Boolean).forEach((item) => mdLines.push(`- [ ] ${item}`));
        mdLines.push('');
      } else if (b.type === 'columns') {
        mdLines.push(`${b.content}\n\n${b.secondary || ''}\n`);
      } else {
        mdLines.push(`${b.content}\n`);
      }
    }
    const blob = new Blob([mdLines.join('\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeBoard.title.replace(/[^a-z0-9-_]+/gi, '_') || 'personal-doc'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    window.print();
  };

  if (!activeBoard) return null;

  return (
    <div className="space-y-4">
      {/* Top Studio Header & Board Switcher */}
      <div className="rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
                Personal Canva Studio
              </h2>
              <p className="text-[11px] text-slate-500 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                Stored separately from GATE notes &amp; subjects
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['poster', '+ Poster'],
                ['checklist', '+ Checklist'],
                ['comparison', '+ 2-Column'],
                ['blank', '+ Blank'],
              ] as const
            ).map(([tpl, label]) => (
              <button
                key={tpl}
                type="button"
                onClick={() => {
                  const nb = createDefaultBoard(tpl);
                  persistBoards([nb, ...boards]);
                  setActiveId(nb.id);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => mdFileRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <Upload className="w-3.5 h-3.5" />
              Open .md / .txt
            </button>
            <input
              ref={mdFileRef}
              type="file"
              accept=".md,.markdown,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportMarkdown(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={handleExportMd}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FileText className="w-3.5 h-3.5" />
              Export .md
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              Print / PDF
            </button>
          </div>
        </div>

        {/* Saved Personal Boards Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {boards.map((b) => (
            <div
              key={b.id}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                b.id === activeBoard.id
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
              onClick={() => setActiveId(b.id)}
            >
              <span className="truncate max-w-[140px]">{b.title}</span>
              {boards.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const rest = boards.filter((x) => x.id !== b.id);
                    persistBoards(rest);
                    if (b.id === activeBoard.id && rest[0]) setActiveId(rest[0].id);
                  }}
                  className="opacity-70 hover:opacity-100"
                  title="Delete board"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Designer Workspace: Left Tool Panel + Live Visual Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Design Controls */}
        <div className="lg:col-span-4 rounded-2xl bg-lightCard dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 shadow-sm space-y-4">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Design Title
            </label>
            <input
              type="text"
              value={activeBoard.title}
              onChange={(e) => updateActiveBoard({ title: e.target.value })}
              className="w-full px-3 py-2 text-xs font-bold rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1.5">
              <Layout className="w-3.5 h-3.5" />
              Add Visual Block
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { type: 'heading' as const, label: 'Heading', Icon: Type },
                { type: 'text' as const, label: 'Text Box', Icon: AlignLeft },
                { type: 'callout' as const, label: 'Highlight Card', Icon: Sparkles },
                { type: 'checklist' as const, label: 'Checklist', Icon: CheckSquare },
                { type: 'columns' as const, label: '2-Column', Icon: Columns },
                { type: 'image' as const, label: 'Image', Icon: ImageIcon },
              ].map(({ type, label, Icon }) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => addBlock(type)}
                  className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-xs font-semibold"
                >
                  <Plus className="w-3 h-3 text-indigo-500" />
                  <Icon className="w-3.5 h-3.5 text-slate-500" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-500 uppercase">Canvas Theme</div>
            <div className="grid grid-cols-3 gap-1.5">
              {CANVAS_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateActiveBoard({ themeId: t.id })}
                  className={`p-2 rounded-xl border text-[10px] font-bold text-center transition-all ${
                    activeBoard.themeId === t.id
                      ? 'ring-2 ring-indigo-500 border-indigo-500'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                  style={{ background: t.bg, color: t.text }}
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-500 uppercase">Accent Color</div>
            <div className="flex items-center gap-2">
              {ACCENT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => updateActiveBoard({ accentColor: c })}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${
                    activeBoard.accentColor === c ? 'scale-110 border-slate-900 dark:border-white' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Right Live Canva Visual Board */}
        <div
          className={`lg:col-span-8 p-6 sm:p-8 shadow-md border space-y-4 min-h-[500px] transition-all rounded-${activeBoard.rounded}`}
          style={{
            background: theme.bg,
            color: theme.text,
            borderColor: theme.border,
          }}
        >
          {activeBoard.blocks.map((blk, idx) => (
            <div
              key={blk.id}
              className="group relative rounded-xl p-2 -m-2 hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition-colors"
            >
              {/* Floating block controls */}
              <div className="absolute right-2 top-2 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 bg-white/90 dark:bg-slate-900/90 px-1.5 py-1 rounded-lg shadow-sm border border-slate-200 dark:border-slate-700 z-10">
                <button type="button" onClick={() => moveBlock(idx, -1)} className="p-0.5 hover:text-indigo-500" title="Move Up">
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => moveBlock(idx, 1)} className="p-0.5 hover:text-indigo-500" title="Move Down">
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => deleteBlock(blk.id)} className="p-0.5 hover:text-rose-500" title="Delete">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {blk.type === 'heading' && (
                <input
                  type="text"
                  value={blk.content}
                  onChange={(e) => updateBlock(blk.id, { content: e.target.value })}
                  className="w-full bg-transparent text-2xl sm:text-3xl font-black tracking-tight focus:outline-none border-b-2 pb-1.5"
                  style={{ borderColor: activeBoard.accentColor }}
                />
              )}

              {blk.type === 'text' && (
                <textarea
                  value={blk.content}
                  onChange={(e) => updateBlock(blk.id, { content: e.target.value })}
                  rows={Math.max(2, blk.content.split('\n').length)}
                  className="w-full bg-transparent text-sm sm:text-base leading-relaxed focus:outline-none resize-none"
                />
              )}

              {blk.type === 'callout' && (
                <div
                  className="p-4 rounded-xl border-l-4"
                  style={{
                    borderColor: activeBoard.accentColor,
                    backgroundColor: `${activeBoard.accentColor}15`,
                  }}
                >
                  <textarea
                    value={blk.content}
                    onChange={(e) => updateBlock(blk.id, { content: e.target.value })}
                    rows={Math.max(2, blk.content.split('\n').length)}
                    className="w-full bg-transparent text-sm font-semibold leading-relaxed focus:outline-none resize-none"
                  />
                </div>
              )}

              {blk.type === 'checklist' && (
                <div className="space-y-1.5 p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  {blk.content.split('\n').map((line, li) => {
                    const checked = /^\[x\]/i.test(line.trim());
                    const label = line.replace(/^\[[x ]\]\s*/i, '');
                    return (
                      <div key={li} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const lines = blk.content.split('\n');
                            lines[li] = `${checked ? '[ ]' : '[x]'} ${label}`;
                            updateBlock(blk.id, { content: lines.join('\n') });
                          }}
                          style={{ accentColor: activeBoard.accentColor }}
                        />
                        <input
                          type="text"
                          value={label}
                          onChange={(e) => {
                            const lines = blk.content.split('\n');
                            lines[li] = `${checked ? '[x]' : '[ ]'} ${e.target.value}`;
                            updateBlock(blk.id, { content: lines.join('\n') });
                          }}
                          className={`flex-1 bg-transparent text-sm focus:outline-none ${checked ? 'line-through opacity-60' : ''}`}
                        />
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => updateBlock(blk.id, { content: `${blk.content}\n[ ] New item` })}
                    className="text-[11px] font-bold opacity-75 hover:opacity-100 pt-1"
                    style={{ color: activeBoard.accentColor }}
                  >
                    + Add Checklist Item
                  </button>
                </div>
              )}

              {blk.type === 'columns' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <textarea
                    value={blk.content}
                    onChange={(e) => updateBlock(blk.id, { content: e.target.value })}
                    rows={4}
                    className="w-full p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] text-sm leading-relaxed focus:outline-none resize-none"
                  />
                  <textarea
                    value={blk.secondary || ''}
                    onChange={(e) => updateBlock(blk.id, { secondary: e.target.value })}
                    rows={4}
                    className="w-full p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] text-sm leading-relaxed focus:outline-none resize-none"
                  />
                </div>
              )}

              {blk.type === 'image' && (
                <div className="space-y-2">
                  {blk.content ? (
                    <img
                      src={blk.content}
                      alt={blk.secondary || 'Canvas image'}
                      className="max-h-72 w-auto rounded-xl object-contain"
                    />
                  ) : (
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          updateBlock(blk.id, { content: String(reader.result || '') });
                          showToast({ type: 'success', title: 'Image Added', message: 'Embedded into your personal board.' });
                        };
                        reader.readAsDataURL(f);
                      }}
                      className="text-xs"
                    />
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
