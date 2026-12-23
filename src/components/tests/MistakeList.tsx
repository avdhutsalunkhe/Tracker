import React, { useState, useMemo } from 'react';
import { useData } from '../../context/DataContext';
import { MistakeCategory, MistakeLog } from '../../types';
import { AddMistakeModal } from './AddMistakeModal';
import { MathText } from '../common/MathText';
import { ConfirmModal } from '../common/ConfirmModal';
import { Modal } from '../common/Modal';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit2,
  Plus,
  Trash2,
} from 'lucide-react';

export const MistakeList: React.FC = () => {
  const { mistakes, subjects, topics, mockTests, updateMistake, toggleMistakeResolved, deleteMistake } = useData();

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingMistake, setEditingMistake] = useState<MistakeLog | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<MistakeCategory>('Conceptual Gap');
  const [editSubjectId, setEditSubjectId] = useState('');
  const [editFixNote, setEditFixNote] = useState('');
  const [mistakeToDelete, setMistakeToDelete] = useState<MistakeLog | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<'All' | MistakeCategory>('All');
  const [topicFilter, setTopicFilter] = useState<string>('All');
  const [showOnlyUnresolved, setShowOnlyUnresolved] = useState(false);
  const [collapsedTopics, setCollapsedTopics] = useState<Record<string, boolean>>({});

  const openEditModal = (m: MistakeLog) => {
    setEditingMistake(m);
    setEditTitle(m.title);
    setEditCategory(m.category);
    setEditSubjectId(m.subject_id || '');
    setEditFixNote(m.fix_note || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMistake || !editTitle.trim()) return;
    await updateMistake(editingMistake.id, {
      title: editTitle.trim(),
      category: editCategory,
      subject_id: editSubjectId || null,
      fix_note: editFixNote.trim() || null,
    });
    setEditingMistake(null);
  };

  const subjectMap = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    subjects.forEach((s) => map.set(s.id, { name: s.name, color: s.color }));
    return map;
  }, [subjects]);

  const testMap = useMemo(() => {
    const map = new Map<string, string>();
    mockTests.forEach((t) => map.set(t.id, t.title));
    return map;
  }, [mockTests]);

  const categories: Array<'All' | MistakeCategory> = [
    'All',
    'Conceptual Gap',
    'Silly / Calculation',
    'Formula Forgotten',
    'Time Pressure',
  ];

  const resolveTopicLabel = (m: typeof mistakes[number]): string => {
    const tagMatch = m.title.match(/^\[([^\]]+)\]/);
    if (tagMatch?.[1]) return tagMatch[1].trim();
    const hay = `${m.title} ${m.fix_note || ''}`.toLowerCase();
    const candidateTopics = m.subject_id
      ? topics.filter((t) => t.subject_id === m.subject_id)
      : topics;
    const matched = candidateTopics.find(
      (t) => t.topic_name.length >= 3 && hay.includes(t.topic_name.toLowerCase())
    );
    if (matched) return matched.topic_name;
    if (m.subject_id && subjectMap.has(m.subject_id)) {
      return subjectMap.get(m.subject_id)!.name;
    }
    return 'General / Uncategorized';
  };

  const topicGroups = useMemo(() => {
    const base = mistakes.filter((m) => {
      if (categoryFilter !== 'All' && m.category !== categoryFilter) return false;
      if (showOnlyUnresolved && m.is_resolved) return false;
      return true;
    });
    const map = new Map<string, typeof mistakes>();
    for (const m of base) {
      const label = resolveTopicLabel(m);
      if (topicFilter !== 'All' && label !== topicFilter) continue;
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(m);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [mistakes, topics, subjectMap, categoryFilter, topicFilter, showOnlyUnresolved]);

  const allTopicLabels = useMemo(() => {
    const set = new Set<string>();
    mistakes.forEach((m) => set.add(resolveTopicLabel(m)));
    return Array.from(set).sort();
  }, [mistakes, topics, subjectMap]);

  const unresolvedCount = mistakes.filter((m) => !m.is_resolved).length;

  const getCategoryBadge = (cat: MistakeCategory) => {
    switch (cat) {
      case 'Conceptual Gap':
        return 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30';
      case 'Silly / Calculation':
        return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30';
      case 'Formula Forgotten':
        return 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30';
      case 'Time Pressure':
        return 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/30';
    }
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 shadow-sm space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              Mistake Notebook &amp; Error Log (Topic-Wise)
            </h3>
            {unresolvedCount > 0 && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                {unresolvedCount} Unresolved
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Fix root causes topic-by-topic and review high-yield rules to remember.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddModalOpen(true)}
          className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs flex items-center gap-1.5 transition-colors self-end sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Mistake</span>
        </button>
      </div>

      {/* Filter Tabs and Toggle */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
        {/* Category Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-1 sm:pb-0">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => setCategoryFilter(c)}
              className={`px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap transition-colors ${categoryFilter === c
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
            >
              {c}
            </button>
          ))}
        </div>

        {/* Topic Filter & Toggle Unresolved */}
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <option value="All">All Topics ({allTopicLabels.length})</option>
            {allTopicLabels.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={showOnlyUnresolved}
              onChange={(e) => setShowOnlyUnresolved(e.target.checked)}
              className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 dark:border-slate-700 rounded-sm"
            />
            <span>Only Unresolved</span>
          </label>
        </div>
      </div>

      {/* Topic-Wise Grouped Mistakes List */}
      {topicGroups.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400">
          No mistakes found under this filter. Keep up the high accuracy!
        </div>
      ) : (
        <div className="space-y-4">
          {topicGroups.map(([topicLabel, items]) => {
            const isCollapsed = Boolean(collapsedTopics[topicLabel]);
            const topicUnresolved = items.filter((i) => !i.is_resolved).length;
            return (
              <div
                key={topicLabel}
                className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedTopics((prev) => ({ ...prev, [topicLabel]: !prev[topicLabel] }))
                  }
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900/70 flex items-center justify-between gap-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isCollapsed ? (
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-indigo-500 shrink-0" />
                    )}
                    <BookOpen className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100 truncate">
                      {topicLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {topicUnresolved > 0 && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400">
                        {topicUnresolved} unresolved
                      </span>
                    )}
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {items.length}
                    </span>
                  </div>
                </button>

                {!isCollapsed && (
                  <div className="p-3 space-y-2.5 bg-white dark:bg-darkCard">
                    {items.map((mistake) => {
                      const subject = mistake.subject_id ? subjectMap.get(mistake.subject_id) : null;
                      const testName = mistake.mock_test_id ? testMap.get(mistake.mock_test_id) : null;

                      return (
                        <div
                          key={mistake.id}
                          className={`p-3.5 sm:p-4 rounded-xl border transition-all ${mistake.is_resolved
                              ? 'bg-slate-50/50 dark:bg-slate-800/30 border-slate-200/60 dark:border-slate-800/60 opacity-80'
                              : 'bg-white dark:bg-darkCard border-slate-200 dark:border-slate-800 shadow-2xs hover:border-amber-400/50'
                            }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1.5 flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getCategoryBadge(
                                    mistake.category
                                  )}`}
                                >
                                  {mistake.category}
                                </span>
                                {subject && (
                                  <span
                                    className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
                                    style={{ backgroundColor: `${subject.color}15`, color: subject.color }}
                                  >
                                    {subject.name}
                                  </span>
                                )}
                                {testName && (
                                  <span className="text-[10px] text-slate-400 truncate max-w-[200px]">
                                    From: {testName}
                                  </span>
                                )}
                              </div>

                              <h4
                                className={`text-xs sm:text-sm font-bold ${mistake.is_resolved
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-900 dark:text-slate-100'
                                  }`}
                              >
                                {mistake.title}
                              </h4>

                              {mistake.fix_note && (
                                <div className="mt-2 p-2.5 rounded-lg bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200/50 dark:border-indigo-800/40 text-xs">
                                  <span className="font-bold text-indigo-700 dark:text-indigo-400 mr-1.5">
                                    Rule to Remember:
                                  </span>
                                  <span className="text-slate-700 dark:text-slate-300">
                                    <MathText text={mistake.fix_note} />
                                  </span>
                                </div>
                              )}
                              {mistake.image_url && (
                                <img
                                  src={mistake.image_url}
                                  alt="PYQ reference"
                                  className="mt-2 max-h-48 rounded-xl border border-slate-200 dark:border-slate-700"
                                />
                              )}
                            </div>

                            {/* Actions: Resolve, Edit, Delete */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => toggleMistakeResolved(mistake.id)}
                                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${mistake.is_resolved
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                                    : 'border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                                  }`}
                                title={mistake.is_resolved ? 'Mark Unresolved' : 'Mark as Mastered & Resolved'}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{mistake.is_resolved ? 'Resolved' : 'Resolve'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => openEditModal(mistake)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 transition-colors"
                                title="Edit / Update Mistake"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => setMistakeToDelete(mistake)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 transition-colors"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add Modal */}
      <AddMistakeModal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} />

      {/* Edit / Update Modal */}
      <Modal
        isOpen={Boolean(editingMistake)}
        onClose={() => setEditingMistake(null)}
        title="Update Mistake Entry"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Mistake Description / Trap *
            </label>
            <input
              type="text"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value as MistakeCategory)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="Conceptual Gap">Conceptual Gap</option>
                <option value="Silly / Calculation">Silly / Calculation</option>
                <option value="Formula Forgotten">Formula Forgotten</option>
                <option value="Time Pressure">Time Pressure</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Subject
              </label>
              <select
                value={editSubjectId}
                onChange={(e) => setEditSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="">General / Non-Specific</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Rule to Remember / Fix Note
            </label>
            <textarea
              rows={3}
              value={editFixNote}
              onChange={(e) => setEditFixNote(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 resize-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingMistake(null)}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(mistakeToDelete)}
        onClose={() => setMistakeToDelete(null)}
        onConfirm={() => {
          if (mistakeToDelete) return deleteMistake(mistakeToDelete.id);
        }}
        title="Delete Mistake Entry"
        message={`Delete "${mistakeToDelete?.title}" from your Mistake Notebook?`}
        confirmLabel="Delete"
      />
    </div>
  );
};

