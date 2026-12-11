import React, { useEffect, useState, useCallback } from 'react';
import { Bot, Play, Save, Mail, Clock, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { apiUrl } from '../../lib/apiBase';

interface AutomationConfig {
  email: string;
  enableAlerts: boolean;
  enablePremarket: boolean;
  enableEodSummary: boolean;
  updatedAt?: string;
}

interface AutomationLog {
  _id?: string;
  task: string;
  triggeredCount: number;
  triggeredAlerts?: string[];
  watchlistCount: number;
  paperOrdersCount: number;
  emailSent: boolean;
  emailNote: string;
  createdAt: string;
}

export const AutomationHubCard: React.FC = () => {
  const [config, setConfig] = useState<AutomationConfig>({
    email: '',
    enableAlerts: true,
    enablePremarket: true,
    enableEodSummary: true,
  });
  const [logs, setLogs] = useState<AutomationLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch(apiUrl('/api/auto-runner?mode=status'), { cache: 'no-store' });
      const data = await resp.json().catch(() => null);
      if (resp.ok && data?.ok) {
        if (data.config) {
          setConfig({
            email: data.config.email || '',
            enableAlerts: data.config.enableAlerts !== false,
            enablePremarket: data.config.enablePremarket !== false,
            enableEodSummary: data.config.enableEodSummary !== false,
            updatedAt: data.config.updatedAt,
          });
        }
        if (Array.isArray(data.logs)) setLogs(data.logs);
      }
    } catch {
      // ignore if offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg('');
    try {
      const resp = await fetch(apiUrl('/api/auto-runner'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.ok) throw new Error(data?.error || 'Failed to save config');
      setStatusMsg('Automation settings saved to MongoDB.');
    } catch (err: any) {
      setStatusMsg(err?.message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunNow = async () => {
    setRunning(true);
    setStatusMsg('');
    try {
      const resp = await fetch(apiUrl('/api/auto-runner?task=all'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task: 'all' }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.ok) throw new Error(data?.error || 'Run failed');
      setStatusMsg(
        `Run complete: ${data.log.triggeredCount} alerts triggered · Email ${
          data.log.emailSent ? 'sent' : `skipped (${data.log.emailNote})`
        }`
      );
      await loadStatus();
    } catch (err: any) {
      setStatusMsg(err?.message || 'Automation run failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900/60 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Hands-Free Background Automation (24/7 Cloud Cron)
            </h3>
            <p className="text-[11px] text-slate-500">
              Runs automatically at 08:55 AM IST (Pre-Market) &amp; 15:35 PM IST (EOD + Alerts) even when this tab is closed.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-100 disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Rules
          </button>
          <button
            type="button"
            onClick={handleRunNow}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-60"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            Run Now
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        <div className="md:col-span-5 relative">
          <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="email"
            value={config.email}
            onChange={(e) => setConfig((c) => ({ ...c, email: e.target.value }))}
            placeholder="Automation digest email (defaults to SMTP_USER)"
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="md:col-span-7 flex flex-wrap items-center gap-3 text-xs font-semibold">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enableAlerts}
              onChange={(e) => setConfig((c) => ({ ...c, enableAlerts: e.target.checked }))}
              className="rounded accent-indigo-600"
            />
            Background Price Alerts
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enablePremarket}
              onChange={(e) => setConfig((c) => ({ ...c, enablePremarket: e.target.checked }))}
              className="rounded accent-indigo-600"
            />
            08:55 AM Pre-Market Brief
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enableEodSummary}
              onChange={(e) => setConfig((c) => ({ ...c, enableEodSummary: e.target.checked }))}
              className="rounded accent-indigo-600"
            />
            15:35 PM EOD P&amp;L Digest
          </label>
        </div>
      </div>

      {statusMsg && (
        <div className="text-xs font-semibold px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
          {statusMsg}
        </div>
      )}

      {/* Recent Execution Logs */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5" />
          Recent Background Runs ({logs.length}) {loading && <Loader2 className="w-3 h-3 animate-spin" />}
        </div>
        {logs.length === 0 ? (
          <div className="text-xs text-slate-500 py-2">
            No background runs recorded yet. Click <b>Run Now</b> to test immediately.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {logs.slice(0, 6).map((l, i) => (
              <div
                key={l._id || i}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] space-y-1"
              >
                <div className="flex items-center justify-between font-bold">
                  <span className="uppercase text-indigo-600 dark:text-indigo-400">{l.task}</span>
                  <span className="text-slate-400 font-normal">
                    {new Date(l.createdAt).toLocaleString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      day: '2-digit',
                      month: 'short',
                    })}
                  </span>
                </div>
                <div className="text-slate-600 dark:text-slate-300">
                  Alerts hit: <b>{l.triggeredCount}</b> · Watchlist: <b>{l.watchlistCount}</b> · Orders:{' '}
                  <b>{l.paperOrdersCount}</b>
                </div>
                <div className="flex items-center gap-1 text-[10px]">
                  {l.emailSent ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                      <CheckCircle2 className="w-3 h-3" /> Email sent
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-600 font-semibold truncate">
                      <AlertTriangle className="w-3 h-3 shrink-0" /> {l.emailNote}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
