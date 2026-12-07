import React, { useRef, useState, useEffect } from 'react';
import { PenTool, Highlighter, Eraser, Undo2, Trash2, X } from 'lucide-react';

export type BoardTool = 'pen' | 'marker' | 'eraser';

interface ReaderBoardOverlayProps {
  docKey: string;
  active: boolean;
  onClose: () => void;
}

const BOARD_COLORS = [
  { name: 'Yellow', hex: '#facc15' },
  { name: 'Green', hex: '#4ade80' },
  { name: 'Sky', hex: '#38bdf8' },
  { name: 'Pink', hex: '#f472b6' },
  { name: 'Red', hex: '#ef4444' },
  { name: 'Indigo', hex: '#6366f1' },
];

const BOARD_STORAGE_KEY = 'avdhut_reader_board_v1';

export const ReaderBoardOverlay: React.FC<ReaderBoardOverlayProps> = ({
  docKey,
  active,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<BoardTool>('marker');
  const [color, setColor] = useState<string>('#facc15');
  const [size, setSize] = useState<number>(14);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  // Restore saved board drawing for this document
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !docKey) return;
    const parent = canvas.parentElement;
    if (parent) {
      canvas.width = parent.clientWidth;
      canvas.height = Math.max(parent.scrollHeight, parent.clientHeight);
    }
    try {
      const raw = localStorage.getItem(BOARD_STORAGE_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      const savedUrl = map[docKey];
      if (savedUrl) {
        const img = new Image();
        img.onload = () => {
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0);
        };
        img.src = savedUrl;
      }
    } catch {
      // ignore
    }
  }, [docKey, active]);

  const persistCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas || !docKey) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const raw = localStorage.getItem(BOARD_STORAGE_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      map[docKey] = dataUrl;
      localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore storage quota errors
    }
  };

  const pushUndoSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const snap = canvas.toDataURL('image/png');
      setUndoStack((prev) => [...prev.slice(-12), snap]);
    } catch {
      // ignore
    }
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    if (!canvas || undoStack.length === 0) return;
    const prevSnap = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 0, 0);
      persistCanvas();
    };
    img.src = prevSnap;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    pushUndoSnapshot();
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    persistCanvas();
  };

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!active) return;
    pushUndoSnapshot();
    drawingRef.current = true;
    lastPtRef.current = getCoords(e);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!active || !drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !lastPtRef.current) return;
    const pt = getCoords(e);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = Math.max(18, size * 1.6);
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else if (tool === 'marker') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = Math.max(12, size);
      ctx.strokeStyle = color;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = Math.max(2, Math.round(size / 4));
      ctx.strokeStyle = color;
    }

    ctx.beginPath();
    ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();
    lastPtRef.current = pt;
  };

  const onPointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPtRef.current = null;
    persistCanvas();
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`absolute inset-0 w-full h-full z-20 ${
          active ? 'pointer-events-auto cursor-crosshair touch-none' : 'pointer-events-none'
        }`}
      />

      {active && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-2xl bg-slate-900/95 text-white border border-slate-700 shadow-2xl backdrop-blur-md">
          <button
            type="button"
            onClick={() => {
              setTool('pen');
              setSize(8);
            }}
            className={`p-2 rounded-xl text-xs font-bold ${
              tool === 'pen' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800 text-slate-300'
            }`}
            title="Pen"
          >
            <PenTool className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setTool('marker');
              setSize(16);
            }}
            className={`p-2 rounded-xl text-xs font-bold ${
              tool === 'marker' ? 'bg-amber-500 text-slate-950' : 'hover:bg-slate-800 text-slate-300'
            }`}
            title="Highlighter Marker"
          >
            <Highlighter className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setTool('eraser')}
            className={`p-2 rounded-xl text-xs font-bold ${
              tool === 'eraser' ? 'bg-rose-600 text-white' : 'hover:bg-slate-800 text-slate-300'
            }`}
            title="Eraser"
          >
            <Eraser className="w-4 h-4" />
          </button>

          <span className="h-5 w-px bg-slate-700 mx-0.5" />

          {BOARD_COLORS.map((c) => (
            <button
              key={c.hex}
              type="button"
              onClick={() => setColor(c.hex)}
              title={c.name}
              style={{ backgroundColor: c.hex }}
              className={`w-5 h-5 rounded-full transition-transform ${
                color === c.hex ? 'ring-2 ring-white scale-110' : 'opacity-80 hover:opacity-100'
              }`}
            />
          ))}

          <span className="h-5 w-px bg-slate-700 mx-0.5" />

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Undo stroke"
            className="p-2 rounded-xl hover:bg-slate-800 text-slate-300 disabled:opacity-35"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleClear}
            title="Clear Board"
            className="p-2 rounded-xl hover:bg-slate-800 text-rose-400"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Exit Board Mode"
            className="ml-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            Done
          </button>
        </div>
      )}
    </>
  );
};
