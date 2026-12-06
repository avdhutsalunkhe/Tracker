import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { executeCode, CodeRunResult, SupportedLanguage } from '../lib/codeRunner';
import {
  Terminal,
  Play,
  RotateCcw,
  Copy,
  Check,
  Loader2,
  Trash2,
} from 'lucide-react';

interface LocationState {
  language?: SupportedLanguage;
  code?: string;
}

const DEFAULT_SNIPPETS: Record<SupportedLanguage, { label: string; code: string; stdin?: string }[]> = {
  python: [
    {
      label: 'Print & Sep/End',
      code: `print("Hello", end="#")\nprint("World")\n\nprint("Hello", "World", "GATE", sep="-", end="!")`,
    },
    {
      label: 'Recursion & List',
      code: `def fact(n):\n    return 1 if n <= 1 else n * fact(n - 1)\n\nnums = [fact(i) for i in range(1, 6)]\nprint("Factorials:", nums)`,
    },
    {
      label: 'Stdin Input',
      code: `name = input()\nx = int(input())\nprint(f"Hello {name}, x^2 = {x*x}")`,
      stdin: 'GATE\n7',
    },
  ],
  c: [
    {
      label: 'Pointers & Arrays',
      code: `#include <stdio.h>\n\nint main() {\n    int arr[] = {10, 20, 30, 40};\n    int *p = arr;\n    printf("%d %d\\n", *(p + 1), *(p + 3));\n    return 0;\n}`,
    },
    {
      label: 'Switch Fall-through',
      code: `#include <stdio.h>\n\nint main() {\n    int a = 80;\n    switch (a) {\n        case 80: a += 10;\n        case 5:  a++;\n        default: a = a >> 2;\n    }\n    printf("%d\\n", a);\n    return 0;\n}`,
    },
    {
      label: 'Stdin Input',
      code: `#include <stdio.h>\n\nint main() {\n    int a, b;\n    scanf("%d %d", &a, &b);\n    printf("Sum = %d\\n", a + b);\n    return 0;\n}`,
      stdin: '15 27',
    },
  ],
};

export const CompilerPage: React.FC = () => {
  const location = useLocation();
  const state = (location.state || {}) as LocationState;

  const [language, setLanguage] = useState<SupportedLanguage>(state.language || 'python');
  const [code, setCode] = useState<string>(
    state.code || DEFAULT_SNIPPETS[state.language || 'python'][0].code
  );
  const [stdin, setStdin] = useState<string>('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CodeRunResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (state.language) setLanguage(state.language);
    if (state.code) setCode(state.code);
  }, [state.language, state.code]);

  const handleLanguageChange = (nextLang: SupportedLanguage) => {
    setLanguage(nextLang);
    setCode(DEFAULT_SNIPPETS[nextLang][0].code);
    setStdin(DEFAULT_SNIPPETS[nextLang][0].stdin || '');
    setResult(null);
  };

  const handleRun = async () => {
    if (running || !code.trim()) return;
    setRunning(true);
    try {
      const res = await executeCode(language, code, stdin);
      setResult(res);
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleRun();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const nextVal = code.slice(0, start) + '    ' + code.slice(end);
      setCode(nextVal);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 4;
      });
    }
  };

  return (
    <div className="space-y-4 pb-20 md:pb-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Terminal className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Python &amp; C Compiler
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Run Python 3 (in-browser CPython) and C (GCC) programs with custom stdin. Shortcut: Ctrl + Enter
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => handleLanguageChange('python')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                language === 'python'
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Python 3
            </button>
            <button
              type="button"
              onClick={() => handleLanguageChange('c')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                language === 'c'
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              C (GCC)
            </button>
          </div>

          <button
            type="button"
            onClick={handleRun}
            disabled={running || !code.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-colors"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            {running ? 'Running...' : 'Run Code'}
          </button>
        </div>
      </div>

      {/* Quick Sample Snippets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          Samples:
        </span>
        {DEFAULT_SNIPPETS[language].map((snip) => (
          <button
            key={snip.label}
            type="button"
            onClick={() => {
              setCode(snip.code);
              setStdin(snip.stdin || '');
              setResult(null);
            }}
            className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors"
          >
            {snip.label}
          </button>
        ))}
      </div>

      {/* Editor + Output Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Code Editor */}
        <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 flex flex-col">
          <div className="px-4 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-mono font-bold text-slate-300">
              {language === 'python' ? 'main.py' : 'main.c'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-300"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCode(DEFAULT_SNIPPETS[language][0].code);
                  setStdin('');
                  setResult(null);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-300"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            </div>
          </div>
          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            rows={16}
            placeholder={language === 'python' ? '# Write Python 3 code here...' : '// Write C code here...'}
            className="flex-1 w-full p-4 bg-slate-950 text-slate-100 text-xs sm:text-sm font-mono leading-relaxed focus:outline-none resize-y min-h-[300px]"
          />
        </div>

        {/* Stdin + Output Console */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          {/* Stdin */}
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300">
              Standard Input (stdin)
            </div>
            <textarea
              value={stdin}
              onChange={(e) => setStdin(e.target.value)}
              rows={3}
              placeholder="Optional input values separated by space or newline..."
              className="w-full p-3 bg-transparent text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none resize-y"
            />
          </div>

          {/* Output */}
          <div className="flex-1 rounded-2xl overflow-hidden border border-slate-800 bg-[#0b1120] text-slate-100 flex flex-col min-h-[210px]">
            <div className="px-4 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-300">Output Console</span>
              <div className="flex items-center gap-2">
                {result && (
                  <span
                    className={`text-[11px] font-semibold tabular-nums ${
                      result.ok ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {result.ok ? `Done (${result.durationMs} ms)` : 'Error'}
                  </span>
                )}
                {result && (
                  <button
                    type="button"
                    onClick={() => setResult(null)}
                    className="p-1 rounded text-slate-400 hover:text-slate-200"
                    title="Clear output"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 p-4 overflow-auto font-mono text-xs space-y-2">
              {running ? (
                <div className="flex items-center gap-2 text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                  {language === 'python'
                    ? 'Running Python (first load downloads Pyodide runtime)...'
                    : 'Compiling & running C (GCC)...'}
                </div>
              ) : !result ? (
                <div className="text-slate-500 italic">
                  Click "Run Code" (or press Ctrl + Enter) to see output here.
                </div>
              ) : (
                <>
                  {result.compileError && (
                    <pre className="text-rose-400 whitespace-pre-wrap">{result.compileError}</pre>
                  )}
                  {result.stdout && (
                    <pre className="text-emerald-300 whitespace-pre-wrap">{result.stdout}</pre>
                  )}
                  {result.stderr && (
                    <pre className="text-rose-400 whitespace-pre-wrap">{result.stderr}</pre>
                  )}
                  {!result.compileError && !result.stdout && !result.stderr && (
                    <div className="text-slate-500 italic">(Program exited with no output)</div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
