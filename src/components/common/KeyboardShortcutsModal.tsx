import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Keyboard, X, RotateCcw } from 'lucide-react';

export interface KeyChord {
  id: string;
  label: string;
  route: string;
  key: string; // second key after 'g'
}

const DEFAULT_CHORDS: KeyChord[] = [
  { id: 'today', label: 'Today Dashboard', route: '/', key: 'h' },
  { id: 'timetable', label: 'Daily Timetable', route: '/timetable', key: 't' },
  { id: 'ai', label: 'AI Hub & DSA', route: '/ai', key: 'a' },
  { id: 'movie', label: 'Movie Theater', route: '/movie', key: 'm' },
  { id: 'reader', label: 'Book Reader', route: '/reader', key: 'r' },
  { id: 'notes', label: 'Study Hub / Notes', route: '/notes', key: 'n' },
  { id: 'music', label: 'Focus Music', route: '/music', key: 'u' },
  { id: 'analytics', label: 'Analytics', route: '/analytics', key: 'y' },
  { id: 'settings', label: 'Settings', route: '/settings', key: 's' },
];

const KEYBINDINGS_KEY = 'avdhut_keybindings_v1';

function loadChords(): KeyChord[] {
  try {
    const raw = localStorage.getItem(KEYBINDINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      return DEFAULT_CHORDS.map((c) => ({
        ...c,
        key: (parsed[c.id] || c.key).toLowerCase().slice(0, 1),
      }));
    }
  } catch {
    // ignore
  }
  return DEFAULT_CHORDS;
}

export const KeyboardShortcutsModal: React.FC = () => {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [chords, setChords] = useState<KeyChord[]>(loadChords);
  const gPressedAtRef = useRef<number>(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (e.target as HTMLElement)?.isContentEditable;
      if (isEditable) return;

      if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setIsOpen((v) => !v);
        return;
      }

      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const k = e.key.toLowerCase();
      const now = Date.now();
      if (k === 'g') {
        gPressedAtRef.current = now;
        return;
      }

      if (now - gPressedAtRef.current <= 950) {
        const match = chords.find((c) => c.key === k);
        if (match) {
          e.preventDefault();
          gPressedAtRef.current = 0;
          setIsOpen(false);
          navigate(match.route);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chords, isOpen, navigate]);

  const updateKey = (id: string, nextKey: string) => {
    const clean = nextKey.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 1);
    if (!clean) return;
    const updated = chords.map((c) => (c.id === id ? { ...c, key: clean } : c));
    setChords(updated);
    try {
      const map: Record<string, string> = {};
      updated.forEach((c) => {
        map[c.id] = c.key;
      });
      localStorage.setItem(KEYBINDINGS_KEY, JSON.stringify(map));
    } catch {
      // ignore
    }
  };

  const resetDefaults = () => {
    setChords(DEFAULT_CHORDS);
    try {
      localStorage.removeItem(KEYBINDINGS_KEY);
    } catch {
      // ignore
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[95] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-indigo-500" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Keyboard Command Bar (Press ? anytime)
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetDefaults}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {chords.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700"
            >
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  navigate(c.route);
                }}
                className="font-semibold text-slate-700 dark:text-slate-200 hover:text-indigo-500 text-left"
              >
                {c.label}
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 font-mono text-[10px] font-bold">
                  G
                </kbd>
                <span className="text-[10px] text-slate-400">then</span>
                <input
                  type="text"
                  maxLength={1}
                  value={c.key.toUpperCase()}
                  onChange={(e) => updateKey(c.id, e.target.value)}
                  className="w-7 h-6 text-center rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-mono text-[11px] font-bold uppercase"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-3 text-[11px] text-slate-500">
          <span>
            <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">Ctrl+K</kbd> Search
          </span>
          <span>
            <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">Ctrl+Shift+N</kbd> Quick Capture
          </span>
          <span>
            <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">?</kbd> Shortcuts
          </span>
        </div>
      </div>
    </div>
  );
};
