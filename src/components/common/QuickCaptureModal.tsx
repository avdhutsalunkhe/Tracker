import React, { useEffect, useState } from 'react';
import { Plus, X, CheckSquare, AlertTriangle, FileText, Mic, MicOff } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { pushCloudState } from '../../lib/cloudSync';
import { format } from 'date-fns';

type CaptureType = 'task' | 'mistake' | 'note';

const QUICK_NOTES_KEY = 'avdhut_quick_notes_v1';

export const QuickCaptureModal: React.FC = () => {
  const { addTask, addMistake } = useData();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [captureType, setCaptureType] = useState<CaptureType>('task');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [saving, setSaving] = useState(false);
  const [listening, setListening] = useState(false);

  const toggleVoiceDictation = () => {
    const SR =
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    if (!SR) {
      showToast({ type: 'error', title: 'Voice Unavailable', message: 'Speech recognition not supported in this browser.' });
      return;
    }
    const rec = new (SR as new () => {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    })();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const spoken = e.results?.[0]?.[0]?.transcript || '';
      if (spoken) setTitle((prev) => (prev ? `${prev} ${spoken}` : spoken));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setIsOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      if (captureType === 'task') {
        await addTask(title.trim(), 'High', format(new Date(), 'yyyy-MM-dd'));
        showToast({ type: 'success', title: 'Task Added', message: 'Added to Today Tasks' });
      } else if (captureType === 'mistake') {
        await addMistake({
          title: title.trim(),
          category: 'Conceptual Gap',
          fix_note: details.trim() || title.trim(),
        });
        showToast({ type: 'success', title: 'Mistake Saved', message: 'Saved to Mistake Log' });
      } else {
        const raw = localStorage.getItem(QUICK_NOTES_KEY);
        const list = raw ? JSON.parse(raw) : [];
        list.unshift({
          id: `qn-${Date.now()}`,
          title: title.trim(),
          body: details.trim(),
          createdAt: new Date().toISOString(),
        });
        const nextNotes = list.slice(0, 50);
        localStorage.setItem(QUICK_NOTES_KEY, JSON.stringify(nextNotes));
        pushCloudState(user?.id, 'quick_notes', nextNotes);
        showToast({ type: 'success', title: 'Note Saved', message: 'Saved Quick Note' });
      }
      setTitle('');
      setDetails('');
      setIsOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {/* Floating Quick Capture Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        title="Quick Capture (Ctrl+Shift+N)"
        aria-label="Quick Capture"
        className="fixed bottom-20 md:bottom-6 right-4 z-30 inline-flex items-center justify-center gap-1.5 w-11 h-11 lg:w-auto lg:h-auto lg:px-3.5 lg:py-2 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-lg active:scale-95 transition-transform"
      >
        <Plus className="w-5 h-5 lg:w-4 lg:h-4" />
        <span className="hidden lg:inline">Quick Capture</span>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-[95] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Quick Capture (Ctrl+Shift+N)
              </h3>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'task' as CaptureType, label: 'Today Task', icon: CheckSquare },
                { id: 'mistake' as CaptureType, label: 'Mistake Log', icon: AlertTriangle },
                { id: 'note' as CaptureType, label: 'Quick Note', icon: FileText },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCaptureType(item.id)}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold border ${
                      captureType === item.id
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  captureType === 'task'
                    ? 'Task title...'
                    : captureType === 'mistake'
                    ? 'What went wrong?'
                    : 'Note title...'
                }
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <button
                type="button"
                onClick={toggleVoiceDictation}
                title="Voice-to-Text Dictation"
                className={`p-2 rounded-xl border transition-colors ${
                  listening
                    ? 'bg-rose-600 border-rose-600 text-white animate-pulse'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            </div>

            {captureType !== 'task' && (
              <textarea
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Key takeaway, formula, or details..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !title.trim()}
                className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
