import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useMusic } from '../context/MusicContext';
import { useData } from '../../src/context/DataContext';
import { useAuth } from '../../src/context/AuthContext';
import { useToast } from '../../src/context/ToastContext';
import { ConfirmModal } from '../components/common/ConfirmModal';
import { DropZone } from '../components/common/DropZone';
import {
  DeviceSession,
  fetchDeviceSessions,
  getOrCreateDeviceId,
  revokeDeviceSession,
} from '../lib/deviceSessions';
import {
  isPushSupported,
  isIOSDevice,
  subscribeToWebPush,
  showLocalSwNotification,
} from '../lib/pushNotifications';
import {
  EmailNotificationPrefs,
  loadEmailPrefs,
  saveEmailPrefs,
  sendSmtpEmail,
  buildStudyDigestEmail,
} from '../lib/emailNotifications';
import { StorageData } from '../lib/storage';
import {
  fetchSupabaseStorageStats,
  formatFileSize,
  SupabaseStorageStats,
} from '../lib/studyDocuments';
import {
  ExternalStorageConfig,
  ExternalStorageProvider,
  loadExternalStorageConfig,
  saveExternalStorageConfig,
} from '../lib/externalStorage';
import { pushCloudState, pullCloudState } from '../lib/cloudSync';
import { getFirebaseRtdbUrl } from '../lib/firebaseSync';
import {
  Settings,
  Calendar,
  Download,
  Upload,
  Trash2,
  Database,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Bell,
  Smartphone,
  Mail,
  Send,
  Music,
  HardDrive,
  RefreshCw,
  Monitor,
  Tablet,
  LogOut,
} from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const {
    settings,
    updateSettings,
    habits,
    topics,
    subjects,
    tasks,
    mistakes,
    flashcards,
    reorderHabits,
    deleteHabit,
    exportData,
    importBackupData,
    resetAllData,
  } = useData();
  const { user, isConfigured, signOut } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const [pairCodeInput, setPairCodeInput] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('pair') || '';
    } catch {
      return '';
    }
  });
  const [approvingPair, setApprovingPair] = useState(false);
  const [activeDevices, setActiveDevices] = useState<DeviceSession[]>([]);
  const currentDeviceId = getOrCreateDeviceId();

  useEffect(() => {
    if (!user?.id) {
      setActiveDevices([]);
      return;
    }
    const loadDevices = () => {
      fetchDeviceSessions(user.id)
        .then((res) => setActiveDevices(res.devices))
        .catch(() => {});
    };
    loadDevices();
    window.addEventListener('avdhut-devices-updated', loadDevices);
    window.addEventListener('avdhut-realtime-updated', loadDevices);
    return () => {
      window.removeEventListener('avdhut-devices-updated', loadDevices);
      window.removeEventListener('avdhut-realtime-updated', loadDevices);
    };
  }, [user?.id]);

  useEffect(() => {
    const qPair = new URLSearchParams(location.search).get('pair');
    if (qPair) setPairCodeInput(qPair);
  }, [location.search]);

  const handleApproveQrLogin = async () => {
    const code = pairCodeInput.trim();
    if (!code || !supabase) return;
    setApprovingPair(true);
    try {
      const { data } = await supabase.auth.getSession();
      const sess = data?.session;
      if (!sess) {
        showToast({ type: 'error', title: 'Not Signed In', message: 'Sign in first to pair another device.' });
        return;
      }
      const ch = supabase.channel(`qr-login:${code}`);
      ch.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await ch.send({
            type: 'broadcast',
            event: 'session',
            payload: {
              access_token: sess.access_token,
              refresh_token: sess.refresh_token,
            },
          });
          showToast({ type: 'success', title: 'Device Paired', message: 'Other device logged in via QR!' });
          setPairCodeInput('');
          setTimeout(() => supabase?.removeChannel(ch), 1500);
        }
      });
    } finally {
      setApprovingPair(false);
    }
  };

  const [resetting, setResetting] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [habitToDelete, setHabitToDelete] = useState<{ id: string; title: string } | null>(null);
  const [storageStats, setStorageStats] = useState<SupabaseStorageStats | null>(null);
  const [loadingStorageStats, setLoadingStorageStats] = useState(false);
  const [storagePlanGb, setStoragePlanGb] = useState<1 | 100>(() => {
    try {
      return localStorage.getItem('avdhut_supabase_plan_gb') === '100' ? 100 : 1;
    } catch {
      return 1;
    }
  });
  const [extStorageCfg, setExtStorageCfg] = useState<ExternalStorageConfig>(
    loadExternalStorageConfig
  );
  const firebaseConfigured = Boolean(getFirebaseRtdbUrl());

  useEffect(() => {
    if (!user?.id) return;
    pullCloudState<ExternalStorageConfig>(user.id, 'external_storage_config').then((remote) => {
      if (remote) {
        setExtStorageCfg(remote);
        saveExternalStorageConfig(remote);
      }
    });
  }, [user?.id]);

  const handleSaveExtStorage = (next: ExternalStorageConfig) => {
    setExtStorageCfg(next);
    saveExternalStorageConfig(next);
    pushCloudState(user?.id, 'external_storage_config', next);
    showToast({ type: 'success', title: 'Storage Saved', message: 'Storage connector settings saved' });
  };

  const refreshSupabaseStorage = async () => {
    setLoadingStorageStats(true);
    try {
      const stats = await fetchSupabaseStorageStats(user?.id);
      setStorageStats(stats);
    } finally {
      setLoadingStorageStats(false);
    }
  };

  useEffect(() => {
    refreshSupabaseStorage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);
  const [pendingImport, setPendingImport] = useState<StorageData | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [examDate, setExamDate] = useState(settings?.gate_exam_date || '2028-02-05');
  const [dailyGoalHours, setDailyGoalHours] = useState(settings?.daily_study_goal_hours || 6.0);
  const [pomodoroFocus, setPomodoroFocus] = useState(settings?.pomodoro_focus_mins || 50);
  const [pomodoroBreak, setPomodoroBreak] = useState(settings?.pomodoro_break_mins || 10);
  const [targetScore, setTargetScore] = useState(settings?.target_gate_score ?? 65);
  const [secondaryTitle, setSecondaryTitle] = useState(settings?.secondary_exam_title || '');
  const [secondaryDate, setSecondaryDate] = useState(settings?.secondary_exam_date || '');
  const [preAlertMins, setPreAlertMins] = useState(settings?.pre_alert_mins ?? 5);
  const [eveningReminder, setEveningReminder] = useState(settings?.evening_reminder_time || '20:30');
  const [emailPrefs, setEmailPrefs] = useState<EmailNotificationPrefs>(() =>
    loadEmailPrefs(user?.email || '')
  );
  const [showCustomSmtp, setShowCustomSmtp] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailStatusMsg, setEmailStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const { playlists, addPlaylist, removePlaylist } = useMusic();
  const [ytPlaylistName, setYtPlaylistName] = useState('');
  const [ytPlaylistUrl, setYtPlaylistUrl] = useState('');

  useEffect(() => {
    if (user?.email && !emailPrefs.recipientEmail.trim()) {
      const next = { ...emailPrefs, recipientEmail: user.email };
      setEmailPrefs(next);
      saveEmailPrefs(next, user.id);
    } else if (user?.id && emailPrefs.recipientEmail.trim()) {
      saveEmailPrefs(emailPrefs, user.id);
    }
  }, [user?.email, user?.id]);
  const [saving, setSaving] = useState(false);

  const [notifPerm, setNotifPerm] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [subscribingPush, setSubscribingPush] = useState(false);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateSettings({
        gate_exam_date: examDate,
        daily_study_goal_hours: Number(dailyGoalHours) || 6.0,
        pomodoro_focus_mins: Number(pomodoroFocus) || 50,
        pomodoro_break_mins: Number(pomodoroBreak) || 10,
        target_gate_score: Number(targetScore) || 65,
        secondary_exam_title: secondaryTitle.trim() || null,
        secondary_exam_date: secondaryDate || null,
        pre_alert_mins: Number(preAlertMins) || 5,
        evening_reminder_time: eveningReminder || '20:30',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleEnableNotifications = async () => {
    setSubscribingPush(true);
    try {
      const res = await subscribeToWebPush(user?.id || '', preAlertMins, eveningReminder);
      if (typeof Notification !== 'undefined') {
        setNotifPerm(Notification.permission);
      }
      if (res.ok) {
        showToast({
          type: 'success',
          title: 'Notifications Enabled',
          message: res.reason || 'Mobile & desktop alerts are active.',
        });
      } else {
        showToast({
          type: 'error',
          title: 'Notification Setup Failed',
          message: res.reason || 'Could not enable notifications.',
        });
      }
    } finally {
      setSubscribingPush(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      let text: string;
      if (file.name.toLowerCase().endsWith('.gz')) {
        if (typeof DecompressionStream === 'undefined') {
          showToast({
            type: 'error',
            title: 'Decompression Unsupported',
            message: 'Your browser cannot decompress .json.gz files directly.',
          });
          return;
        }
        const decompressedStream = file.stream().pipeThrough(new DecompressionStream('gzip'));
        text = await new Response(decompressedStream).text();
      } else {
        text = await file.text();
      }
      const parsed = JSON.parse(text) as StorageData;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !parsed.settings ||
        !Array.isArray(parsed.habits) ||
        !Array.isArray(parsed.topics)
      ) {
        showToast({
          type: 'error',
          title: 'Invalid Backup File',
          message: 'JSON does not match the Tracker backup schema.',
        });
        return;
      }
      setPendingImport(parsed);
    } catch {
      showToast({
        type: 'error',
        title: 'Import Failed',
        message: 'Could not parse the selected JSON file.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const moveHabit = (index: number, direction: 'up' | 'down') => {
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= habits.length) return;

    const updated = [...habits];
    const temp = updated[index];
    updated[index] = updated[newIndex];
    updated[newIndex] = temp;
    reorderHabits(updated);
  };

  return (
    <div className="space-y-6 max-w-4xl animate-in fade-in duration-200">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Settings className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          Tracker Settings & Preferences
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Configure exam countdown milestones, study goals, push notifications, routine habits, and backups.
        </p>
      </div>

      {/* 1. Exam Target & Study Goals Form */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-5 sm:p-6 shadow-sm space-y-5"
      >
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-indigo-500" />
          GATE Target & Focus Parameters
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              GATE Exam Target Date
            </label>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              required
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Daily Study Hours Goal
            </label>
            <input
              type="number"
              step="0.5"
              min="1"
              max="18"
              value={dailyGoalHours}
              onChange={(e) => setDailyGoalHours(Number(e.target.value))}
              required
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Target GATE Score (/100)
            </label>
            <input
              type="number"
              step="1"
              min="25"
              max="100"
              value={targetScore}
              onChange={(e) => setTargetScore(Number(e.target.value))}
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Default Pomodoro Focus (Minutes)
            </label>
            <input
              type="number"
              min="5"
              max="180"
              value={pomodoroFocus}
              onChange={(e) => setPomodoroFocus(Number(e.target.value))}
              required
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Default Pomodoro Break (Minutes)
            </label>
            <input
              type="number"
              min="1"
              max="60"
              value={pomodoroBreak}
              onChange={(e) => setPomodoroBreak(Number(e.target.value))}
              required
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Secondary Milestone (Optional — e.g. Semester Exams)
            </label>
            <input
              type="text"
              value={secondaryTitle}
              onChange={(e) => setSecondaryTitle(e.target.value)}
              placeholder="e.g. Sem 6 Finals / Campus Placements"
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Secondary Milestone Date
            </label>
            <input
              type="date"
              value={secondaryDate}
              onChange={(e) => setSecondaryDate(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none cursor-pointer"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors shadow-sm"
          >
            {saving ? 'Saving...' : 'Save Parameters'}
          </button>
        </div>
      </form>

      {/* 2. Enable Mobile Notifications Card */}
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Bell className="w-4 h-4 text-indigo-500" />
              Mobile & Desktop Push Notifications
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Receive native alerts before timetable study blocks and daily evening revision checks.
            </p>
          </div>
          <span
            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
              notifPerm === 'granted'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : notifPerm === 'denied'
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
            }`}
          >
            {notifPerm === 'granted'
              ? 'Enabled'
              : notifPerm === 'denied'
              ? 'Blocked'
              : 'Not Enabled'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Pre-Alert Before Study Slot (Minutes)
            </label>
            <input
              type="number"
              min="0"
              max="30"
              value={preAlertMins}
              onChange={(e) => setPreAlertMins(Number(e.target.value))}
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Daily Evening Habit Reminder
            </label>
            <input
              type="time"
              value={eveningReminder}
              onChange={(e) => setEveningReminder(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
            />
          </div>
        </div>

        {isIOSDevice() && (
          <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-800 dark:text-indigo-200 flex items-start gap-2">
            <Smartphone className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              On iPhone/iPad (iOS 16.4+), tap Share and choose <strong>Add to Home Screen</strong>, then open Tracker from your Home Screen to enable Web Push alerts.
            </span>
          </div>
        )}

        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            disabled={subscribingPush || !isPushSupported()}
            onClick={handleEnableNotifications}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {subscribingPush ? 'Activating...' : 'Enable Mobile Notifications'}
          </button>

          <button
            type="button"
            onClick={() =>
              showLocalSwNotification(
                'Tracker Test Notification',
                'Push alerts & native sound are working properly.',
                '/timer'
              )
            }
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Send Test Notification
          </button>
        </div>
      </div>

      {/* 2b. SMTP Email Notifications Card */}
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Mail className="w-4 h-4 text-indigo-500" />
              SMTP Email Notifications (Revisions & Daily Digest)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Receive email alerts for due/overdue 6-stage revisions, pending tasks, mistakes & formulas.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={emailPrefs.enabled}
              onChange={(e) => {
                const next = { ...emailPrefs, enabled: e.target.checked };
                setEmailPrefs(next);
                saveEmailPrefs(next, user?.id);
              }}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Auto Daily Email
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Recipient Email
            </label>
            <input
              type="email"
              value={emailPrefs.recipientEmail}
              onChange={(e) => {
                const next = { ...emailPrefs, recipientEmail: e.target.value };
                setEmailPrefs(next);
                saveEmailPrefs(next, user?.id);
              }}
              placeholder="you@gmail.com"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-5 text-xs text-slate-700 dark:text-slate-300">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={emailPrefs.includeRevisions}
                onChange={(e) => {
                  const next = { ...emailPrefs, includeRevisions: e.target.checked };
                  setEmailPrefs(next);
                  saveEmailPrefs(next, user?.id);
                }}
              />
              Revisions
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={emailPrefs.includeTasks}
                onChange={(e) => {
                  const next = { ...emailPrefs, includeTasks: e.target.checked };
                  setEmailPrefs(next);
                  saveEmailPrefs(next, user?.id);
                }}
              />
              Pending Tasks
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={emailPrefs.includeMistakesAndFormulas}
                onChange={(e) => {
                  const next = { ...emailPrefs, includeMistakesAndFormulas: e.target.checked };
                  setEmailPrefs(next);
                  saveEmailPrefs(next, user?.id);
                }}
              />
              Mistakes & Formulas
            </label>
          </div>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowCustomSmtp((v) => !v)}
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            {showCustomSmtp ? 'Hide Custom SMTP Settings' : 'Configure Custom SMTP (Optional — or use Vercel SMTP_* env vars)'}
          </button>

          {showCustomSmtp && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <input
                type="text"
                placeholder="SMTP Host (e.g. smtp.gmail.com)"
                value={emailPrefs.smtpHost || ''}
                onChange={(e) => {
                  const next = { ...emailPrefs, smtpHost: e.target.value };
                  setEmailPrefs(next);
                  saveEmailPrefs(next, user?.id);
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <input
                type="number"
                placeholder="Port (465 or 587)"
                value={emailPrefs.smtpPort || 465}
                onChange={(e) => {
                  const next = { ...emailPrefs, smtpPort: Number(e.target.value) };
                  setEmailPrefs(next);
                  saveEmailPrefs(next, user?.id);
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <input
                type="text"
                placeholder="SMTP User / Email"
                value={emailPrefs.smtpUser || ''}
                onChange={(e) => {
                  const next = { ...emailPrefs, smtpUser: e.target.value };
                  setEmailPrefs(next);
                  saveEmailPrefs(next, user?.id);
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <input
                type="password"
                placeholder="SMTP App Password"
                value={emailPrefs.smtpPass || ''}
                onChange={(e) => {
                  const next = { ...emailPrefs, smtpPass: e.target.value };
                  setEmailPrefs(next);
                  saveEmailPrefs(next, user?.id);
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            disabled={sendingEmail || !emailPrefs.recipientEmail.trim()}
            onClick={async () => {
              setSendingEmail(true);
              const digest = buildStudyDigestEmail({
                topics,
                subjects,
                tasks,
                mistakes,
                flashcards,
                prefs: emailPrefs,
              });
              const res = await sendSmtpEmail({
                to: emailPrefs.recipientEmail.trim(),
                subject: digest.subject,
                html: digest.html,
                text: digest.text,
                prefs: emailPrefs,
              });
              setSendingEmail(false);
              if (res.ok) {
                setEmailStatusMsg({
                  ok: true,
                  text: `Digest sent to ${emailPrefs.recipientEmail}. Check Inbox / Spam.`,
                });
                showToast({
                  type: 'success',
                  title: 'Digest Email Sent',
                  message: `Sent study & revision summary to ${emailPrefs.recipientEmail}.`,
                });
              } else {
                setEmailStatusMsg({
                  ok: false,
                  text: res.error || 'Could not send SMTP email.',
                });
                showToast({
                  type: 'error',
                  title: 'Email Failed',
                  message: res.error || 'Could not send SMTP email.',
                });
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {sendingEmail ? 'Sending...' : 'Send Digest Now'}
          </button>

          <button
            type="button"
            disabled={sendingEmail || !emailPrefs.recipientEmail.trim()}
            onClick={async () => {
              setSendingEmail(true);
              const res = await sendSmtpEmail({
                to: emailPrefs.recipientEmail.trim(),
                subject: 'GATE Tracker — SMTP Test Email',
                html: '<p>Your <strong>GATE Study Tracker</strong> SMTP email notifications are configured and working!</p>',
                text: 'Your GATE Study Tracker SMTP email notifications are configured and working!',
                prefs: emailPrefs,
              });
              setSendingEmail(false);
              if (res.ok) {
                setEmailStatusMsg({
                  ok: true,
                  text: `Test email delivered to ${emailPrefs.recipientEmail}. Check Inbox / Spam.`,
                });
                showToast({
                  type: 'success',
                  title: 'Test Email Sent',
                  message: `Delivered test email to ${emailPrefs.recipientEmail}.`,
                });
              } else {
                setEmailStatusMsg({
                  ok: false,
                  text: res.error || 'Could not send test email.',
                });
                showToast({
                  type: 'error',
                  title: 'Test Email Failed',
                  message: res.error || 'Could not send test email.',
                });
              }
            }}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            Send Test Email
          </button>
        </div>

        {emailStatusMsg && (
          <div
            className={`p-3 rounded-xl text-xs font-medium border ${
              emailStatusMsg.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
            }`}
          >
            {emailStatusMsg.text}
          </div>
        )}
      </div>

      {/* 2c. Focus Music & YouTube Playlist Link */}
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Music className="w-4 h-4 text-indigo-500" />
              Focus Music — YouTube Playlist Link
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Paste your YouTube Playlist URL or ID so the Music section automatically pulls your tracks.
            </p>
          </div>
          <Link
            to="/music"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-900/50 self-start sm:self-auto"
          >
            <Music className="w-3.5 h-3.5" />
            Open Music Player
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={ytPlaylistName}
            onChange={(e) => setYtPlaylistName(e.target.value)}
            placeholder="Name (e.g. Lo-Fi Focus)"
            className="sm:w-44 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <input
            type="text"
            value={ytPlaylistUrl}
            onChange={(e) => setYtPlaylistUrl(e.target.value)}
            placeholder="https://www.youtube.com/playlist?list=PL..."
            className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="button"
            disabled={!ytPlaylistUrl.trim()}
            onClick={async () => {
              await addPlaylist(ytPlaylistName, ytPlaylistUrl);
              setYtPlaylistName('');
              setYtPlaylistUrl('');
              showToast({
                type: 'success',
                title: 'Playlist Added',
                message: 'Your YouTube playlist is saved and ready in Focus Music.',
              });
            }}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold shrink-0"
          >
            Add Playlist
          </button>
        </div>

        {playlists.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {playlists.map((pl) => (
              <div
                key={pl.id}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              >
                <span className="font-semibold text-slate-800 dark:text-slate-100">{pl.name}</span>
                <button
                  type="button"
                  onClick={() => removePlaylist(pl.id)}
                  className="text-slate-400 hover:text-rose-500"
                  title="Remove playlist"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Manage & Reorder Habits */}
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Manage & Reorder Daily Routine Habits
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Use the arrows to organize the display order of your daily checklist.
          </p>
        </div>

        <div className="space-y-2">
          {habits.map((h, idx) => (
            <div
              key={h.id}
              className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                <span className="font-mono text-[10px] text-slate-400 w-4 tabular-nums">{idx + 1}.</span>
                <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{h.title}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                  {h.time_slot}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveHabit(idx, 'up')}
                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                  title="Move Up"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === habits.length - 1}
                  onClick={() => moveHabit(idx, 'down')}
                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                  title="Move Down"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setHabitToDelete({ id: h.id, title: h.title })}
                  className="p-1 rounded text-slate-400 hover:text-rose-500 transition-colors ml-1"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4. Data Ownership & Two-Way Backup */}
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Download className="w-4 h-4 text-emerald-500" />
            Data Ownership & Two-Way Backup
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Export or restore your entire preparation history, habit logs, timetable, and mistake notes anytime.
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json,.gz,.json.gz,application/gzip"
          onChange={handleFileSelect}
          className="hidden"
        />

        <DropZone
          accept="application/json,.json,.gz,.json.gz,application/gzip"
          onFiles={(files) => {
            if (files[0]) {
              void handleFileSelect({ target: { files } } as unknown as React.ChangeEvent<HTMLInputElement>);
            }
          }}
          className="rounded-xl p-1 -m-1 transition-all"
        >
        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={() => exportData('json')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 transition-colors shadow-2xs"
          >
            <Download className="w-4 h-4" />
            <span>Export JSON Backup</span>
          </button>

          <button
            type="button"
            onClick={() => exportData('json.gz')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-100 transition-colors shadow-2xs"
            title="Native gzip compression (~75% smaller)"
          >
            <Download className="w-4 h-4" />
            <span>Export Compressed (.json.gz)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 transition-colors shadow-2xs"
            title="Click or drag & drop .json / .json.gz backup file here"
          >
            <Upload className="w-4 h-4" />
            <span>Import / Drop JSON</span>
          </button>

          <button
            type="button"
            onClick={() => exportData('csv')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shadow-2xs"
          >
            <Download className="w-4 h-4" />
            <span>Export Topics CSV</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!flashcards || flashcards.length === 0) {
                showToast({ type: 'info', title: 'No Flashcards', message: 'Save highlights or summaries as flashcards first.' });
                return;
              }
              const sanitize = (s: string) => s.replace(/\t+/g, ' ').replace(/\r?\n/g, '<br>');
              const rows = flashcards.map((f) => `${sanitize(f.front_prompt)}\t${sanitize(f.back_answer)}`);
              const blob = new Blob([rows.join('\n')], { type: 'text/tab-separated-values;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `tracker_anki_deck_${new Date().toISOString().slice(0, 10)}.tsv`;
              a.click();
              URL.revokeObjectURL(url);
              showToast({ type: 'success', title: 'Anki Deck Exported', message: `${flashcards.length} cards ready to import into Anki.` });
            }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-purple-300 dark:border-purple-800 bg-purple-50/70 dark:bg-purple-950/30 text-purple-700 dark:text-purple-300 text-xs font-semibold hover:bg-purple-100 transition-colors shadow-2xs"
            title="Tab-separated file ready for Anki import"
          >
            <Download className="w-4 h-4" />
            <span>Export Anki (.tsv)</span>
          </button>

          <button
            type="button"
            disabled={resetting}
            onClick={() => setConfirmResetOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-300 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors shadow-2xs disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" />
            <span>{resetting ? 'Resetting...' : 'Reset All Data'}</span>
          </button>
        </div>
        </DropZone>
      </div>

      {/* 5. Supabase Auth & Cloud Status */}
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-5 sm:p-6 shadow-sm space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Database className="w-4 h-4 text-indigo-500" />
          Cloud Sync & Supabase Backend
        </h2>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Connection Status:</span>
            <span className="font-bold flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {isConfigured ? 'Supabase Connected' : 'Not Configured'}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Logged in as:</span>
            <span className="text-slate-600 dark:text-slate-400 font-mono">
              {user?.email || 'Not signed in'}
            </span>
          </div>

          {user?.id && (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
              <span className="font-semibold text-slate-700 dark:text-slate-300 shrink-0">User ID (UUID):</span>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                  {user.id}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(user.id);
                    showToast({ type: 'success', title: 'User ID Copied', message: 'Paste into the Chrome extension ⚙ Keys.' });
                  }}
                  className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold shrink-0"
                >
                  Copy
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Supabase Storage Remaining Meter */}
        {(() => {
          const quotaBytes = storagePlanGb * 1024 * 1024 * 1024;
          const usedBytes = storageStats?.usedBytes ?? 0;
          const remainingBytes = Math.max(0, quotaBytes - usedBytes);
          const pctUsed = Math.min(100, (usedBytes / quotaBytes) * 100);
          const formatQuota = (b: number) =>
            b >= 1024 * 1024 * 1024
              ? `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`
              : formatFileSize(b);
          return (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                  <HardDrive className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Supabase Storage Remaining</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={storagePlanGb}
                    onChange={(e) => {
                      const val = Number(e.target.value) === 100 ? 100 : 1;
                      setStoragePlanGb(val);
                      try {
                        localStorage.setItem('avdhut_supabase_plan_gb', String(val));
                      } catch {
                        // ignore
                      }
                    }}
                    className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold"
                  >
                    <option value={1}>Free Tier (1 GB)</option>
                    <option value={100}>Pro Plan (100 GB)</option>
                  </select>
                  <button
                    type="button"
                    onClick={refreshSupabaseStorage}
                    disabled={loadingStorageStats}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingStorageStats ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </div>

              <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    pctUsed > 85 ? 'bg-rose-500' : pctUsed > 60 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.max(pctUsed, usedBytes > 0 ? 2 : 0)}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-2 text-center pt-0.5">
                <div className="p-2 rounded-lg bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700">
                  <div className="text-[10px] text-slate-500">Used</div>
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    {formatFileSize(usedBytes)}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700">
                  <div className="text-[10px] text-slate-500">Remaining</div>
                  <div className="font-bold text-emerald-600 dark:text-emerald-400">
                    {formatQuota(remainingBytes)}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700">
                  <div className="text-[10px] text-slate-500">Cloud Files</div>
                  <div className="font-bold text-indigo-600 dark:text-indigo-400">
                    {storageStats?.fileCount ?? 0}
                  </div>
                </div>
              </div>
              <div className="text-[10px] text-slate-500 flex justify-between">
                <span>
                  Docs: {formatFileSize(storageStats?.docsBytes ?? 0)} • Formula Images:{' '}
                  {formatFileSize(storageStats?.formulaImagesBytes ?? 0)}
                </span>
                <span>{pctUsed.toFixed(2)}% of {storagePlanGb} GB used</span>
              </div>
            </div>
          );
        })()}

        {/* External Free Storage Connectors (No Credit Card) */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-slate-800 dark:text-slate-200">
                External Free Storage Connectors (No Credit Card)
              </div>
              <div className="text-[11px] text-slate-500">
                Offload screenshots & large PDFs to Cloudinary (25 GB) or Google Drive (15 GB).
              </div>
            </div>
            <select
              value={extStorageCfg.provider}
              onChange={(e) =>
                handleSaveExtStorage({
                  ...extStorageCfg,
                  provider: e.target.value as ExternalStorageProvider,
                })
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              <option value="supabase">Supabase Storage (1 GB)</option>
              <option value="cloudinary">Cloudinary (25 GB Free)</option>
              <option value="gdrive">Google Drive (15 GB Free)</option>
            </select>
          </div>

          {extStorageCfg.provider === 'cloudinary' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={extStorageCfg.cloudinaryCloudName}
                onChange={(e) =>
                  setExtStorageCfg({ ...extStorageCfg, cloudinaryCloudName: e.target.value })
                }
                placeholder="Cloudinary Cloud Name"
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <input
                type="text"
                value={extStorageCfg.cloudinaryUploadPreset}
                onChange={(e) =>
                  setExtStorageCfg({ ...extStorageCfg, cloudinaryUploadPreset: e.target.value })
                }
                placeholder="Unsigned Upload Preset"
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
          )}

          {extStorageCfg.provider === 'gdrive' && (
            <input
              type="text"
              value={extStorageCfg.gdriveWebhookUrl}
              onChange={(e) =>
                setExtStorageCfg({ ...extStorageCfg, gdriveWebhookUrl: e.target.value })
              }
              placeholder="Google Apps Script Web App URL (POST endpoint)"
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          )}

          {extStorageCfg.provider !== 'supabase' && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => handleSaveExtStorage(extStorageCfg)}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold"
              >
                Save Connector Config
              </button>
            </div>
          )}
        </div>

        {/* Firebase Realtime DB Load Balancer Status (Configured via .env only) */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs flex items-center justify-between gap-2">
          <div>
            <div className="font-bold text-slate-800 dark:text-slate-200">
              Firebase Realtime DB Load Balancer
            </div>
            <div className="text-[11px] text-slate-500">
              Configured privately via <code>VITE_FIREBASE_DATABASE_URL</code> in <code>.env</code> / Vercel Env.
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
              firebaseConfigured
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {firebaseConfigured ? 'Active (.env)' : 'Using Supabase Realtime'}
          </span>
        </div>

        {user && (
          <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-2 text-xs">
            <div className="font-bold text-indigo-700 dark:text-indigo-300">
              Approve QR Login on Another Device
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={pairCodeInput}
                onChange={(e) => setPairCodeInput(e.target.value)}
                placeholder="Paste Pair ID from Login QR (or scan QR)..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
              />
              <button
                type="button"
                disabled={approvingPair || !pairCodeInput.trim()}
                onClick={handleApproveQrLogin}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {approvingPair ? 'Approving...' : 'Approve Login'}
              </button>
            </div>
          </div>
        )}

        {/* Firebase Realtime DB Load Balancer Status (Configured via .env only) */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs flex items-center justify-between gap-2">
          <div>
            <div className="font-bold text-slate-800 dark:text-slate-200">
              Firebase Realtime DB Load Balancer
            </div>
            <div className="text-[11px] text-slate-500">
              Configured privately via <code>VITE_FIREBASE_DATABASE_URL</code> in <code>.env</code> / Vercel Env.
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
              firebaseConfigured
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {firebaseConfigured ? 'Active (.env)' : 'Using Supabase Realtime'}
          </span>
        </div>

        {user && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Signed-In Devices (Saved in Supabase DB)
                </div>
                <div className="text-[11px] text-slate-500">
                  See every device signed into your account and sign out any device remotely.
                </div>
              </div>
              <button
                onClick={signOut}
                className="px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors shrink-0"
              >
                Sign Out This Device
              </button>
            </div>

            {activeDevices.length > 0 && (
              <div className="space-y-2">
                {activeDevices.map((dev) => {
                  const isThis = dev.deviceId === currentDeviceId;
                  const DevIcon =
                    dev.kind === 'mobile' ? Smartphone : dev.kind === 'tablet' ? Tablet : Monitor;
                  return (
                    <div
                      key={dev.deviceId}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <DevIcon className="w-4 h-4 text-indigo-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                            <span className="truncate">{dev.name}</span>
                            {isThis && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                                This Device
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Last active: {new Date(dev.lastActiveAt).toLocaleString('en-IN')}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={async () => {
                          if (isThis) {
                            await revokeDeviceSession(user.id, dev.deviceId);
                            await signOut();
                          } else {
                            const updated = await revokeDeviceSession(user.id, dev.deviceId);
                            setActiveDevices(updated.devices);
                            showToast({
                              type: 'info',
                              title: 'Device Signed Out',
                              message: `${dev.name} will be signed out automatically.`,
                            });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-[11px] font-bold shrink-0"
                      >
                        <LogOut className="w-3 h-3" />
                        Sign Out
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        loading={resetting}
        onConfirm={async () => {
          setResetting(true);
          try {
            await resetAllData();
          } finally {
            setResetting(false);
          }
        }}
        title="Reset All Tracker Data"
        message="Are you sure you want to delete ALL your habits, tasks, GATE subjects, topics, revisions, mock tests, mistakes, and flashcards? This cannot be undone."
        confirmLabel="Reset All Data"
      />

      <ConfirmModal
        isOpen={Boolean(habitToDelete)}
        onClose={() => setHabitToDelete(null)}
        onConfirm={() => {
          if (habitToDelete) return deleteHabit(habitToDelete.id);
        }}
        title="Delete Habit"
        message={`Delete habit "${habitToDelete?.title}"?`}
        confirmLabel="Delete Habit"
      />

      <ConfirmModal
        isOpen={Boolean(pendingImport)}
        onClose={() => setPendingImport(null)}
        danger={false}
        onConfirm={async () => {
          if (pendingImport) await importBackupData(pendingImport);
        }}
        title="Restore JSON Backup"
        message={`Restore ${pendingImport?.topics?.length || 0} topics, ${pendingImport?.habits?.length || 0} habits, and ${pendingImport?.mockTests?.length || 0} mock tests? This will overwrite your current local snapshot.`}
        confirmLabel="Restore Backup"
      />
    </div>
  );
};
