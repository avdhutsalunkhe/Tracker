import React, { useState, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import {
  connectLiveVoiceTutor,
  connectLiveTranscriber,
  LiveTutorController,
} from '../../lib/geminiLive';
import {
  generateHighVolumeText,
  searchSemanticItems,
  prioritizeScheduleWithAI,
  SemanticIndexItem,
  StudyScheduleDecision,
  getGeminiApiKey,
} from '../../lib/geminiClient';
import { getRevisionStage } from '../../lib/constants';
import {
  Mic,
  MicOff,
  PhoneOff,
  Sparkles,
  FileText,
  Search,
  Send,
  Loader2,
  BrainCircuit,
  Radio,
  ListChecks,
  BookOpen,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';

type StudioTab = 'tutor' | 'transcriber' | 'rag' | 'planner';

export const GeminiLiveStudio: React.FC = () => {
  const { topics, subjects, tasks, mistakes, flashcards } = useData();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<StudioTab>('tutor');
  const hasKey = Boolean(getGeminiApiKey());

  // ── 1. Live Voice Tutor State ───────────────────────────────────────────────
  const [tutorModel, setTutorModel] = useState<'gemini-3.8-live' | 'gemini-3.8-live-extended-thinking'>('gemini-3.8-live');
  const [tutorTopic, setTutorTopic] = useState('GATE CS: Operating Systems (Deadlocks & Paging)');
  const [tutorStatus, setTutorStatus] = useState<'idle' | 'connecting' | 'connected' | 'closed' | 'error'>('idle');
  const [tutorMuted, setTutorMuted] = useState(false);
  const [tutorTextInput, setTutorTextInput] = useState('');
  const [tutorMessages, setTutorMessages] = useState<Array<{ role: 'user' | 'tutor'; text: string }>>([]);
  const tutorCtrlRef = useRef<LiveTutorController | null>(null);

  // ── 2. Live Transcriber State ───────────────────────────────────────────────
  const [transcribeMode, setTranscribeMode] = useState<'transcribe' | 'translate'>('transcribe');
  const [targetLang, setTargetLang] = useState('English');
  const [transcribeStatus, setTranscribeStatus] = useState<'idle' | 'connecting' | 'connected' | 'closed' | 'error'>('idle');
  const [transcriptText, setTranscriptText] = useState('');
  const [generatedNotesMd, setGeneratedNotesMd] = useState('');
  const [convertingNotes, setConvertingNotes] = useState(false);
  const transcriberCtrlRef = useRef<{ stop: () => void } | null>(null);

  // ── 3. Semantic Search / RAG State ──────────────────────────────────────────
  const [ragQuery, setRagQuery] = useState('');
  const [ragSearching, setRagSearching] = useState(false);
  const [ragProgress, setRagProgress] = useState<{ done: number; total: number } | null>(null);
  const [ragHits, setRagHits] = useState<Array<{ item: SemanticIndexItem; score: number }>>([]);
  const [ragAnswer, setRagAnswer] = useState('');

  // ── 4. Smart Priority Router State ──────────────────────────────────────────
  const [freeMinutes, setFreeMinutes] = useState(90);
  const [planning, setPlanning] = useState(false);
  const [planResult, setPlanResult] = useState<StudyScheduleDecision | null>(null);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);

  // Build local semantic corpus from topics, mistakes, flashcards
  const semanticCorpus = useMemo<SemanticIndexItem[]>(() => {
    const items: SemanticIndexItem[] = [];
    topics.slice(0, 60).forEach((t) => {
      const sub = subjectMap.get(t.subject_id) || 'GATE';
      items.push({
        id: `topic:${t.id}`,
        kind: 'topic',
        title: t.topic_name,
        subtitle: `${sub} · ${t.status}`,
        text: `${sub} topic ${t.topic_name}. Status: ${t.status}. Notes: ${t.notes || ''}`,
      });
    });
    mistakes.slice(0, 50).forEach((m) => {
      const sub = (m.subject_id && subjectMap.get(m.subject_id)) || 'Mistake';
      items.push({
        id: `mistake:${m.id}`,
        kind: 'mistake',
        title: `${m.category}: ${m.title.slice(0, 60)}`,
        subtitle: `${sub} · ${m.is_resolved ? 'Resolved' : 'Unresolved'}`,
        text: `${m.title}\nFix note: ${m.fix_note || ''}`,
      });
    });
    flashcards.slice(0, 50).forEach((f) => {
      items.push({
        id: `card:${f.id}`,
        kind: 'flashcard',
        title: f.front_prompt,
        subtitle: f.needs_review ? 'Needs Review' : 'Formula Vault',
        text: `${f.front_prompt}\n${f.back_answer}`,
      });
    });
    return items;
  }, [topics, mistakes, flashcards, subjectMap]);

  // ── Handlers: Live Voice Tutor ──────────────────────────────────────────────
  const startTutor = async () => {
    if (!hasKey) {
      showToast({ type: 'error', title: 'Gemini Key Missing', message: 'Add your Gemini API key in Settings first.' });
      return;
    }
    setTutorMessages([]);
    setTutorMuted(false);
    try {
      const ctrl = await connectLiveVoiceTutor({
        model: tutorModel,
        systemInstruction: `You are an encouraging, sharp GATE CS/DA oral tutor. Topic focus: ${tutorTopic}. Ask concise Socratic questions, listen to the student's explanation, point out subtle edge cases, and keep responses crisp and conversational.`,
        callbacks: {
          onStatus: (s, detail) => {
            setTutorStatus(s);
            if (s === 'error' && detail) {
              showToast({ type: 'error', title: 'Live Tutor Error', message: detail });
            }
          },
          onUserTranscript: (txt) => {
            setTutorMessages((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.role === 'user') {
                return [...prev.slice(0, -1), { role: 'user', text: `${last.text}${txt}` }];
              }
              return [...prev, { role: 'user', text: txt }];
            });
          },
          onTutorTranscript: (txt) => {
            setTutorMessages((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.role === 'tutor') {
                return [...prev.slice(0, -1), { role: 'tutor', text: `${last.text}${txt}` }];
              }
              return [...prev, { role: 'tutor', text: txt }];
            });
          },
        },
      });
      tutorCtrlRef.current = ctrl;
    } catch (err) {
      setTutorStatus('error');
      showToast({ type: 'error', title: 'Mic / Live API Failed', message: (err as Error).message });
    }
  };

  const stopTutor = () => {
    tutorCtrlRef.current?.disconnect();
    tutorCtrlRef.current = null;
    setTutorStatus('closed');
  };

  const sendTutorText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tutorTextInput.trim() || !tutorCtrlRef.current) return;
    const msg = tutorTextInput.trim();
    setTutorMessages((prev) => [...prev, { role: 'user', text: msg }]);
    tutorCtrlRef.current.sendText(msg);
    setTutorTextInput('');
  };

  // ── Handlers: Live Transcriber ──────────────────────────────────────────────
  const startTranscriber = async () => {
    if (!hasKey) {
      showToast({ type: 'error', title: 'Gemini Key Missing', message: 'Add your Gemini API key in Settings first.' });
      return;
    }
    try {
      const ctrl = await connectLiveTranscriber({
        model: transcribeMode === 'translate' ? 'gemini-3.5-live-translate-preview' : 'gemini-3.5-transcribe-live',
        targetLanguage: targetLang,
        onStatus: (s, detail) => {
          setTranscribeStatus(s);
          if (s === 'error' && detail) {
            showToast({ type: 'error', title: 'Transcriber Error', message: detail });
          }
        },
        onTranscriptChunk: (chunk) => {
          setTranscriptText((prev) => (prev ? `${prev} ${chunk}` : chunk));
        },
      });
      transcriberCtrlRef.current = ctrl;
    } catch (err) {
      setTranscribeStatus('error');
      showToast({ type: 'error', title: 'Transcriber Failed', message: (err as Error).message });
    }
  };

  const stopTranscriber = () => {
    transcriberCtrlRef.current?.stop();
    transcriberCtrlRef.current = null;
    setTranscribeStatus('closed');
  };

  const convertTranscriptToMd = async () => {
    if (!transcriptText.trim()) return;
    setConvertingNotes(true);
    try {
      const { text, model } = await generateHighVolumeText(
        'Convert this raw lecture transcript into clean, structured GATE CS/DA Markdown study notes with headings, bullet points, key formulas, and 3 quick self-check questions.',
        transcriptText
      );
      setGeneratedNotesMd(text);
      showToast({ type: 'success', title: 'Notes Generated', message: `Formatted using ${model}` });
    } catch (err) {
      showToast({ type: 'error', title: 'Note Conversion Failed', message: (err as Error).message });
    } finally {
      setConvertingNotes(false);
    }
  };

  // ── Handlers: Semantic Search (Embeddings + Gemma 4 RAG) ────────────────────
  const runSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ragQuery.trim() || semanticCorpus.length === 0) return;
    setRagSearching(true);
    setRagAnswer('');
    try {
      const hits = await searchSemanticItems(ragQuery, semanticCorpus, 6, (done, total) => {
        setRagProgress({ done, total });
      });
      setRagHits(hits);

      const contextText = hits
        .map((h, i) => `[${i + 1}] (${h.item.kind.toUpperCase()}) ${h.item.title}\n${h.item.text}`)
        .join('\n\n');

      const { text } = await generateHighVolumeText(
        'Answer the GATE student query concisely using ONLY the retrieved notes, mistakes, and flashcards below. Cite matching item numbers like [1], [2].',
        `Query: ${ragQuery}\n\nRetrieved Context:\n${contextText}`
      );
      setRagAnswer(text);
    } catch (err) {
      showToast({ type: 'error', title: 'Semantic Search Failed', message: (err as Error).message });
    } finally {
      setRagSearching(false);
      setRagProgress(null);
    }
  };

  // ── Handlers: Smart Priority Router ─────────────────────────────────────────
  const runPriorityRouter = async () => {
    setPlanning(true);
    try {
      const todayStr = new Date().toISOString().split('T')[0];
      const overdueRevisions = topics
        .filter((t) => t.next_revision_date && t.next_revision_date <= todayStr)
        .map((t) => ({
          name: t.topic_name,
          subject: subjectMap.get(t.subject_id) || 'General',
          stage: getRevisionStage(t.revision_count || 0).title,
        }));
      const pendingTasks = tasks
        .filter((t) => t.task_date === todayStr && !t.completed)
        .map((t) => ({ title: t.title, priority: t.priority }));
      const unresolvedMistakesCount = mistakes.filter((m) => !m.is_resolved).length;

      const decision = await prioritizeScheduleWithAI({
        overdueRevisions,
        pendingTasks,
        unresolvedMistakesCount,
        freeMinutes,
      });
      setPlanResult(decision);
    } catch (err) {
      showToast({ type: 'error', title: 'Priority Router Failed', message: (err as Error).message });
    } finally {
      setPlanning(false);
    }
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-500" />
            Gemini Live &amp; High-Quota AI Study Studio
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Unlimited Live Voice Tutor &amp; Transcriber · Embeddings RAG · Gemma 4 31B (14.4K RPD) · Smart Scheduler
          </p>
        </div>

        {!hasKey && (
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-bold"
          >
            <AlertCircle className="w-3.5 h-3.5" />
            Add Gemini Key in Settings
          </button>
        )}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl">
        {(
          [
            { id: 'tutor', label: 'Live Voice Tutor', icon: Mic },
            { id: 'transcriber', label: 'Lecture Transcriber', icon: Radio },
            { id: 'rag', label: 'Semantic Search (RAG)', icon: Search },
            { id: 'planner', label: 'Smart Priority Router', icon: ListChecks },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              tab === id
                ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* ─── TAB 1: LIVE VOICE GATE TUTOR ──────────────────────────────────── */}
      {tab === 'tutor' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                Live Model (Unlimited RPM/RPD)
              </label>
              <select
                value={tutorModel}
                onChange={(e) => setTutorModel(e.target.value as typeof tutorModel)}
                disabled={tutorStatus === 'connected' || tutorStatus === 'connecting'}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                <option value="gemini-3.8-live">Gemini 3.8 Live (Low Latency)</option>
                <option value="gemini-3.8-live-extended-thinking">Gemini 3.8 Live Extended Thinking</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                Topic / Mock Interview Focus
              </label>
              <input
                value={tutorTopic}
                onChange={(e) => setTutorTopic(e.target.value)}
                disabled={tutorStatus === 'connected'}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tutorStatus !== 'connected' ? (
              <button
                type="button"
                onClick={startTutor}
                disabled={tutorStatus === 'connecting'}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
              >
                {tutorStatus === 'connecting' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
                {tutorStatus === 'connecting' ? 'Connecting Live Audio...' : 'Start Voice Tutor'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const next = !tutorMuted;
                    setTutorMuted(next);
                    tutorCtrlRef.current?.toggleMute(next);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border ${
                    tutorMuted
                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 text-amber-700 dark:text-amber-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {tutorMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  {tutorMuted ? 'Mic Muted' : 'Mic Live'}
                </button>
                <button
                  type="button"
                  onClick={stopTutor}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  End Session
                </button>
              </>
            )}
          </div>

          {/* Live Transcript Feed */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-3 max-h-64 overflow-y-auto space-y-2">
            {tutorMessages.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                Start the voice session and speak into your mic — explain any GATE concept or ask a doubt aloud.
              </p>
            ) : (
              tutorMessages.map((m, i) => (
                <div
                  key={i}
                  className={`p-2.5 rounded-xl text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-indigo-600/10 text-indigo-900 dark:text-indigo-200 ml-6'
                      : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 mr-6 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <span className="font-bold uppercase text-[10px] opacity-70 mr-1.5">
                    {m.role === 'user' ? 'You' : 'GATE Tutor'}:
                  </span>
                  {m.text}
                </div>
              ))
            )}
          </div>

          {tutorStatus === 'connected' && (
            <form onSubmit={sendTutorText} className="flex gap-2">
              <input
                value={tutorTextInput}
                onChange={(e) => setTutorTextInput(e.target.value)}
                placeholder="Or type a formula/question into the live voice session..."
                className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            </form>
          )}
        </div>
      )}

      {/* ─── TAB 2: LIVE LECTURE TRANSCRIBER & AUTO-NOTES ───────────────────── */}
      {tab === 'transcriber' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={transcribeMode}
              onChange={(e) => setTranscribeMode(e.target.value as 'transcribe' | 'translate')}
              disabled={transcribeStatus === 'connected'}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
            >
              <option value="transcribe">Gemini 3.5 Transcribe Live</option>
              <option value="translate">Gemini 3.5 Live Translate</option>
            </select>

            {transcribeMode === 'translate' && (
              <input
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                placeholder="Target language (e.g. English)"
                className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs w-40"
              />
            )}

            {transcribeStatus !== 'connected' ? (
              <button
                type="button"
                onClick={startTranscriber}
                disabled={transcribeStatus === 'connecting'}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
              >
                {transcribeStatus === 'connecting' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Radio className="w-3.5 h-3.5" />
                )}
                Start Live Capture
              </button>
            ) : (
              <button
                type="button"
                onClick={stopTranscriber}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Stop Capture
              </button>
            )}

            <button
              type="button"
              onClick={convertTranscriptToMd}
              disabled={!transcriptText.trim() || convertingNotes}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold ml-auto"
            >
              {convertingNotes ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
              Convert to .md Notes (Gemma 4)
            </button>
          </div>

          <textarea
            value={transcriptText}
            onChange={(e) => setTranscriptText(e.target.value)}
            rows={5}
            placeholder="Live lecture transcript will stream here (or paste raw lecture text to convert into structured Markdown notes)..."
            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs leading-relaxed"
          />

          {generatedNotesMd && (
            <div className="space-y-2 p-3 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  Structured Markdown Notes Ready
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(generatedNotesMd).catch(() => {});
                    showToast({ type: 'success', title: 'Copied', message: 'Markdown notes copied — paste in MD Reader!' });
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <ExternalLink className="w-3 h-3" />
                  Copy &amp; Open MD Reader
                </button>
              </div>
              <pre className="text-[11px] font-mono whitespace-pre-wrap max-h-56 overflow-y-auto text-slate-700 dark:text-slate-300">
                {generatedNotesMd}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 3: SEMANTIC SEARCH (EMBEDDINGS + GEMMA 4 RAG) ──────────────── */}
      {tab === 'rag' && (
        <div className="space-y-4">
          <form onSubmit={runSemanticSearch} className="flex gap-2">
            <input
              value={ragQuery}
              onChange={(e) => setRagQuery(e.target.value)}
              placeholder="Ask by concept (e.g. 'thrashing prevention', 'pointer arithmetic traps', 'B+ tree split')..."
              className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <button
              type="submit"
              disabled={ragSearching || !ragQuery.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold"
            >
              {ragSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              {ragProgress ? `Indexing ${ragProgress.done}/${ragProgress.total}` : 'Semantic Search'}
            </button>
          </form>

          {ragAnswer && (
            <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-1.5">
              <div className="text-[11px] font-bold uppercase text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                <BrainCircuit className="w-3.5 h-3.5" />
                AI Answer (Embeddings + Gemma 4 31B)
              </div>
              <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {ragAnswer}
              </p>
            </div>
          )}

          {ragHits.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {ragHits.map(({ item, score }, idx) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">
                      [{idx + 1}] {item.kind}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      sim {(score * 100).toFixed(0)}%
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {item.title}
                  </div>
                  {item.subtitle && (
                    <div className="text-[10px] text-slate-500">{item.subtitle}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 4: SMART PRIORITY ROUTER ────────────────────────────────────── */}
      {tab === 'planner' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
              Free Study Window (mins):
              <input
                type="number"
                min={15}
                max={480}
                value={freeMinutes}
                onChange={(e) => setFreeMinutes(Math.max(15, Number(e.target.value)))}
                className="w-20 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold"
              />
            </label>
            <button
              type="button"
              onClick={runPriorityRouter}
              disabled={planning}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold"
            >
              {planning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5" />}
              {planning ? 'Prioritizing...' : 'Generate Optimal Study Order'}
            </button>
          </div>

          {planResult && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 font-medium">
                {planResult.summary}
              </div>
              <div className="space-y-2">
                {planResult.recommendedOrder.map((step, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {i + 1}. {step.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{step.reason}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">
                        {step.category}
                      </span>
                      <div className="text-[11px] font-mono text-slate-500 mt-1">
                        {step.suggestedMinutes}m
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
