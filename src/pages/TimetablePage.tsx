import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useTimer } from '../context/TimerContext';
import { useToast } from '../context/ToastContext';
import { TimetableBlock, TimetableCategory, TimetableDayType } from '../types';
import {
  detectFreeWindows,
  hasTimeOverlap,
  isBlockActiveOnDate,
  timeToMinutes,
} from '../utils/scheduleAllocator';
import { Modal } from '../components/common/Modal';
import { ConfirmModal } from '../components/common/ConfirmModal';
import { sendAutoPlannerEmail } from '../lib/emailNotifications';
import { useAuth } from '../context/AuthContext';
import {
  loadBookLibrary,
  loadBookLibraryFromIdb,
  syncBookLibraryFromCloud,
} from '../lib/bookLibrary';
import {
  getCachedStudyDocuments,
  fetchStudyDocuments,
  fetchStudyDocumentText,
} from '../lib/studyDocuments';
import { loadPyqBank, syncPyqBankFromCloud } from '../lib/pyqBank';
import {
  CbtQuestion,
  CbtSession,
  computeRecommendedMinutes,
  parseMdToCbtQuestions,
} from './CbtSetupPage';
import {
  CalendarClock,
  Plus,
  Sparkles,
  Play,
  Lock,
  Unlock,
  Check,
  Trash2,
  Edit2,
  Clock,
  Target,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

export const TimetablePage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    selectedDate,
    goToPrevDay,
    goToToday,
    goToNextDay,
    timetableBlocks,
    allottedSlots,
    subjects,
    topics,
    addTimetableBlock,
    updateTimetableBlock,
    deleteTimetableBlock,
    loadSampleRoutine,
    autoPlanDay,
    toggleSlotLock,
    toggleSlotCompleted,
    deleteAllottedSlot,
    updateSettings,
  } = useData();
  const { setSelectedSubjectId, setSelectedTopicId, startTimer } = useTimer();
  const { showToast } = useToast();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<TimetableBlock | null>(null);
  const [blockToDelete, setBlockToDelete] = useState<TimetableBlock | null>(null);

  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('12:00');
  const [dayType, setDayType] = useState<TimetableDayType>('All Days');
  const [category, setCategory] = useState<TimetableCategory>('Fixed');

  // Live current time in minutes for the timeline indicator
  const [nowMins, setNowMins] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  useEffect(() => {
    const id = setInterval(() => {
      const d = new Date();
      setNowMins(d.getHours() * 60 + d.getMinutes());
    }, 60000);
    return () => clearInterval(id);
  }, []);

  const subjectMap = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    subjects.forEach((s) => map.set(s.id, { name: s.name, color: s.color }));
    return map;
  }, [subjects]);

  const activeBlocks = useMemo(
    () =>
      timetableBlocks
        .filter((b) => isBlockActiveOnDate(b, selectedDate))
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [timetableBlocks, selectedDate]
  );

  const daySlots = useMemo(
    () =>
      allottedSlots
        .filter((s) => s.slot_date === selectedDate)
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [allottedSlots, selectedDate]
  );

  const freeWindows = useMemo(
    () => detectFreeWindows(timetableBlocks, selectedDate),
    [timetableBlocks, selectedDate]
  );

  const totalFreeHours = useMemo(() => {
    const mins = freeWindows.reduce((acc, w) => acc + w.durationMinutes, 0);
    return Math.round((mins / 60) * 10) / 10;
  }, [freeWindows]);

  // Unified sorted timeline items
  const timelineItems = useMemo(() => {
    type TimelineItem =
      | { kind: 'fixed'; start: string; end: string; block: TimetableBlock }
      | { kind: 'study'; start: string; end: string; slot: (typeof daySlots)[0] };

    const list: TimelineItem[] = [
      ...activeBlocks.map((b) => ({
        kind: 'fixed' as const,
        start: b.start_time,
        end: b.end_time,
        block: b,
      })),
      ...daySlots.map((s) => ({
        kind: 'study' as const,
        start: s.start_time,
        end: s.end_time,
        slot: s,
      })),
    ];
    return list.sort((a, b) => a.start.localeCompare(b.start));
  }, [activeBlocks, daySlots]);

  const openAddModal = () => {
    setEditingBlock(null);
    setTitle('');
    setStartTime('09:00');
    setEndTime('12:00');
    setDayType('All Days');
    setCategory('Fixed');
    setIsModalOpen(true);
  };

  const openEditModal = (block: TimetableBlock) => {
    setEditingBlock(block);
    setTitle(block.title);
    setStartTime(block.start_time);
    setEndTime(block.end_time);
    setDayType(block.day_type);
    setCategory(block.category);
    setIsModalOpen(true);
  };

  const handleSaveBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      showToast({
        type: 'error',
        title: 'Invalid Time Range',
        message: 'End time must be after start time.',
      });
      return;
    }

    const overlap = hasTimeOverlap(
      timetableBlocks,
      startTime,
      endTime,
      dayType,
      editingBlock?.id
    );
    if (overlap) {
      showToast({
        type: 'error',
        title: 'Time Overlap Detected',
        message: `Overlaps with "${overlap.title}" (${overlap.start_time}–${overlap.end_time}).`,
      });
      return;
    }

    if (editingBlock) {
      await updateTimetableBlock(editingBlock.id, {
        title: title.trim(),
        start_time: startTime,
        end_time: endTime,
        day_type: dayType,
        category,
      });
    } else {
      await addTimetableBlock({
        title: title.trim(),
        start_time: startTime,
        end_time: endTime,
        day_type: dayType,
        category,
      });
    }
    setIsModalOpen(false);
  };

  const handleStartSlotTimer = (slot: (typeof daySlots)[0]) => {
    setSelectedSubjectId(slot.subject_id || null);
    setSelectedTopicId(slot.topic_id || null);
    startTimer();
    navigate('/timer');
  };

  const handleOpenSlotLocation = async (slot: (typeof daySlots)[0]) => {
    const subj = subjects.find((s) => s.id === slot.subject_id);
    const topicObj = topics.find((t) => t.id === slot.topic_id);
    const cleanSlotTitle = slot.title
      .replace(/^(?:study|revise|revision|pyq|practice|solve|vault)\s*:\s*/i, '')
      .trim();
    const searchTarget = (topicObj?.topic_name || cleanSlotTitle || subj?.name || '').toLowerCase();
    const tokens: string[] = searchTarget.split(/[^a-z0-9]+/).filter((w: string) => w.length >= 3);
    const matchesText = (text: string) => {
      if (!searchTarget) return false;
      const low = text.toLowerCase();
      return low.includes(searchTarget) || (tokens.length > 0 && tokens.every((tk: string) => low.includes(tk)));
    };

    const userId = user?.id || '';
    let docs = userId ? getCachedStudyDocuments(userId) : [];
    if (docs.length === 0 && userId) {
      try {
        docs = await fetchStudyDocuments(userId);
      } catch {
        docs = [];
      }
    }

    const isPyqSlot = slot.slot_type === 'PYQ' || /\bpyq\b/i.test(slot.title);

    if (isPyqSlot) {
      // 1. Direct match in uploaded Practice / Test / DPP docs
      const qCategories = ['Practice Questions', 'Test Questions', 'DPP'];
      const qDoc =
        docs.find((d) => d.topic_id && d.topic_id === slot.topic_id && d.category === 'Practice Questions') ||
        docs.find((d) => d.topic_id && d.topic_id === slot.topic_id && qCategories.includes(d.category)) ||
        docs.find((d) => qCategories.includes(d.category) && matchesText(d.title));

      if (qDoc) {
        const isMd = ['md', 'markdown', 'txt'].includes(qDoc.file_type.toLowerCase());
        if (!isMd) {
          navigate('/viewer', {
            state: {
              storagePath: qDoc.storage_path,
              title: qDoc.title,
              fileType: qDoc.file_type,
            },
          });
          return;
        }
        try {
          const text = await fetchStudyDocumentText(qDoc.storage_path, qDoc.id);
          const cbtQs = parseMdToCbtQuestions(text);
          if (cbtQs.length > 0) {
            const session: CbtSession = {
              testTitle: qDoc.title,
              questions: cbtQs,
              totalMinutes: computeRecommendedMinutes(cbtQs),
            };
            navigate('/cbt/exam', { state: { session } });
            return;
          }
        } catch {
          // fall through to PYQ bank / Study Hub
        }
      }

      // 2. Direct match in PYQ Bank -> launch CBT question session directly
      let bank = loadPyqBank();
      if (bank.length === 0 && userId) {
        try {
          bank = await syncPyqBankFromCloud(userId);
        } catch {
          bank = [];
        }
      }
      const matchedPyqs = bank.filter((item) =>
        matchesText(`${item.topic} ${item.subject} ${item.sourceTitle || ''} ${item.question}`)
      );
      if (matchedPyqs.length > 0) {
        const questions: CbtQuestion[] = matchedPyqs.slice(0, 25).map((item, idx) => ({
          id: item.id || `pyq-${idx + 1}`,
          number: idx + 1,
          type: item.options && item.options.length >= 2 ? 'MCQ' : 'NAT',
          marks: 2,
          subject: item.subject || subj?.name,
          prompt: item.question,
          options: (item.options || []).map((opt, optIdx) => ({
            key: String.fromCharCode(65 + optIdx),
            text: opt.replace(/^\(?[A-D]\)[.:]?\s*|^[A-D][).]\s*/i, '').trim() || opt,
          })),
          correctAnswer: item.correctAnswer,
          explanation: item.explanation,
        }));
        const session: CbtSession = {
          testTitle: `${topicObj?.topic_name || cleanSlotTitle || 'PYQ'} Questions`,
          questions,
          totalMinutes: computeRecommendedMinutes(questions),
        };
        navigate('/cbt/exam', { state: { session } });
        return;
      }

      // Fallback: Study Hub Practice tab
      navigate('/notes', {
        state: {
          subjectId: slot.subject_id || undefined,
          topicId: slot.topic_id || undefined,
          initialTab: 'Practice',
        },
      });
      return;
    }

    // Notes / Topic / Revision / Vault slot -> open notes directly in BookReaderPage
    // 1. Check MD Library
    let books = loadBookLibrary();
    if (books.length === 0) {
      try {
        books = await loadBookLibraryFromIdb();
      } catch {
        books = [];
      }
    }
    if (books.length === 0 && userId) {
      try {
        books = await syncBookLibraryFromCloud(userId);
      } catch {
        books = [];
      }
    }
    const matchedBook = books.find((b) => matchesText(b.title));
    if (matchedBook) {
      navigate('/reader', {
        state: {
          title: matchedBook.title,
          subtitle: subj?.name || 'MD Library',
          markdown: matchedBook.markdown,
          storagePath: matchedBook.storagePath,
          fileType: 'md',
        },
      });
      return;
    }

    // 2. Check uploaded Study Documents (Notes)
    const noteDoc =
      docs.find((d) => d.topic_id && d.topic_id === slot.topic_id && d.category === 'Notes') ||
      docs.find((d) => d.category === 'Notes' && matchesText(d.title));
    if (noteDoc) {
      const isMd = ['md', 'markdown', 'txt'].includes(noteDoc.file_type.toLowerCase());
      if (isMd) {
        navigate('/reader', {
          state: {
            title: noteDoc.title,
            subtitle: subj?.name || 'Study Notes',
            storagePath: noteDoc.storage_path,
            fileType: noteDoc.file_type,
          },
        });
      } else {
        navigate('/viewer', {
          state: {
            storagePath: noteDoc.storage_path,
            title: noteDoc.title,
            fileType: noteDoc.file_type,
          },
        });
      }
      return;
    }

    // 3. Check inline chapter notes on the topic
    if (topicObj?.notes?.trim()) {
      navigate('/reader', {
        state: {
          title: topicObj.topic_name,
          subtitle: subj?.name || 'Chapter Notes',
          markdown: topicObj.notes,
          fileType: 'md',
        },
      });
      return;
    }

    // Fallback: Study Hub
    const initialTab =
      slot.slot_type === 'Revision'
        ? 'Revisions'
        : slot.slot_type === 'Vault'
        ? 'Formulas'
        : 'Notes';
    navigate('/notes', {
      state: {
        subjectId: slot.subject_id || undefined,
        topicId: slot.topic_id || undefined,
        initialTab,
        openFirstNote: slot.slot_type === 'Topic',
      },
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Daily Timetable & Auto Study Allocator
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Define fixed commitments and auto-fill free windows with prioritized GATE study blocks.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-darkCard text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Fixed Block</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              await autoPlanDay(selectedDate);
              const res = await sendAutoPlannerEmail({
                slotDate: selectedDate,
                slots: allottedSlots,
                defaultEmail: user?.email || '',
              });
              if (res.ok) {
                showToast({
                  type: 'success',
                  title: 'Auto-Plan Emailed',
                  message: `Sent ${selectedDate} schedule via SMTP`,
                });
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Auto-Plan My Day</span>
          </button>
        </div>
      </div>

      {/* Free Windows & Goal Sync Banner */}
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-600 dark:text-indigo-400">
            <Clock className="w-4 h-4" />
            <span className="tabular-nums">
              {freeWindows.length} Free Windows Detected ({totalFreeHours}h available on {selectedDate})
            </span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            {freeWindows.map((w, idx) => (
              <span
                key={idx}
                className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums"
              >
                {w.startTime}–{w.endTime} ({w.durationMinutes}m)
              </span>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={loadSampleRoutine}
            className="px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 text-xs font-semibold hover:bg-indigo-100 transition-colors"
          >
            Load Working Routine (Mon–Sat)
          </button>
          <button
            type="button"
            onClick={() => updateSettings({ daily_study_goal_hours: Math.min(16, Math.max(1, totalFreeHours)) })}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 tabular-nums"
          >
            <Target className="w-3.5 h-3.5 text-emerald-500" />
            <span>Sync {totalFreeHours}h as Study Goal</span>
          </button>
        </div>
      </div>

      {/* Vertical Daily Timeline */}
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Visual Timeline ({selectedDate} · {new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' })})
            </h2>
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px] font-semibold">
              <button
                type="button"
                onClick={goToPrevDay}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Previous day"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={goToToday}
                className="px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800 border-x border-slate-200 dark:border-slate-700"
              >
                Today
              </button>
              <button
                type="button"
                onClick={goToNextDay}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Next day"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <span className="text-[11px] text-slate-400 tabular-nums">
            Now: {String(Math.floor(nowMins / 60)).padStart(2, '0')}:{String(nowMins % 60).padStart(2, '0')}
          </span>
        </div>

        {timelineItems.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400 space-y-3">
            <p>No fixed blocks or study slots scheduled yet.</p>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={loadSampleRoutine}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50"
              >
                Load Working Routine (Mon–Sat)
              </button>
              <button
                type="button"
                onClick={() => autoPlanDay(selectedDate)}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
              >
                Auto-Plan My Day
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {timelineItems.map((item) => {
              const startM = timeToMinutes(item.start);
              const endM = timeToMinutes(item.end);
              const isCurrent = nowMins >= startM && nowMins < endM;

              if (item.kind === 'fixed') {
                const b = item.block;
                return (
                  <div
                    key={`fixed-${b.id}`}
                    className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-all ${
                      isCurrent
                        ? 'border-amber-400 bg-amber-50/40 dark:bg-amber-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {b.start_time} – {b.end_time}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {b.title}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {b.category} · {b.day_type}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 self-end sm:self-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(b)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        title="Edit Block"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setBlockToDelete(b)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                        title="Delete Block"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              }

              const s = item.slot;
              const subj = s.subject_id ? subjectMap.get(s.subject_id) : null;

              return (
                <div
                  key={`slot-${s.id}`}
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
                    s.completed
                      ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-500/30 opacity-85'
                      : isCurrent
                      ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-500 ring-1 ring-indigo-500'
                      : 'bg-white dark:bg-darkCard border-indigo-200/70 dark:border-indigo-900/50'
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleSlotCompleted(s.id)}
                      className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 mt-0.5 sm:mt-0 transition-colors ${
                        s.completed
                          ? 'bg-emerald-500 text-white'
                          : 'border-2 border-indigo-300 dark:border-indigo-600 hover:border-indigo-500'
                      }`}
                      title="Mark slot completed"
                    >
                      {s.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </button>

                    <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 tabular-nums shrink-0">
                      {s.start_time} – {s.end_time}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleOpenSlotLocation(s)}
                      title="Open chapter / notes in Study Hub"
                      className="min-w-0 text-left group/link"
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-xs sm:text-sm font-bold group-hover/link:text-indigo-600 dark:group-hover/link:text-indigo-400 transition-colors ${
                            s.completed
                              ? 'line-through text-slate-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {s.title}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                          {s.slot_type}
                        </span>
                        {subj && (
                          <span
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
                            style={{ backgroundColor: `${subj.color}18`, color: subj.color }}
                          >
                            {subj.name}
                          </span>
                        )}
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleSlotLock(s.id)}
                      className={`p-1.5 rounded-lg border text-xs transition-colors ${
                        s.is_locked
                          ? 'border-amber-400 text-amber-600 dark:text-amber-400 bg-amber-500/10'
                          : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-700'
                      }`}
                      title={s.is_locked ? 'Unlock slot (allows re-plan)' : 'Lock slot'}
                    >
                      {s.is_locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleStartSlotTimer(s)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold shadow-2xs"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Start Timer</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteAllottedSlot(s.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                      title="Remove slot"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add/Edit Fixed Block Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingBlock ? 'Edit Fixed Block' : 'Add Fixed Routine Block'}
        subtitle="Fixed commitments (college, work, meals, sleep) are preserved when auto-planning."
      >
        <form onSubmit={handleSaveBlock} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Block Title
            </label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. College Lectures, Lunch Break, Gym"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Start Time
              </label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                End Time
              </label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Day Type
              </label>
              <select
                value={dayType}
                onChange={(e) => setDayType(e.target.value as TimetableDayType)}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
              >
                <option value="All Days">All Days</option>
                <option value="Mon-Sat">Mon–Sat (Working Days)</option>
                <option value="Sunday">Sunday</option>
                <option value="Weekdays">Mon–Fri (Weekdays)</option>
                <option value="Weekends">Sat–Sun (Weekends)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TimetableCategory)}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
              >
                <option value="Fixed">Fixed</option>
                <option value="Rest">Rest</option>
                <option value="Commute">Commute</option>
                <option value="Personal">Personal</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm"
            >
              {editingBlock ? 'Save Changes' : 'Add Block'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(blockToDelete)}
        onClose={() => setBlockToDelete(null)}
        onConfirm={() => {
          if (blockToDelete) return deleteTimetableBlock(blockToDelete.id);
        }}
        title="Delete Routine Block"
        message={`Delete "${blockToDelete?.title}" (${blockToDelete?.start_time}–${blockToDelete?.end_time})?`}
        confirmLabel="Delete Block"
      />
    </div>
  );
};
