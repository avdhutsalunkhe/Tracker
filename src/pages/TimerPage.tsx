import React, { useState, useEffect, useRef } from 'react';
import { TimerDisplay } from '../components/timer/TimerDisplay';
import { ModeSelector } from '../components/timer/ModeSelector';
import { SessionLogHistory } from '../components/timer/SessionLogHistory';
import { GateCalculatorModal } from '../components/timer/GateCalculatorModal';
import { Timer, Calculator, PictureInPicture2, Volume2, VolumeX } from 'lucide-react';
import { useTimer } from '../context/TimerContext';
import { useWakeLock } from '../hooks/useWakeLock';
import { useToast } from '../context/ToastContext';

export const TimerPage: React.FC = () => {
  const [calcOpen, setCalcOpen] = useState(false);
  const { formattedTime, isRunning, mode, phase, startTimer, pauseTimer } = useTimer();
  const { showToast } = useToast();
  useWakeLock(isRunning);

  // Voice Timer Alerts (Web Speech API)
  const [voiceAlerts, setVoiceAlerts] = useState<boolean>(() => {
    try {
      return localStorage.getItem('avdhut_timer_voice_alerts_v1') !== 'false';
    } catch {
      return true;
    }
  });
  const prevPhaseRef = useRef(phase);
  useEffect(() => {
    if (!voiceAlerts || prevPhaseRef.current === phase) {
      prevPhaseRef.current = phase;
      return;
    }
    prevPhaseRef.current = phase;
    if ('speechSynthesis' in window) {
      const msg =
        phase === 'focus'
          ? 'Break over. Time to get back to deep focus.'
          : 'Focus session complete. Take a short break!';
      const u = new SpeechSynthesisUtterance(msg);
      u.rate = 1.05;
      window.speechSynthesis.speak(u);
    }
  }, [phase, voiceAlerts]);

  // Always-On-Top Floating Timer via Document Picture-in-Picture API
  const pipWindowRef = useRef<Window | null>(null);
  const togglePipTimer = async () => {
    const docPip = (window as unknown as {
      documentPictureInPicture?: {
        requestWindow: (opts: { width: number; height: number }) => Promise<Window>;
      };
    }).documentPictureInPicture;

    if (!docPip) {
      showToast({
        type: 'info',
        title: 'PiP Unavailable',
        message: 'Always-on-top Floating Timer requires Chrome/Edge Desktop 116+.',
      });
      return;
    }

    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
      pipWindowRef.current = null;
      return;
    }

    try {
      const pipWin = await docPip.requestWindow({ width: 250, height: 130 });
      pipWindowRef.current = pipWin;
      pipWin.document.body.style.margin = '0';
      pipWin.document.body.style.fontFamily = 'Inter, system-ui, sans-serif';
      pipWin.document.body.style.background = '#0b1120';
      pipWin.document.body.style.color = '#f8fafc';
      pipWin.document.body.style.display = 'flex';
      pipWin.document.body.style.flexDirection = 'column';
      pipWin.document.body.style.alignItems = 'center';
      pipWin.document.body.style.justifyContent = 'center';
      pipWin.document.body.style.height = '100vh';
      pipWin.document.body.innerHTML = `
        <div id="pip-phase" style="font-size:11px;font-weight:700;color:#818cf8;text-transform:uppercase;">${mode} • ${phase}</div>
        <div id="pip-time" style="font-size:34px;font-weight:900;font-variant-numeric:tabular-nums;margin:4px 0;">${formattedTime}</div>
        <button id="pip-btn" style="padding:5px 14px;border-radius:10px;border:none;background:#4f46e5;color:#fff;font-weight:700;font-size:12px;cursor:pointer;">
          ${isRunning ? 'Pause' : 'Start'}
        </button>
      `;
      pipWin.document.getElementById('pip-btn')?.addEventListener('click', () => {
        if (isRunning) pauseTimer();
        else startTimer();
      });
    } catch {
      // ignore
    }
  };

  // Sync live time into Document PiP window while open
  useEffect(() => {
    const pipWin = pipWindowRef.current;
    if (!pipWin || pipWin.closed) return;
    const tEl = pipWin.document.getElementById('pip-time');
    const pEl = pipWin.document.getElementById('pip-phase');
    const bEl = pipWin.document.getElementById('pip-btn');
    if (tEl) tEl.textContent = formattedTime;
    if (pEl) pEl.textContent = `${mode} • ${phase}`;
    if (bEl) bEl.textContent = isRunning ? 'Pause' : 'Start';
  }, [formattedTime, mode, phase, isRunning]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Timer className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            GATE Focus &amp; Pomodoro Timer
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Deep work blocks, 3-hour exam simulation, floating PiP timer, and voice alerts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              const next = !voiceAlerts;
              setVoiceAlerts(next);
              try {
                localStorage.setItem('avdhut_timer_voice_alerts_v1', String(next));
              } catch {
                // ignore
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold ${
              voiceAlerts
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-500'
            }`}
            title="Spoken Focus/Break Voice Alerts"
          >
            {voiceAlerts ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>Voice Alerts</span>
          </button>

          <button
            type="button"
            onClick={togglePipTimer}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold"
            title="Float Timer Always-on-Top (Desktop Chrome/Edge)"
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
            <span>Float Timer</span>
          </button>

          <button
            type="button"
            onClick={() => setCalcOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-darkCard text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Calculator className="w-4 h-4 text-indigo-500" />
            <span>GATE Calculator</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7">
          <TimerDisplay />
        </div>

        <div className="lg:col-span-5 space-y-5">
          <ModeSelector />
          <SessionLogHistory />
        </div>
      </div>

      <GateCalculatorModal isOpen={calcOpen} onClose={() => setCalcOpen(false)} />
    </div>
  );
};
