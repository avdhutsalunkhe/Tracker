import React, { useState, useMemo } from 'react';
import { useData } from '../../src/context/DataContext';
import { TrendingUp, Target } from 'lucide-react';
import { SubjectCards } from '../components/gate/SubjectCards';
import { TopicTable } from '../components/gate/TopicTable';
import { AddTopicModal } from '../components/gate/AddTopicModal';
import { SubjectModal } from '../components/gate/SubjectModal';
import { SeedSubjectsModal } from '../components/gate/SeedSubjectsModal';
import { GateSubject, GateTopic } from '../types';

export const GatePage: React.FC = () => {
  const { addSubject, updateSubject, seedPresetSubjects, subjects, topics, mockTests, settings } = useData();

  const predictor = useMemo(() => {
    const totalWeight = subjects.reduce((acc, s) => acc + (s.weightage_marks || 0), 0) || 100;
    let weightedEarned = 0;
    let weakSubj: { name: string; score: number } | null = null;

    for (const s of subjects) {
      const sTopics = topics.filter((t) => t.subject_id === s.id);
      const mastery =
        sTopics.length === 0
          ? 0
          : sTopics.reduce((sum, t) => {
              const statusFactor = t.status === 'Completed' ? 1 : t.status === 'In Progress' ? 0.55 : 0.1;
              const confFactor = (t.confidence || 2) / 5;
              return sum + statusFactor * confFactor;
            }, 0) / sTopics.length;
      const contrib = (s.weightage_marks || 0) * mastery;
      weightedEarned += contrib;
      if (!weakSubj || mastery < weakSubj.score) {
        weakSubj = { name: s.name, score: mastery };
      }
    }

    const avgMockPct =
      mockTests.length > 0
        ? mockTests.reduce((a, m) => a + (m.total_marks > 0 ? m.marks_scored / m.total_marks : 0), 0) / mockTests.length
        : null;
    const syllabusPct = Math.min(100, Math.round((weightedEarned / totalWeight) * 100));
    const predictedScore = avgMockPct !== null
      ? Math.round((syllabusPct * 0.5 + avgMockPct * 100 * 0.5) * 10) / 10
      : Math.round(weightedEarned * 10) / 10;

    const remainingTopics = topics.filter((t) => t.status !== 'Completed').length;
    const daysLeft = Math.max(
      1,
      Math.ceil((new Date(`${settings.gate_exam_date}T09:00:00`).getTime() - Date.now()) / 86400000)
    );
    const pacePerDay = (remainingTopics / daysLeft).toFixed(2);

    return { predictedScore, syllabusPct, remainingTopics, daysLeft, pacePerDay, weakSubj };
  }, [subjects, topics, mockTests, settings.gate_exam_date]);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);

  // Modals state
  const [isAddTopicOpen, setIsAddTopicOpen] = useState(false);
  const [topicToEdit, setTopicToEdit] = useState<GateTopic | null>(null);
  const [defaultTopicSubjectId, setDefaultTopicSubjectId] = useState<string | undefined>(undefined);

  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [subjectToEdit, setSubjectToEdit] = useState<GateSubject | null>(null);

  const [isSeedModalOpen, setIsSeedModalOpen] = useState(false);

  const handleOpenAddTopic = (subjId?: string) => {
    setTopicToEdit(null);
    setDefaultTopicSubjectId(subjId || selectedSubjectId || undefined);
    setIsAddTopicOpen(true);
  };

  const handleEditTopic = (topic: GateTopic) => {
    setTopicToEdit(topic);
    setIsAddTopicOpen(true);
  };

  const handleOpenAddSubject = () => {
    setSubjectToEdit(null);
    setIsSubjectModalOpen(true);
  };

  const handleEditSubject = (subj: GateSubject) => {
    setSubjectToEdit(subj);
    setIsSubjectModalOpen(true);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          GATE Preparation & Syllabus Tracker
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Manage subjects, log topic coverage, confidence ratings, and previous year questions (PYQs).
        </p>
      </div>

      {/* GATE Score Predictor & Exam Pace */}
      {subjects.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder shadow-2xs flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">Predicted GATE Score</div>
              <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {predictor.predictedScore} / 100
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder shadow-2xs flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Target className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">Burn-Down Pace Needed</div>
              <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {predictor.pacePerDay} topics/day
              </div>
              <div className="text-[10px] text-slate-500">{predictor.remainingTopics} left · {predictor.daysLeft}d</div>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder shadow-2xs flex flex-col justify-center">
            <div className="text-[10px] font-bold uppercase text-amber-500">Top Marks-Boost Focus</div>
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
              {predictor.weakSubj ? predictor.weakSubj.name : 'All subjects balanced'}
            </div>
            <div className="text-[10px] text-slate-500">Weighted Mastery: {predictor.syllabusPct}%</div>
          </div>
        </div>
      )}

      {/* 1. Subject Cards Grid */}
      <SubjectCards
        selectedSubjectId={selectedSubjectId}
        onSelectSubject={setSelectedSubjectId}
        onOpenAddSubject={handleOpenAddSubject}
        onOpenSeedModal={() => setIsSeedModalOpen(true)}
        onEditSubject={handleEditSubject}
      />

      {/* 2. Topic Table & Filters */}
      <TopicTable
        selectedSubjectId={selectedSubjectId}
        onOpenAddTopic={handleOpenAddTopic}
        onEditTopic={handleEditTopic}
      />

      {/* Add / Edit Topic Modal */}
      <AddTopicModal
        isOpen={isAddTopicOpen}
        onClose={() => {
          setIsAddTopicOpen(false);
          setTopicToEdit(null);
        }}
        defaultSubjectId={defaultTopicSubjectId}
        topicToEdit={topicToEdit}
      />

      {/* Add / Edit Subject Modal */}
      <SubjectModal
        isOpen={isSubjectModalOpen}
        onClose={() => {
          setIsSubjectModalOpen(false);
          setSubjectToEdit(null);
        }}
        onAdd={addSubject}
        isEditing={Boolean(subjectToEdit)}
        initialName={subjectToEdit?.name}
        initialColor={subjectToEdit?.color}
        onUpdate={async (name, color) => {
          if (subjectToEdit) {
            await updateSubject(subjectToEdit.id, name, color);
          }
        }}
      />

      {/* Seed Subjects Preset Modal */}
      <SeedSubjectsModal
        isOpen={isSeedModalOpen}
        onClose={() => setIsSeedModalOpen(false)}
        onSeed={seedPresetSubjects}
      />
    </div>
  );
};

