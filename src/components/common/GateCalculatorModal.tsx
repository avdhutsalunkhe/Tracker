import React, { useState } from 'react';
import { X, Delete, Calculator } from 'lucide-react';

interface GateCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function factorial(n: number): number {
  if (!Number.isFinite(n) || n < 0 || n > 170) return NaN;
  const intN = Math.floor(n);
  let res = 1;
  for (let i = 2; i <= intN; i++) res *= i;
  return res;
}

export const GateCalculatorModal: React.FC<GateCalculatorModalProps> = ({ isOpen, onClose }) => {
  const [display, setDisplay] = useState<string>('0');
  const [expr, setExpr] = useState<string>('');
  const [memory, setMemory] = useState<number>(0);
  const [isDeg, setIsDeg] = useState<boolean>(true);
  const [freshInput, setFreshInput] = useState<boolean>(true);

  if (!isOpen) return null;

  const val = Number(display);
  const toRad = (x: number) => (isDeg ? (x * Math.PI) / 180 : x);
  const fromRad = (x: number) => (isDeg ? (x * 180) / Math.PI : x);

  const fmt = (n: number): string => {
    if (!Number.isFinite(n)) return 'Error';
    const rounded = Math.abs(n) < 1e-12 ? 0 : Number(n.toPrecision(12));
    return String(rounded);
  };

  const appendDigit = (d: string) => {
    if (display === 'Error' || freshInput) {
      setDisplay(d === '.' ? '0.' : d);
      setFreshInput(false);
      return;
    }
    if (d === '.' && display.includes('.')) return;
    setDisplay(display === '0' && d !== '.' ? d : display + d);
  };

  const evaluateExpr = (raw: string): number => {
    // Safe arithmetic evaluator supporting +, -, *, /, **, parentheses
    const sanitized = raw.replace(/\^/g, '**');
    if (!/^[0-9eE.+\-*/()\s]+$/.test(sanitized)) return NaN;
    try {
      const fn = new Function(`"use strict"; return (${sanitized});`);
      const out = fn();
      return typeof out === 'number' ? out : NaN;
    } catch {
      return NaN;
    }
  };

  const pushOp = (op: string) => {
    const nextExpr = freshInput && expr ? `${expr.slice(0, -1)}${op}` : `${expr}${display}${op}`;
    setExpr(nextExpr);
    setFreshInput(true);
  };

  const handleEquals = () => {
    const full = `${expr}${display}`;
    const res = evaluateExpr(full);
    setDisplay(fmt(res));
    setExpr('');
    setFreshInput(true);
  };

  const applyUnary = (fn: (x: number) => number) => {
    const res = fn(val);
    setDisplay(fmt(res));
    setFreshInput(true);
  };

  const clearAll = () => {
    setDisplay('0');
    setExpr('');
    setFreshInput(true);
  };

  const backspace = () => {
    if (freshInput || display === 'Error') return;
    setDisplay(display.length > 1 ? display.slice(0, -1) : '0');
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-slate-900 text-slate-100 border border-slate-700 shadow-2xl overflow-hidden select-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3.5 py-2.5 bg-slate-800 border-b border-slate-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-indigo-400" />
            <span className="text-xs font-bold">GATE Virtual Scientific Calculator</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsDeg((d) => !d)}
              className="px-2 py-0.5 rounded bg-indigo-600/30 border border-indigo-500/40 text-[10px] font-bold text-indigo-300"
            >
              {isDeg ? 'DEG' : 'RAD'}
            </button>
            <button type="button" onClick={onClose} className="p-1 rounded hover:bg-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Display */}
        <div className="p-3 bg-slate-950 border-b border-slate-800 text-right space-y-1">
          <div className="text-[11px] font-mono text-slate-400 min-h-[16px] truncate">
            {expr || (memory !== 0 ? `M = ${memory}` : ' ')}
          </div>
          <div className="text-2xl font-mono font-bold tabular-nums tracking-tight truncate">
            {display}
          </div>
        </div>

        {/* Scientific + Keypad */}
        <div className="p-2.5 grid grid-cols-5 gap-1.5 text-[11px] font-bold">
          {/* Row 1: Memory & Clear */}
          <button type="button" onClick={() => setMemory(0)} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300">MC</button>
          <button type="button" onClick={() => { setDisplay(fmt(memory)); setFreshInput(true); }} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300">MR</button>
          <button type="button" onClick={() => setMemory((m) => m + (Number.isFinite(val) ? val : 0))} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300">M+</button>
          <button type="button" onClick={backspace} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 flex items-center justify-center"><Delete className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={clearAll} className="py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white">C</button>

          {/* Row 2: Trig & Log */}
          <button type="button" onClick={() => applyUnary((x) => Math.sin(toRad(x)))} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">sin</button>
          <button type="button" onClick={() => applyUnary((x) => Math.cos(toRad(x)))} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">cos</button>
          <button type="button" onClick={() => applyUnary((x) => Math.tan(toRad(x)))} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">tan</button>
          <button type="button" onClick={() => applyUnary((x) => Math.log10(x))} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">log</button>
          <button type="button" onClick={() => applyUnary((x) => Math.log(x))} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">ln</button>

          {/* Row 3: Inv Trig & Powers */}
          <button type="button" onClick={() => applyUnary((x) => fromRad(Math.asin(x)))} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">sin⁻¹</button>
          <button type="button" onClick={() => applyUnary((x) => fromRad(Math.acos(x)))} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">cos⁻¹</button>
          <button type="button" onClick={() => applyUnary((x) => Math.sqrt(x))} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">√x</button>
          <button type="button" onClick={() => applyUnary((x) => x * x)} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">x²</button>
          <button type="button" onClick={() => pushOp('^')} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300">xʸ</button>

          {/* Row 4: Constants & 7 8 9 / */}
          <button type="button" onClick={() => applyUnary(() => Math.PI)} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">π</button>
          <button type="button" onClick={() => appendDigit('7')} className="py-2.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-sm">7</button>
          <button type="button" onClick={() => appendDigit('8')} className="py-2.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-sm">8</button>
          <button type="button" onClick={() => appendDigit('9')} className="py-2.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-sm">9</button>
          <button type="button" onClick={() => pushOp('/')} className="py-2.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 text-sm">÷</button>

          {/* Row 5: e & 4 5 6 * */}
          <button type="button" onClick={() => applyUnary(() => Math.E)} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">e</button>
          <button type="button" onClick={() => appendDigit('4')} className="py-2.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-sm">4</button>
          <button type="button" onClick={() => appendDigit('5')} className="py-2.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-sm">5</button>
          <button type="button" onClick={() => appendDigit('6')} className="py-2.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-sm">6</button>
          <button type="button" onClick={() => pushOp('*')} className="py-2.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 text-sm">×</button>

          {/* Row 6: n! & 1 2 3 - */}
          <button type="button" onClick={() => applyUnary(factorial)} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">n!</button>
          <button type="button" onClick={() => appendDigit('1')} className="py-2.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-sm">1</button>
          <button type="button" onClick={() => appendDigit('2')} className="py-2.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-sm">2</button>
          <button type="button" onClick={() => appendDigit('3')} className="py-2.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-sm">3</button>
          <button type="button" onClick={() => pushOp('-')} className="py-2.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 text-sm">−</button>

          {/* Row 7: 1/x, +/-, 0, ., +, = */}
          <button type="button" onClick={() => applyUnary((x) => 1 / x)} className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700">1/x</button>
          <button type="button" onClick={() => applyUnary((x) => -x)} className="py-2.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-sm">±</button>
          <button type="button" onClick={() => appendDigit('0')} className="py-2.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-sm">0</button>
          <button type="button" onClick={() => appendDigit('.')} className="py-2.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-sm">.</button>
          <div className="grid grid-cols-2 gap-1">
            <button type="button" onClick={() => pushOp('+')} className="py-2.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 text-sm">+</button>
            <button type="button" onClick={handleEquals} className="py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm">=</button>
          </div>
        </div>
      </div>
    </div>
  );
};
