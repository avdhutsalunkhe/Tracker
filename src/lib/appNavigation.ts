import React from 'react';
import {
  CheckSquare,
  CalendarDays,
  CalendarClock,
  Fingerprint,
  Timer,
  BookOpen,
  FileText,
  FileEdit,
  BookMarked,
  MonitorPlay,
  RotateCcw,
  Award,
  Bookmark,
  Sparkles,
  Bot,
  Code2,
  TrendingUp,
  Newspaper,
  Music,
  Film,
  BarChart3,
  Settings,
} from 'lucide-react';

export interface NavItemDef {
  to: string;
  label: string;
  shortLabel: string;
  description: string;
  icon: React.ElementType;
  tone: string;
}

export interface NavSectionDef {
  id: string;
  title: string;
  items: NavItemDef[];
}

export const APP_NAV_SECTIONS: NavSectionDef[] = [
  {
    id: 'daily',
    title: 'Daily & Routine',
    items: [
      {
        to: '/',
        label: 'Today',
        shortLabel: 'Today',
        description: 'Daily tasks, habits & check-in',
        icon: CheckSquare,
        tone: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
      },
      {
        to: '/timetable',
        label: 'Daily Timetable',
        shortLabel: 'Timetable',
        description: 'Time blocks & auto-planned slots',
        icon: CalendarClock,
        tone: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
      },
      {
        to: '/attendance',
        label: 'Work & Attendance',
        shortLabel: 'Attendance',
        description: '4-punch, holidays & extra work',
        icon: Fingerprint,
        tone: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
      },
      {
        to: '/calendar',
        label: 'Calendar & Heatmap',
        shortLabel: 'Calendar',
        description: 'Monthly consistency & streaks',
        icon: CalendarDays,
        tone: 'bg-blue-500/15 text-blue-600 dark:text-blue-300',
      },
      {
        to: '/timer',
        label: 'Study Timer',
        shortLabel: 'Timer',
        description: 'Pomodoro & focus stopwatch',
        icon: Timer,
        tone: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
      },
    ],
  },
  {
    id: 'gate',
    title: 'GATE Study & Practice',
    items: [
      {
        to: '/gate',
        label: 'GATE Subjects',
        shortLabel: 'GATE Study',
        description: 'Subjects & syllabus tracker',
        icon: BookOpen,
        tone: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
      },
      {
        to: '/notes',
        label: 'Study Hub (Notes)',
        shortLabel: 'Study Hub',
        description: 'Chapter notes, DPPs & PDFs',
        icon: FileText,
        tone: 'bg-violet-500/15 text-violet-600 dark:text-violet-300',
      },
      {
        to: '/md-reader',
        label: 'MD Library & Editor',
        shortLabel: 'MD Reader',
        description: 'Books, PYQ papers & .md editor',
        icon: FileEdit,
        tone: 'bg-teal-500/15 text-teal-600 dark:text-teal-300',
      },
      {
        to: '/books',
        label: 'Free Books Library',
        shortLabel: 'Free Books',
        description: 'Read Open Library textbooks online',
        icon: BookMarked,
        tone: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
      },
      {
        to: '/cbt',
        label: 'CBT Exam & MMLU',
        shortLabel: 'CBT Exam',
        description: 'Mock exams, MMLU & OpenTrivia',
        icon: MonitorPlay,
        tone: 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
      },
      {
        to: '/revisions',
        label: 'Revisions',
        shortLabel: 'Revisions',
        description: 'Spaced repetition queue',
        icon: RotateCcw,
        tone: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
      },
      {
        to: '/tests',
        label: 'Tests & Mistakes',
        shortLabel: 'Mistakes',
        description: 'Mock scores & mistake notebook',
        icon: Award,
        tone: 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
      },
      {
        to: '/vault',
        label: 'Formula Vault',
        shortLabel: 'Formulas',
        description: 'Saved formulas & cheat sheets',
        icon: Bookmark,
        tone: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
      },
    ],
  },
  {
    id: 'coding',
    title: 'Coding, AI & Finance',
    items: [
      {
        to: '/ai',
        label: 'AI Hub & DSA',
        shortLabel: 'AI & DSA',
        description: 'AI tutor & DSA problem sets',
        icon: Sparkles,
        tone: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
      },
      {
        to: '/agent',
        label: 'Agentic AI Docs',
        shortLabel: 'Agent AI',
        description: 'Local PDF/Image Agent (30s auto-delete)',
        icon: Bot,
        tone: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
      },
      {
        to: '/compiler',
        label: 'Code Compiler',
        shortLabel: 'Compiler',
        description: 'Run Python & C with stdin',
        icon: Code2,
        tone: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
      },
      {
        to: '/stocks',
        label: 'Indian Stocks & MF',
        shortLabel: 'Stocks & MF',
        description: 'Intraday, Long-Term & MF NAV',
        icon: TrendingUp,
        tone: 'bg-orange-500/15 text-orange-600 dark:text-orange-300',
      },
      {
        to: '/news',
        label: 'AI & Tech News',
        shortLabel: 'AI News',
        description: 'Curated tech & market news',
        icon: Newspaper,
        tone: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300',
      },
    ],
  },
  {
    id: 'media',
    title: 'Media & Insights',
    items: [
      {
        to: '/music',
        label: 'Focus Music',
        shortLabel: 'Music',
        description: 'Ambient & lo-fi study tracks',
        icon: Music,
        tone: 'bg-pink-500/15 text-pink-600 dark:text-pink-300',
      },
      {
        to: '/movie',
        label: 'Movie Theater',
        shortLabel: 'Theater',
        description: 'Lecture & video player',
        icon: Film,
        tone: 'bg-purple-500/15 text-purple-600 dark:text-purple-300',
      },
      {
        to: '/analytics',
        label: 'Analytics',
        shortLabel: 'Analytics',
        description: 'Weekly review & weak topics',
        icon: BarChart3,
        tone: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
      },
      {
        to: '/settings',
        label: 'Settings',
        shortLabel: 'Settings',
        description: 'Supabase sync, alarms & backup',
        icon: Settings,
        tone: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
      },
    ],
  },
];

export function findNavLocation(pathname: string): { section: string; label: string } | null {
  for (const sec of APP_NAV_SECTIONS) {
    for (const item of sec.items) {
      if (item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)) {
        return { section: sec.title, label: item.label };
      }
    }
  }
  return null;
}
