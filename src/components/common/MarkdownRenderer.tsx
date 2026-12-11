import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MathText } from './MathText';
import { getStudyDocumentUrl } from '../../lib/studyDocuments';
import { executeCode, CodeRunResult, SupportedLanguage } from '../../lib/codeRunner';
import { Play, Copy, Check, Loader2, Terminal, X } from 'lucide-react';

function dedentCode(raw: string): string {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length === 0) return raw;
  const minIndent = Math.min(
    ...nonEmpty.map((l) => {
      const m = l.match(/^[ \t]*/);
      return m ? m[0].length : 0;
    })
  );
  if (minIndent <= 0) return lines.join('\n');
  return lines.map((l) => (l.length >= minIndent ? l.slice(minIndent) : l.trimStart())).join('\n');
}

function extractSampleStdin(raw: string): string {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    const m = line.match(/^\s*(?:#|\/\/)\s*(?:sample\s*input|stdin)\s*:\s*(.+)$/i);
    if (m && m[1].trim()) {
      return m[1]
        .trim()
        .replace(/\\n/g, '\n')
        .split(/\s*\|\s*/)
        .map((s) => s.trim())
        .join('\n');
    }
  }
  return '';
}

const RunnableCodeBlock: React.FC<{ lang: string; initialCode: string }> = ({
  lang,
  initialCode,
}) => {
  const normalized = lang.trim().toLowerCase();
  const runnableLang: SupportedLanguage | null =
    normalized === 'python' || normalized === 'py'
      ? 'python'
      : normalized === 'c'
        ? 'c'
        : null;

  const [code, setCode] = useState(() => dedentCode(initialCode));
  const [editing, setEditing] = useState(false);
  const [stdin, setStdin] = useState(() => extractSampleStdin(initialCode));
  const [showStdin, setShowStdin] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CodeRunResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dedented = dedentCode(initialCode);
    setCode(dedented);
    const extracted = extractSampleStdin(dedented);
    if (extracted) {
      setStdin((prev) => prev || extracted);
    }
  }, [initialCode]);

  const isCompilerOpen = editing || showStdin || result !== null;

  const handleCloseCompiler = () => {
    setEditing(false);
    setShowStdin(false);
    setResult(null);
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

  const handleRun = async () => {
    if (!runnableLang || running) return;
    setRunning(true);
    try {
      const res = await executeCode(runnableLang, code, stdin);
      setResult(res);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="my-2 rounded-xl overflow-hidden border border-slate-800 bg-slate-950 text-slate-100">
      <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
          {lang}
        </span>
        <div className="flex items-center gap-1.5">
          {runnableLang && (
            <>
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-slate-300 transition-colors"
              >
                {editing ? 'Preview' : 'Edit'}
              </button>
              <button
                type="button"
                onClick={() => setShowStdin((v) => !v)}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-slate-300 transition-colors"
              >
                Input
              </button>
              <button
                type="button"
                onClick={handleRun}
                disabled={running}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-[10px] font-bold text-white transition-colors"
              >
                {running ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Play className="w-3 h-3 fill-current" />
                )}
                {running ? 'Running...' : 'Run'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleCopy}
            title="Copy code"
            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          </button>
          {runnableLang && isCompilerOpen && (
            <button
              type="button"
              onClick={handleCloseCompiler}
              title="Close compiler"
              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-900/60 text-[10px] font-semibold text-slate-300 hover:text-rose-200 transition-colors"
            >
              <X className="w-3 h-3" />
              Close
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          rows={Math.min(18, Math.max(4, code.split('\n').length + 1))}
          spellCheck={false}
          className="w-full p-3 bg-slate-950 text-slate-100 text-[11px] leading-relaxed font-mono focus:outline-none resize-y"
        />
      ) : (
        <pre className="p-3 overflow-x-auto text-[11px] leading-relaxed font-mono">
          <code>{code}</code>
        </pre>
      )}

      {showStdin && (
        <div className="px-3 py-2 border-t border-slate-800 bg-slate-900/70">
          <div className="text-[10px] font-semibold text-slate-400 mb-1">Standard Input (stdin):</div>
          <textarea
            value={stdin}
            onChange={(e) => setStdin(e.target.value)}
            rows={2}
            placeholder="Optional input lines..."
            className="w-full p-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-200 focus:outline-none"
          />
        </div>
      )}

      {result && (
        <div className="px-3 py-2.5 border-t border-slate-800 bg-[#0b1120] space-y-1">
          <div className="flex items-center justify-between text-[10px] font-semibold">
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Terminal className="w-3 h-3" /> Output
            </span>
            <div className="flex items-center gap-2">
              <span className={result.ok ? 'text-emerald-400' : 'text-rose-400'}>
                {result.ok ? `Executed in ${result.durationMs} ms` : 'Error'}
              </span>
              <button
                type="button"
                onClick={handleCloseCompiler}
                title="Close output"
                className="p-0.5 rounded text-slate-400 hover:text-rose-300 hover:bg-slate-800"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
          {result.compileError && (
            <pre className="text-[11px] font-mono text-rose-400 whitespace-pre-wrap overflow-x-auto">
              {result.compileError}
            </pre>
          )}
          {result.stdout && (
            <pre className="text-[11px] font-mono text-emerald-300 whitespace-pre-wrap overflow-x-auto">
              {result.stdout}
            </pre>
          )}
          {result.stderr && (
            <pre className="text-[11px] font-mono text-rose-400 whitespace-pre-wrap overflow-x-auto">
              {result.stderr}
            </pre>
          )}
          {!result.compileError && !result.stdout && !result.stderr && (
            <div className="text-[11px] font-mono text-slate-500 italic">
              (Program finished with no output)
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const FormulaImage: React.FC<{ storagePath: string }> = ({ storagePath }) => {
  const navigate = useNavigate();
  const [url, setUrl] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    getStudyDocumentUrl(storagePath)
      .then((signed) => {
        if (!cancelled) setUrl(signed);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [storagePath]);

  if (!url) {
    return (
      <div className="my-2 h-24 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse flex items-center justify-center text-[11px] text-slate-400">
        Loading formula image...
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() =>
        navigate('/viewer', {
          state: {
            storagePath,
            title: 'Formula Image',
            fileType: storagePath.split('.').pop()?.toLowerCase() || 'image',
          },
        })
      }
      className="block my-2 text-left cursor-pointer focus:outline-none"
      title="Tap to view full screen"
    >
      <img
        src={url}
        alt="Formula reference"
        className="max-h-64 w-auto rounded-xl border border-slate-200 dark:border-slate-700 object-contain bg-white dark:bg-slate-950 hover:opacity-95 transition-opacity"
      />
    </button>
  );
};

interface MarkdownRendererProps {
  text: string;
  className?: string;
}

function unescapeLiquidKatex(tex: string): string {
  return tex
    .replace(/\\\\/g, '\u0000')
    .replace(/\\([_*\[\]])/g, '$1')
    .replace(/\u0000/g, '\\')
    .trim();
}

function normalizeLiquidKatex(raw: string): string {
  // Preserve fenced code blocks untouched
  const parts = raw.split(/(```[\s\S]*?```)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      return part
        .replace(/\{%-?\s*katex\s+inline\s*-?%\}([\s\S]*?)\{%-?\s*endkatex\s*-?%\}/gi, (_, inner) => {
          const cleaned = unescapeLiquidKatex(inner).replace(/\s*\n\s*/g, ' ');
          return `$${cleaned}$`;
        })
        .replace(/\{%-?\s*katex\s*-?%\}([\s\S]*?)\{%-?\s*endkatex\s*-?%\}/gi, (_, inner) => {
          const cleaned = unescapeLiquidKatex(inner);
          return `\n$$\n${cleaned}\n$$\n`;
        });
    })
    .join('');
}

function renderInline(line: string): React.ReactNode[] {
  // Split by inline code (`...`), inline math ($...$), bold (**...**), italic (*...*), or markdown links [label](url)
  const tokens = line.split(/(`[^`]+`|\$[^$\n]+?\$|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\([^)]+\))/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length >= 2) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-100 dark:bg-slate-800 text-rose-600 dark:text-rose-300 font-mono text-[11px] border border-slate-200/80 dark:border-slate-700"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith('$') && tok.endsWith('$') && tok.length >= 2) {
      return <MathText key={i} text={tok} />;
    }
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length >= 4) {
      return (
        <strong key={i} className="font-bold text-slate-900 dark:text-slate-100">
          {renderInline(tok.slice(2, -2))}
        </strong>
      );
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length >= 3) {
      return (
        <em key={i} className="italic">
          {renderInline(tok.slice(1, -1))}
        </em>
      );
    }
    const linkMatch = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={i}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-indigo-600 dark:text-indigo-400 underline hover:opacity-80"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return <MathText key={i} text={tok} />;
  });
}

/**
 * GitHub-Flavored Markdown + KaTeX math renderer.
 * Supports fenced code blocks, headings, tables, blockquotes, lists, inline code, bold, italic, and LaTeX.
 */
export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ text, className = '' }) => {
  if (!text) return null;

  const normalizedText = normalizeLiquidKatex(
    text
      .replace(/\r\n/g, '\n')
      .replace(/\\\[([\s\S]*?)\\\]/g, '$$$$$1$$$$')
      .replace(/\\\((.+?)\\\)/g, '$$$1$$')
      .replace(/^\s*(?:[-*•]|\d+\.)\s*(```.*)$/gm, '$1')
  );
  const lines = normalizedText.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block ```lang
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim() || 'code';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      blocks.push(
        <RunnableCodeBlock
          key={`code-${i}`}
          lang={lang}
          initialCode={codeLines.join('\n')}
        />
      );
      continue;
    }

    // Multi-line or standalone block math $$ ... $$
    const trimmedLine = line.trim();
    if (trimmedLine.startsWith('$$')) {
      if (trimmedLine.length > 2 && trimmedLine.endsWith('$$')) {
        blocks.push(
          <div key={`math-${i}`} className="my-2 overflow-x-auto">
            <MathText text={trimmedLine} />
          </div>
        );
        i++;
        continue;
      }
      const mathLines: string[] = [];
      const firstRest = trimmedLine.slice(2).trim();
      if (firstRest) mathLines.push(firstRest);
      i++;
      while (i < lines.length && !lines[i].trim().endsWith('$$')) {
        mathLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        const lastRest = lines[i].trim().slice(0, -2).trim();
        if (lastRest) mathLines.push(lastRest);
        i++; // skip closing $$
      }
      blocks.push(
        <div key={`math-${i}`} className="my-2 overflow-x-auto">
          <MathText text={`$$\n${mathLines.join('\n')}\n$$`} />
        </div>
      );
      continue;
    }

    // Embedded Supabase Formula Image [[formula-img:path]]
    const imgMatch = line.trim().match(/^\[\[formula-img:(.+)\]\]$/);
    if (imgMatch) {
      blocks.push(<FormulaImage key={`fimg-${i}`} storagePath={imgMatch[1].trim()} />);
      i++;
      continue;
    }

    // Standard Markdown Image ![alt](url or data:image/...)
    const mdImgMatch = line.trim().match(/^!\[([^\]]*)\]\(((?:https?:\/\/|data:image\/)[^)\s]+)\)$/);
    if (mdImgMatch) {
      const alt = mdImgMatch[1].trim();
      const src = mdImgMatch[2].trim();
      blocks.push(
        <figure key={`mdimg-${i}`} className="my-4 space-y-1.5">
          <img
            src={src}
            alt={alt || 'Article image'}
            loading="lazy"
            className="max-w-full max-h-[460px] w-auto rounded-xl border border-slate-200 dark:border-slate-700 object-contain bg-white dark:bg-slate-950"
          />
          {alt && alt !== 'Image' && (
            <figcaption className="text-[11px] opacity-65 italic">{alt}</figcaption>
          )}
        </figure>
      );
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      blocks.push(<hr key={`hr-${i}`} className="my-2.5 border-slate-200 dark:border-slate-800" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      const cls =
        level === 1
          ? 'text-sm font-extrabold text-slate-900 dark:text-slate-100 mt-3 mb-1 pb-1 border-b border-slate-200 dark:border-slate-800'
          : level === 2
            ? 'text-[13px] font-bold text-slate-900 dark:text-slate-100 mt-2.5 mb-1'
            : 'text-xs font-bold text-slate-800 dark:text-slate-200 mt-2 mb-0.5';
      const headingTextPlain = content.replace(/[*`]/g, '').trim();
      blocks.push(
        <div key={`h-${i}`} data-md-heading={headingTextPlain} className={cls}>
          {renderInline(content)}
        </div>
      );
      i++;
      continue;
    }

    // GitHub-style table
    if (line.trim().startsWith('|') && i + 1 < lines.length && /^\s*\|[\s:-]+\|/.test(lines[i + 1])) {
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(line);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead className="bg-slate-100 dark:bg-slate-800/80">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="px-2.5 py-1.5 font-bold text-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className="border-t border-slate-200/70 dark:border-slate-800">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-2.5 py-1.5 text-slate-700 dark:text-slate-300">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="my-1.5 pl-3 border-l-3 border-indigo-400 dark:border-indigo-500 text-slate-600 dark:text-slate-300 italic text-xs"
        >
          {quoteLines.map((ql, qi) => (
            <p key={qi}>{renderInline(ql)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list (* or -)
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-1.5 pl-4 list-disc space-y-1 text-xs text-slate-700 dark:text-slate-300">
          {items.map((item, ii) => (
            <li key={ii} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list (1. )
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-1.5 pl-4 list-decimal space-y-1 text-xs text-slate-700 dark:text-slate-300">
          {items.map((item, ii) => (
            <li key={ii} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Empty line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Paragraph
    blocks.push(
      <p key={`p-${i}`} className="my-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return <div className={`space-y-0.5 ${className}`}>{blocks}</div>;
};
