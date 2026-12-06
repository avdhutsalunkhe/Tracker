import React, { useState, useEffect, useMemo } from 'react';
import {
  GitBranch,
  Trophy,
  Code2,
  RefreshCw,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

const DEV_HANDLES_KEY = 'avdhut_dev_handles_v1';

interface CfRatingPoint {
  contestName: string;
  newRating: number;
  dateLabel: string;
}

export const DevActivitySyncCard: React.FC = () => {
  const [ghHandle, setGhHandle] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(DEV_HANDLES_KEY);
      return raw ? JSON.parse(raw).github || '' : '';
    } catch {
      return '';
    }
  });
  const [cfHandle, setCfHandle] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(DEV_HANDLES_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed.codeforces || localStorage.getItem('avdhut_ai_cf_handle_v1') || 'tourist';
    } catch {
      return 'tourist';
    }
  });

  const [loading, setLoading] = useState(false);
  const [ghEventsCount, setGhEventsCount] = useState<number | null>(null);
  const [ghReposCount, setGhReposCount] = useState<number | null>(null);
  const [cfSolvedCount, setCfSolvedCount] = useState<number | null>(null);
  const [cfRatingHistory, setCfRatingHistory] = useState<CfRatingPoint[]>([]);
  const [error, setError] = useState('');

  const lcSolvedCount = useMemo(() => {
    try {
      const raw = localStorage.getItem('avdhut_ai_leetcode_solved_v1');
      if (!raw) return 0;
      const obj = JSON.parse(raw) as Record<string, boolean>;
      return Object.values(obj).filter(Boolean).length;
    } catch {
      return 0;
    }
  }, []);

  const syncAll = async () => {
    setLoading(true);
    setError('');
    try {
      localStorage.setItem(
        DEV_HANDLES_KEY,
        JSON.stringify({ github: ghHandle.trim(), codeforces: cfHandle.trim() })
      );

      if (ghHandle.trim()) {
        const [uResp, evResp] = await Promise.all([
          fetch(`https://api.github.com/users/${encodeURIComponent(ghHandle.trim())}`),
          fetch(`https://api.github.com/users/${encodeURIComponent(ghHandle.trim())}/events/public?per_page=30`),
        ]);
        if (uResp.ok) {
          const uData = await uResp.json();
          setGhReposCount(uData.public_repos ?? null);
        }
        if (evResp.ok) {
          const evData = await evResp.json();
          if (Array.isArray(evData)) setGhEventsCount(evData.length);
        }
      }

      if (cfHandle.trim()) {
        const [stResp, rtResp] = await Promise.all([
          fetch(
            `https://codeforces.com/api/user.status?handle=${encodeURIComponent(cfHandle.trim())}&from=1&count=200`
          ),
          fetch(
            `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(cfHandle.trim())}`
          ),
        ]);
        if (stResp.ok) {
          const stData = await stResp.json();
          if (stData.status === 'OK' && Array.isArray(stData.result)) {
            const ac = new Set<string>();
            stData.result.forEach((s: { verdict?: string; problem?: { contestId?: number; index?: string } }) => {
              if (s.verdict === 'OK' && s.problem) {
                ac.add(`${s.problem.contestId}-${s.problem.index}`);
              }
            });
            setCfSolvedCount(ac.size);
          }
        }
        if (rtResp.ok) {
          const rtData = await rtResp.json();
          if (rtData.status === 'OK' && Array.isArray(rtData.result)) {
            const pts: CfRatingPoint[] = rtData.result.slice(-15).map(
              (r: { contestName: string; newRating: number; ratingUpdateTimeSeconds: number }) => ({
                contestName: r.contestName,
                newRating: r.newRating,
                dateLabel: new Date(r.ratingUpdateTimeSeconds * 1000).toLocaleDateString('en-US', {
                  month: 'short',
                  year: '2-digit',
                }),
              })
            );
            setCfRatingHistory(pts);
          }
        }
      }
    } catch {
      setError('Could not sync one or more developer profiles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (cfHandle.trim() || ghHandle.trim()) {
      syncAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-indigo-500" />
            Developer &amp; Coding Activity Sync (GitHub + LeetCode + Codeforces)
          </h2>
          <p className="text-[11px] text-slate-500">
            Track your engineering consistency alongside your GATE study heatmap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={ghHandle}
            onChange={(e) => setGhHandle(e.target.value)}
            placeholder="GitHub username"
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs w-36"
          />
          <input
            type="text"
            value={cfHandle}
            onChange={(e) => setCfHandle(e.target.value)}
            placeholder="Codeforces handle"
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs w-36"
          />
          <button
            type="button"
            onClick={syncAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Sync
          </button>
        </div>
      </div>

      {error && <p className="text-xs text-rose-500">{error}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase text-slate-500">GitHub Recent Events</div>
            <div className="text-lg font-extrabold text-slate-900 dark:text-white">
              {ghEventsCount !== null ? `${ghEventsCount} events` : 'Enter handle'}
            </div>
            {ghReposCount !== null && (
              <div className="text-[10px] text-slate-500">{ghReposCount} public repos</div>
            )}
          </div>
          {ghHandle.trim() && (
            <a
              href={`https://github.com/${ghHandle.trim()}`}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-500"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase text-slate-500">LeetCode DSA Sheet</div>
            <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
              {lcSolvedCount} solved
            </div>
            <div className="text-[10px] text-slate-500">Synced from /ai DSA tab</div>
          </div>
          <Code2 className="w-5 h-5 text-emerald-500/70" />
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase text-slate-500">Codeforces Recent AC</div>
            <div className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400">
              {cfSolvedCount !== null ? `${cfSolvedCount} unique` : '—'}
            </div>
            <div className="text-[10px] text-slate-500">Last 200 submissions</div>
          </div>
          <Trophy className="w-5 h-5 text-indigo-500/70" />
        </div>
      </div>

      {cfRatingHistory.length > 1 && (
        <div className="h-44 w-full pt-2">
          <div className="text-[11px] font-bold text-slate-500 mb-1">
            Codeforces Rating Trajectory ({cfHandle})
          </div>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={cfRatingHistory}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
              <XAxis dataKey="dateLabel" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} domain={['auto', 'auto']} />
              <Tooltip />
              <Line
                type="monotone"
                dataKey="newRating"
                stroke="#6366f1"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
