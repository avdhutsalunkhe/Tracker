import React, { useState, useEffect } from 'react';
import { SpacedRepetitionList } from '../components/revisions/SpacedRepetitionList';
import { RotateCcw, Brain, Headphones, Square } from 'lucide-react';
import { useData } from '../context/DataContext';

export const RevisionsPage: React.FC = () => {
  const { topics, flashcards } = useData();
  const [podcastOn, setPodcastOn] = useState(false);

  useEffect(() => {
    return () => {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
    };
  }, []);

  const togglePodcastRevision = () => {
    if (!('speechSynthesis' in window)) return;
    if (podcastOn) {
      window.speechSynthesis.cancel();
      setPodcastOn(false);
      return;
    }
    const items = [
      ...flashcards.slice(0, 12).map((f) => `Question: ${f.front_prompt}. ... Answer: ${f.back_answer}.`),
      ...topics
        .filter((t) => t.notes?.trim())
        .slice(0, 8)
        .map((t) => `Topic: ${t.topic_name}. ${t.notes?.slice(0, 260)}`),
    ];
    if (items.length === 0) return;
    window.speechSynthesis.cancel();
    setPodcastOn(true);
    items.forEach((text, idx) => {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.05;
      if (idx === items.length - 1) {
        u.onend = () => setPodcastOn(false);
      }
      window.speechSynthesis.speak(u);
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <RotateCcw className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            GATE Spaced Repetition & Revision Queue
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Beat the forgetting curve with scientifically automated revision intervals: +1d → +3d → +7d → +15d → +30d.
          </p>
        </div>

        <button
          type="button"
          onClick={togglePodcastRevision}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
            podcastOn
              ? 'bg-rose-600 hover:bg-rose-700 text-white'
              : 'bg-indigo-600 hover:bg-indigo-700 text-white'
          }`}
        >
          {podcastOn ? <Square className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
          {podcastOn ? 'Stop Audio Loop' : 'Podcast Revision (Commute)'}
        </button>
      </div>

      {/* Motivational Info Card */}
      <div className="p-4 rounded-2xl bg-indigo-50/90 dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30 text-xs text-slate-700 dark:text-slate-100 flex items-start gap-3 shadow-2xs">
        <Brain className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
        <div className="space-y-1 leading-relaxed">
          <span className="font-bold text-indigo-700 dark:text-indigo-300">Active Recall Principle:</span> Every time you review a topic when due, the neural pathways solidify. One-tap "Mark Revised" automatically pushes the next review further out along the exponential retention curve.
        </div>
      </div>

      {/* Spaced Repetition Queue */}
      <SpacedRepetitionList />
    </div>
  );
};

