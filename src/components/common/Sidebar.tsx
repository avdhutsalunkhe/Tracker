import React from 'react';
import { NavLink } from 'react-router-dom';
import { GateCountdown } from './GateCountdown';
import { ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { APP_NAV_SECTIONS } from '../../lib/appNavigation';

interface SidebarProps {
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ collapsed, setCollapsed }) => {
  const { activeStreak } = useData();

  return (
    <aside
      className={`hidden md:flex flex-col justify-between border-r border-lightBorder dark:border-darkBorder bg-white/95 dark:bg-[#0D1424]/95 transition-all duration-300 ease-in-out shrink-0 select-none z-20 md:sticky md:top-16 md:h-[calc(100vh-4rem)] overflow-y-auto ${
        collapsed ? 'w-20' : 'w-64'
      }`}
    >
      {/* Categorized Navigation Sections */}
      <div className="flex flex-col p-3 space-y-4">
        {APP_NAV_SECTIONS.map((section, sIdx) => (
          <div key={section.id} className="space-y-1">
            {!collapsed ? (
              <div className="px-3 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {section.title}
              </div>
            ) : (
              sIdx > 0 && <div className="mx-3 my-1.5 border-t border-slate-200 dark:border-slate-800" />
            )}

            <nav className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
                        isActive
                          ? 'bg-gradient-to-r from-indigo-500/15 to-indigo-500/5 text-indigo-700 dark:text-indigo-200 border border-indigo-500/20 font-semibold shadow-2xs'
                          : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9] hover:bg-slate-100/80 dark:hover:bg-slate-800/60 border border-transparent'
                      } ${collapsed ? 'justify-center px-0' : ''}`
                    }
                    title={collapsed ? `${item.label} — ${item.description}` : item.description}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </NavLink>
                );
              })}
            </nav>
          </div>
        ))}
      </div>

      {/* Bottom Section: Countdown & Collapse Toggle */}
      <div className="p-3 space-y-3 border-t border-slate-100 dark:border-slate-800/80">
        {!collapsed && (
          <div className="animate-in fade-in duration-200">
            <GateCountdown compact />
          </div>
        )}

        <div className="flex items-center justify-between">
          {!collapsed && (
            <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-semibold pl-1">
              <Flame className="w-4 h-4 fill-current" />
              <span>{activeStreak}d Habit Streak</span>
            </div>
          )}

          <button
            onClick={() => setCollapsed(!collapsed)}
            className={`p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors ${
              collapsed ? 'w-full flex justify-center' : ''
            }`}
            title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </aside>
  );
};
