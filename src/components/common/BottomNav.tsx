import React from 'react';
import { NavLink } from 'react-router-dom';
import { CheckSquare, FileText, Sparkles, CalendarClock, LayoutGrid } from 'lucide-react';
import { useTimer } from '../../context/TimerContext';

interface BottomNavProps {
  onOpenMore: () => void;
  isMoreOpen: boolean;
}

export const BottomNav: React.FC<BottomNavProps> = ({ onOpenMore, isMoreOpen }) => {
  const { isRunning } = useTimer();

  const mainTabs = [
    { to: '/', label: 'Today', icon: CheckSquare },
    { to: '/attendance?tab=timetable', label: 'Routine', icon: CalendarClock },
    { to: '/notes', label: 'Study', icon: FileText },
    { to: '/ai', label: 'AI Hub', icon: Sparkles },
  ];

  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-xl border-t border-lightBorder dark:border-slate-800 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(0,0,0,0.08)]">
      <div className="grid grid-cols-5 h-16 max-w-md mx-auto items-center px-1.5 gap-1">
        {mainTabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-1.5 rounded-2xl transition-all active:scale-95 ${
                  isActive
                    ? 'bg-indigo-500/12 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 font-bold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium'
                }`
              }
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] mt-1 tracking-tight">{tab.label}</span>
            </NavLink>
          );
        })}

        {/* Structured App Launcher ("More") */}
        <button
          type="button"
          onClick={onOpenMore}
          className={`flex flex-col items-center justify-center py-1.5 rounded-2xl transition-all active:scale-95 relative ${
            isMoreOpen
              ? 'bg-indigo-500/12 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 font-bold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium'
          }`}
        >
          <div className="relative">
            <LayoutGrid className="w-5 h-5" />
            {isRunning && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0B1120] animate-pulse" />
            )}
          </div>
          <span className="text-[10px] mt-1 tracking-tight">Apps</span>
        </button>
      </div>
    </nav>
  );
};
