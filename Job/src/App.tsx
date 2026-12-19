import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';

interface JobItem {
  id: string;
  company: string;
  role: string;
  channel: string;
  batch?: string;
  ctc?: string;
  location?: string;
  applyLink?: string;
  matchScore: number;
  eligible: boolean;
  summary: string;
  matchedSkills?: string[];
  missingSkills?: string[];
  collectedAt?: string;
}

interface QuotaInfo {
  date: string;
  used: number;
  limit: number;
  remaining: number;
}

export default function App() {
  const [quota, setQuota] = useState<QuotaInfo>({ date: '', used: 0, limit: 6, remaining: 6 });
  const [channels, setChannels] = useState<string[]>([
    'Latest Off-Campus Jobs',
    'KN Academy Campus JOBS',
    'Last Moment Tuitions',
  ]);
  const [newChannel, setNewChannel] = useState('');
  const [hasGeminiKey, setHasGeminiKey] = useState(false);

  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [resumeMd, setResumeMd] = useState('');
  const [resumeSaved, setResumeSaved] = useState(false);
  const [showResumePanel, setShowResumePanel] = useState(false);

  const [pasteText, setPasteText] = useState('');
  const [syncingWa, setSyncingWa] = useState(false);
  const [analyzingPaste, setAnalyzingPaste] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [search, setSearch] = useState('');
  const [onlyEligible, setOnlyEligible] = useState(false);
  const [minScore, setMinScore] = useState(0);
  const resumeFileRef = useRef<HTMLInputElement | null>(null);

  const loadAll = async () => {
    try {
      const [stRes, jobRes, resRes] = await Promise.all([
        fetch('/api/status'),
        fetch('/api/jobs'),
        fetch('/api/resume'),
      ]);
      if (stRes.ok) {
        const st = await stRes.json();
        setQuota(st.quota);
        if (Array.isArray(st.channels) && st.channels.length) setChannels(st.channels);
        setHasGeminiKey(Boolean(st.hasGeminiKey));
      }
      if (jobRes.ok) {
        const j = await jobRes.json();
        setJobs(j.jobs || []);
      }
      if (resRes.ok) {
        const r = await resRes.json();
        setResumeMd(r.markdown || '');
      }
    } catch {
      setErrorMsg('Start the backend server (npm run dev) to connect.');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveResume = async (md = resumeMd) => {
    setErrorMsg('');
    const res = await fetch('/api/resume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markdown: md }),
    });
    if (res.ok) {
      setResumeSaved(true);
      setTimeout(() => setResumeSaved(false), 1800);
    }
  };

  const handleCollectWhatsApp = async () => {
    setErrorMsg('');
    setSyncingWa(true);
    try {
      const res = await fetch('/api/collect-whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channels }),
      });
      const data = await res.json();
      if (data.quota) setQuota(data.quota);
      if (!res.ok) {
        setErrorMsg(data.error || 'WhatsApp sync failed');
      } else {
        setJobs(data.jobs || []);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not reach backend');
    } finally {
      setSyncingWa(false);
    }
  };

  const handleAnalyzePaste = async () => {
    if (!pasteText.trim()) return;
    setErrorMsg('');
    setAnalyzingPaste(true);
    try {
      const res = await fetch('/api/analyze-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: pasteText, channel: 'Manual Channel Paste' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'AI analysis failed');
      } else {
        setJobs(data.jobs || []);
        setPasteText('');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not reach backend');
    } finally {
      setAnalyzingPaste(false);
    }
  };

  const handleDeleteJob = async (id: string) => {
    const res = await fetch(`/api/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      const data = await res.json();
      setJobs(data.jobs || []);
    }
  };

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs
      .filter((j) => {
        if (onlyEligible && !j.eligible) return false;
        if ((j.matchScore || 0) < minScore) return false;
        if (q) {
          const hay = `${j.company} ${j.role} ${j.summary} ${j.channel} ${(j.matchedSkills || []).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));
  }, [jobs, search, onlyEligible, minScore]);

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      {/* Header (No Login Required) */}
      <header className="rounded-2xl bg-[#111827] border border-slate-800 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/20">
            <Briefcase className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-black tracking-tight">WhatsApp Channels Job Matcher</h1>
            <p className="text-xs text-slate-400">
              AI-summarized jobs matched against your <code className="text-emerald-300">resume.md</code> · No Login Required
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold tabular-nums ${
              quota.remaining > 0
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            WhatsApp Daily Quota: {quota.used} / {quota.limit}
          </span>

          <span
            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold ${
              hasGeminiKey
                ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}
          >
            Gemini .env: {hasGeminiKey ? 'Ready' : 'Missing Key'}
          </span>

          <button
            onClick={() => setShowResumePanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 hover:border-indigo-500 text-xs font-bold"
          >
            <FileText className="w-3.5 h-3.5 text-indigo-400" />
            resume.md
          </button>

          <button
            disabled={syncingWa || quota.remaining <= 0}
            onClick={handleCollectWhatsApp}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-extrabold shadow-md"
          >
            {syncingWa ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            {syncingWa ? 'Collecting...' : `Sync WhatsApp (${quota.remaining} left)`}
          </button>
        </div>
      </header>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs font-semibold text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Resume .md Editor / Upload Drawer */}
      {showResumePanel && (
        <div className="rounded-2xl bg-[#111827] border border-indigo-500/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-indigo-300 uppercase tracking-wider">
              Your Resume (resume.md)
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => resumeFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 hover:border-indigo-400 text-xs font-bold"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload .md
              </button>
              <input
                ref={resumeFileRef}
                type="file"
                accept=".md,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    const txt = String(reader.result || '');
                    setResumeMd(txt);
                    handleSaveResume(txt);
                  };
                  reader.readAsText(f);
                  e.target.value = '';
                }}
              />
              <button
                onClick={() => handleSaveResume()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-extrabold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {resumeSaved ? 'Saved!' : 'Save resume.md'}
              </button>
            </div>
          </div>
          <textarea
            rows={8}
            value={resumeMd}
            onChange={(e) => setResumeMd(e.target.value)}
            className="w-full p-3 rounded-xl bg-[#090d16] border border-slate-800 font-mono text-xs leading-relaxed focus:outline-none focus:border-indigo-500"
          />
        </div>
      )}

      {/* WhatsApp Channels + Manual Paste Analyzer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-3">
          <div className="text-xs font-extrabold text-slate-300 flex items-center gap-1.5">
            <MessageSquare className="w-4 h-4 text-emerald-400" />
            Monitored WhatsApp Channels
          </div>
          <div className="flex flex-wrap gap-1.5">
            {channels.map((ch) => (
              <span
                key={ch}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 text-xs font-semibold"
              >
                {ch}
                <button
                  onClick={() => setChannels((prev) => prev.filter((x) => x !== ch))}
                  className="text-slate-400 hover:text-rose-400"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={newChannel}
              onChange={(e) => setNewChannel(e.target.value)}
              placeholder="Add channel name..."
              className="flex-1 px-3 py-1.5 rounded-xl bg-[#090d16] border border-slate-800 text-xs"
            />
            <button
              onClick={() => {
                if (!newChannel.trim()) return;
                setChannels((prev) => [...prev, newChannel.trim()]);
                setNewChannel('');
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-300 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-400" />
              Paste Channel Job Posts (Uses 0 WhatsApp Quota)
            </span>
            <button
              disabled={analyzingPaste || !pasteText.trim()}
              onClick={handleAnalyzePaste}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-xs font-extrabold flex items-center gap-1.5"
            >
              {analyzingPaste ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Match with Resume
            </button>
          </div>
          <textarea
            rows={3}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="Paste one or more job messages from WhatsApp Channels here..."
            className="w-full p-2.5 rounded-xl bg-[#090d16] border border-slate-800 text-xs focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company, role, skill, or channel..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#111827] border border-slate-800 text-xs"
          />
        </div>

        <label className="flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={onlyEligible}
            onChange={(e) => setOnlyEligible(e.target.checked)}
          />
          Eligible Only
        </label>

        <select
          value={minScore}
          onChange={(e) => setMinScore(Number(e.target.value))}
          className="px-3 py-2 rounded-xl bg-[#111827] border border-slate-800 text-xs font-bold"
        >
          <option value={0}>All Match Scores</option>
          <option value={60}>60%+ Match</option>
          <option value={80}>80%+ Top Match</option>
        </select>
      </div>

      {/* Matched Jobs Feed */}
      {filteredJobs.length === 0 ? (
        <div className="p-12 rounded-2xl bg-[#111827] border border-slate-800 text-center text-xs text-slate-400">
          No jobs collected yet. Click <strong>Sync WhatsApp</strong> or paste channel messages above.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredJobs.map((job) => (
            <div
              key={job.id}
              className="p-4 rounded-2xl bg-[#111827] border border-slate-800 hover:border-indigo-500/40 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-black text-white">{job.company}</span>
                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                        job.matchScore >= 75
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : job.matchScore >= 50
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      {job.matchScore}% Match
                    </span>
                    {job.eligible && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300">
                        Eligible
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-bold text-indigo-300 mt-0.5">{job.role}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {[job.channel, job.batch, job.ctc, job.location].filter(Boolean).join(' · ')}
                  </div>
                </div>

                <button
                  onClick={() => handleDeleteJob(job.id)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400"
                  title="Remove"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="text-xs text-slate-200 leading-relaxed">{job.summary}</p>

              <div className="flex flex-wrap gap-1.5">
                {(job.matchedSkills || []).map((s) => (
                  <span key={s} className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                    ✓ {s}
                  </span>
                ))}
                {(job.missingSkills || []).map((s) => (
                  <span key={s} className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                    Gap: {s}
                  </span>
                ))}
              </div>

              {job.applyLink && (
                <a
                  href={job.applyLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Apply Now
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
