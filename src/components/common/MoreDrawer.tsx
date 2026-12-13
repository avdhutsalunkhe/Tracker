import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  X,
  Download,
  LogIn,
  LogOut,
  Flame,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { APP_NAV_SECTIONS } from '../../lib/appNavigation';

interface MoreDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAuth: () => void;
}

interface DrawerSection {
  title: string;
  items: Array<{
    to: string;
    label: string;
    icon: React.ElementType;
    tone: string;
  }>;
}

export const MoreDrawer: React.FC<MoreDrawerProps> = ({ isOpen, onClose, onOpenAuth }) => {
  const { user, signOut } = useAuth();
  const { activeStreak, exportData } = useData();

  if (!isOpen) return null;

  const sections = APP_NAV_SECTIONS;

  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <div
        className="fixed inset-0 bg-slate-950/65 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      <div className="fixed inset-x-0 bottom-0 max-h-[88vh] bg-white dark:bg-[#0F172A] rounded-t-3xl border-t border-slate-200 dark:border-slate-800 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] overflow-y-auto animate-in slide-in-from-bottom duration-200 shadow-2xl">
        <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-4" />

        <div className="flex items-center justify-between mb-4 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              All Apps &amp; Tools
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Tap any module to jump straight in
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Categorized 3-column App Icon Grid */}
        <div className="space-y-4 mb-5">
          {sections.map((sec) => (
            <div key={sec.title} className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                {sec.title}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {sec.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={onClose}
                      className={({ isActive }) =>
                        `flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl border text-center transition-all active:scale-95 ${
                          isActive
                            ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700'
                            : 'bg-slate-50/70 dark:bg-slate-900/60 border-slate-200/60 dark:border-slate-800'
                        }`
                      }
                    >
                      <div className={`p-2.5 rounded-xl ${item.tone}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 leading-tight">
                        {item.label}
                      </span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Quick Actions & Auth */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1">
            <span className="flex items-center gap-1 text-amber-500 font-bold">
              <Flame className="w-3.5 h-3.5 fill-current" /> {activeStreak}d Streak
            </span>
            <button
              type="button"
              onClick={() => exportData('json')}
              className="flex items-center gap-1 font-semibold hover:text-indigo-500"
            >
              <Download className="w-3.5 h-3.5" /> Backup JSON
            </button>
          </div>

          {!user ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm"
            >
              <LogIn className="w-4 h-4" /> Sign In / Sync Cloud
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                signOut();
                onClose();
              }}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" /> Sign Out ({user?.email?.split('@')[0]})
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
