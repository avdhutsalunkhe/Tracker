import React, { useState, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider, useData } from './context/DataContext';
import { TimerProvider, useTimer } from './context/TimerContext';
import { MusicProvider } from './context/MusicContext';
import { GlobalMusicPlayer } from './components/common/GlobalMusicPlayer';
import { checkAndSendTimedTaskEmails } from './lib/emailNotifications';
import { useToast } from './context/ToastContext';

// Components
import { Header } from './components/common/Header';
import { Sidebar } from './components/common/Sidebar';
import { BottomNav } from './components/common/BottomNav';
import { MoreDrawer } from './components/common/MoreDrawer';
import { CommandPalette } from './components/common/CommandPalette';
import { KeyboardShortcutsModal } from './components/common/KeyboardShortcutsModal';
import { QuickCaptureModal } from './components/common/QuickCaptureModal';
import { ToastContainer } from './components/common/ToastContainer';
import { AuthModal } from './components/auth/AuthModal';
import { LoginPage } from './components/auth/LoginPage';
import { Lock } from 'lucide-react';

// Pages
import { TodayPage } from './pages/TodayPage';
import { CalendarPage } from './pages/CalendarPage';
import { GatePage } from './pages/GatePage';
import { RevisionsPage } from './pages/RevisionsPage';
import { TimerPage } from './pages/TimerPage';
import { TestsPage } from './pages/TestsPage';
import { VaultPage } from './pages/VaultPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SyllabusPage } from './pages/SyllabusPage';
import { TopicDetailPage } from './pages/TopicDetailPage';
import { SubjectDetailPage } from './pages/SubjectDetailPage';
import { TimetablePage } from './pages/TimetablePage';
import { NotesPage } from './pages/NotesPage';
import { DocumentViewerPage } from './pages/DocumentViewerPage';
import { CbtSetupPage } from './pages/CbtSetupPage';
import { CbtExamPage } from './pages/CbtExamPage';
import { CbtResultPage } from './pages/CbtResultPage';
import { BookReaderPage } from './pages/BookReaderPage';
import { CompilerPage } from './pages/CompilerPage';
import { MusicPage } from './pages/MusicPage';
import { NewsPage } from './pages/NewsPage';
import { AiHubPage } from './pages/AiHubPage';
import { MovieTheaterPage } from './pages/MovieTheaterPage';
import { FreeBooksPage } from './pages/FreeBooksPage';
import { AgenticWorkspacePage } from './pages/AgenticWorkspacePage';
import { AttendancePage } from './pages/AttendancePage';
import { MdReaderPage } from './pages/MdReaderPage';
import { IndianStocksPage } from './pages/IndianStocksPage';

const ShareTargetRedirect: React.FC = () => {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const rawUrl = params.get('url') || '';
  const rawText = params.get('text') || '';
  const rawTitle = params.get('title') || '';

  const urlMatch = `${rawUrl} ${rawText}`.match(/https?:\/\/[^\s]+/i);
  const targetUrl = urlMatch ? urlMatch[0] : rawUrl;

  if (targetUrl) {
    const isVideo =
      /(?:youtube\.com|youtu\.be|vimeo\.com|drive\.google\.com|\.(?:mp4|webm|mkv|m3u8)(?:[?#]|$))/i.test(
        targetUrl
      );
    if (isVideo) {
      return <Navigate to={`/movie?url=${encodeURIComponent(targetUrl)}`} replace />;
    }
    const q = new URLSearchParams({ url: targetUrl });
    if (rawTitle) q.set('title', rawTitle);
    return <Navigate to={`/reader?${q.toString()}`} replace />;
  }

  return <Navigate to="/today" replace />;
};

const AppContent: React.FC = () => {
  const { user, loading: authLoading, isPasswordRecovery, updatePassword } = useAuth();
  const { tasks } = useData();
  const { showToast } = useToast();
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const { isRunning, startTimer, pauseTimer, isScreenLocked, formattedTime, mode, phase, unlockScreen } = useTimer();
  const navigate = useNavigate();
  const location = useLocation();
  const isCbtExam = location.pathname === '/cbt/exam';
  const isBookReader = location.pathname === '/reader';
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);

  // Handle Android App Links / Custom Deep Links (https://avdhutsalunkhegatetracker.vercel.app/... or avdhuttracker://...)
  useEffect(() => {
    const routeFromUrl = (rawUrl: string) => {
      try {
        const u = new URL(rawUrl);
        if (u.protocol === 'avdhuttracker:') {
          const pathPart = `${u.host ? `/${u.host}` : ''}${u.pathname === '/' ? '' : u.pathname}`;
          navigate(`${pathPart || '/'}${u.search}`);
        } else {
          navigate(`${u.pathname || '/'}${u.search}`);
        }
      } catch {
        // ignore
      }
    };
    const capApp = (window as unknown as {
      Capacitor?: { Plugins?: { App?: { addListener?: (ev: string, cb: (d: { url?: string }) => void) => Promise<{ remove: () => void }> } } };
    }).Capacitor?.Plugins?.App;
    let handlePromise: Promise<{ remove: () => void }> | undefined;
    if (capApp?.addListener) {
      handlePromise = capApp.addListener('appUrlOpen', (data) => {
        if (data?.url) routeFromUrl(data.url);
      });
    }
    return () => {
      handlePromise?.then((h) => h.remove()).catch(() => {});
    };
  }, [navigate]);

  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  // 30-second background check for timed [HH:mm] tasks -> automatic SMTP email (single mail per task)
  useEffect(() => {
    if (!user) return;
    const runCheck = async () => {
      const sentTitles = await checkAndSendTimedTaskEmails({
        tasks: tasksRef.current,
        defaultEmail: user.email || '',
        userId: user.id,
      });
      for (const title of sentTitles) {
        showToast({
          type: 'info',
          title: 'Task Email Sent',
          message: `SMTP reminder sent for: ${title}`,
        });
      }
    };
    runCheck();
    const id = window.setInterval(runCheck, 30_000);
    return () => window.clearInterval(id);
  }, [user, showToast]);

  // Global keyboard-first shortcuts (S: start/pause timer, T: Today, M: Tests & Mistakes)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (!user) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        if (isRunning) pauseTimer();
        else startTimer();
      } else if (key === 't') {
        e.preventDefault();
        navigate('/');
      } else if (key === 'm') {
        e.preventDefault();
        navigate('/tests');
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [user, isRunning, startTimer, pauseTimer, navigate]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-lightBg dark:bg-darkBg text-slate-900 dark:text-slate-100 gap-3">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Loading Tracker...</p>
      </div>
    );
  }

  if (!user) {
    if (location.pathname === '/md-reader' || location.pathname === '/md') {
      return (
        <>
          <MdReaderPage />
          <ToastContainer />
        </>
      );
    }
    return (
      <>
        <LoginPage />
        <ToastContainer />
      </>
    );
  }

  if (isPasswordRecovery) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-lightBg dark:bg-darkBg text-slate-900 dark:text-slate-100">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (newPasswordInput.length < 6) return;
            setUpdatingPassword(true);
            await updatePassword(newPasswordInput);
            setUpdatingPassword(false);
          }}
          className="w-full max-w-sm rounded-3xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-6 space-y-4 shadow-xl"
        >
          <h2 className="text-base font-bold">Set New Password</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Enter a new password (at least 6 characters) for your account.
          </p>
          <input
            type="password"
            minLength={6}
            required
            value={newPasswordInput}
            onChange={(e) => setNewPasswordInput(e.target.value)}
            placeholder="New password"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={updatingPassword || newPasswordInput.length < 6}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50"
          >
            {updatingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </form>
        <ToastContainer />
      </div>
    );
  }

  const renderBody = () => {
    if (isCbtExam) {
      return (
        <div className="fixed inset-0 z-50 bg-[#1a2235] text-slate-100 overflow-hidden">
          <Routes>
            <Route path="/cbt/exam" element={<CbtExamPage />} />
          </Routes>
        </div>
      );
    }

    if (isBookReader) {
      return (
        <div className="fixed inset-0 z-50 overflow-hidden">
          <Routes>
            <Route path="/reader" element={<BookReaderPage />} />
          </Routes>
        </div>
      );
    }

    return (
      <div className="min-h-screen flex flex-col bg-lightBg dark:bg-darkBg text-slate-800 dark:text-slate-100 transition-colors bg-[radial-gradient(ellipse_at_top,_rgba(194,94,26,0.035),_transparent_60%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(217,119,43,0.06),_transparent_55%)]">
      {/* Persistent App Header */}
      <Header
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenAuth={() => setIsAuthOpen(true)}
      />

      {/* Main Workspace: Desktop Sidebar + Content Body */}
      <div className="flex-1 flex min-w-0">
        {/* Collapsible Left Sidebar */}
        <Sidebar collapsed={sidebarCollapsed} setCollapsed={setSidebarCollapsed} />

        {/* Scrollable Main Content */}
        <main className="flex-1 min-w-0 overflow-y-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-28 md:pb-16 max-w-7xl mx-auto w-full">
          <Routes>
            <Route path="/" element={<TodayPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/attendance" element={<AttendancePage />} />
            <Route path="/timetable" element={<TimetablePage />} />
            <Route path="/gate" element={<GatePage />} />
            <Route path="/gate/subject/:subjectId" element={<SubjectDetailPage />} />
            <Route path="/gate/topic/:topicId" element={<TopicDetailPage />} />
            <Route path="/syllabus" element={<SyllabusPage />} />
            <Route path="/revisions" element={<RevisionsPage />} />
            <Route path="/timer" element={<TimerPage />} />
            <Route path="/tests" element={<TestsPage />} />
            <Route path="/notes" element={<NotesPage />} />
            <Route path="/viewer" element={<DocumentViewerPage />} />
            <Route path="/vault" element={<VaultPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/cbt" element={<CbtSetupPage />} />
            <Route path="/cbt/exam" element={<CbtExamPage />} />
            <Route path="/cbt/result" element={<CbtResultPage />} />
            <Route path="/reader" element={<BookReaderPage />} />
            <Route path="/compiler" element={<CompilerPage />} />
            <Route path="/music" element={<MusicPage />} />
            <Route path="/news" element={<NewsPage />} />
            <Route path="/ai" element={<AiHubPage />} />
            <Route path="/agent" element={<AgenticWorkspacePage />} />
            <Route path="/movie" element={<MovieTheaterPage />} />
            <Route path="/md-reader" element={<MdReaderPage />} />
            <Route path="/md" element={<MdReaderPage />} />
            <Route path="/books" element={<FreeBooksPage />} />
            <Route path="/stocks" element={<IndianStocksPage />} />
            <Route path="/share-target" element={<ShareTargetRedirect />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>

      {/* Mobile 5-Tab Bottom Navigation Bar */}
      <BottomNav onOpenMore={() => setIsMoreOpen(true)} isMoreOpen={isMoreOpen} />

      {/* Mobile More Drawer */}
      <MoreDrawer
        isOpen={isMoreOpen}
        onClose={() => setIsMoreOpen(false)}
        onOpenAuth={() => setIsAuthOpen(true)}
      />

      {/* Global Command Palette (Ctrl+K) */}
      <CommandPalette isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />

      {/* Supabase Auth Modal */}
      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />

      {/* Strict Focus Lock Overlay (Requires PIN to unlock) */}
      {isScreenLocked && (
        <div className="fixed inset-0 z-[100] bg-[#0B1120] text-white flex flex-col items-center justify-center p-6 text-center select-none">
          <div className="max-w-sm w-full space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-xs font-bold">
              <Lock className="w-3.5 h-3.5" />
              <span>Focus Lock Active</span>
            </div>

            <div>
              <div className="text-6xl font-black font-mono tracking-tight tabular-nums">
                {formattedTime}
              </div>
              <div className="text-xs text-slate-400 mt-2 uppercase tracking-wider font-semibold">
                {mode === 'Pomodoro' ? (phase === 'focus' ? 'Deep Focus' : 'Break') : 'Deep Stopwatch'}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (unlockScreen(pinInput)) {
                  setPinInput('');
                  setPinError(false);
                } else {
                  setPinError(true);
                }
              }}
              className="space-y-3 pt-4 border-t border-slate-800"
            >
              <p className="text-xs text-slate-400">
                Enter your Focus Lock PIN to unlock screen controls
              </p>
              <input
                type="password"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError(false);
                }}
                placeholder="Enter PIN..."
                className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-center text-sm font-mono tracking-widest text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {pinError && (
                <p className="text-xs text-rose-400 font-semibold">Incorrect PIN. Stay focused!</p>
              )}
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors"
              >
                Unlock Focus Screen
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
    );
  };

  return (
    <>
      {renderBody()}
      <KeyboardShortcutsModal />
      {!isCbtExam && <QuickCaptureModal />}
      <ToastContainer />
      {!isCbtExam && <GlobalMusicPlayer />}
    </>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <DataProvider>
              <TimerProvider>
                <MusicProvider>
                  <AppContent />
                </MusicProvider>
              </TimerProvider>
            </DataProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
