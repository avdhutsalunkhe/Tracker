import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MathText } from './MathText';
import { MermaidBlock } from './MermaidBlock';
import { getStudyDocumentUrl } from '../../lib/studyDocuments';
import { executeCode, CodeRunResult, SupportedLanguage } from '../../lib/codeRunner';
import { Play, Copy, Check, Loader2, Terminal, X, Info, Lightbulb, AlertTriangle } from 'lucide-react';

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
    <div className="my-4 rounded-xl overflow-hidden border border-slate-800/90 bg-[#0d1117] text-slate-100 shadow-sm">
      <div className="px-3.5 py-2 bg-[#161b22] border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex items-center gap-1.5" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
          </span>
          <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-slate-300 px-2 py-0.5 rounded-md bg-white/[0.06]">
            {lang}
          </span>
        </div>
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
          className="w-full p-4 bg-[#0d1117] text-slate-100 text-[12.5px] sm:text-[13px] leading-relaxed font-mono focus:outline-none resize-y"
        />
      ) : (
        <pre
          className="p-4 overflow-x-auto text-[12.5px] sm:text-[13px] leading-relaxed font-mono text-slate-100"
          style={{ whiteSpace: 'pre', overflowX: 'auto' }}
        >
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
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-slate-200/75 dark:bg-white/[0.09] text-slate-900 dark:text-amber-200 font-mono text-[0.86em] font-medium"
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
      if (lang.toLowerCase() === 'mermaid') {
        blocks.push(
          <MermaidBlock key={`mermaid-${i}`} code={codeLines.join('\n')} />
        );
      } else {
        blocks.push(
          <RunnableCodeBlock
            key={`code-${i}`}
            lang={lang}
            initialCode={codeLines.join('\n')}
          />
        );
      }
      continue;
    }

    // Inline <svg> ... </svg> diagram support (sanitized)
    if (line.trim().toLowerCase().startsWith('<svg')) {
      const svgLines: string[] = [line];
      if (!line.toLowerCase().includes('</svg>')) {
        i++;
        while (i < lines.length && !lines[i].toLowerCase().includes('</svg>')) {
          svgLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) svgLines.push(lines[i]);
      }
      i++;
      const cleanSvg = svgLines
        .join('\n')
        .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
        .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
      blocks.push(
        <div
          key={`svg-${i}`}
          className="my-4 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-x-auto flex justify-center [&_svg]:max-w-full [&_svg]:h-auto"
          dangerouslySetInnerHTML={{ __html: cleanSvg }}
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

    // Standard Markdown Image ![alt](url, relative path, or data:image/...)
    const mdImgMatch = line.trim().match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (mdImgMatch) {
      const alt = mdImgMatch[1].trim();
      const src = mdImgMatch[2].trim();
      blocks.push(
        <figure key={`mdimg-${i}`} className="my-4 space-y-1.5">
          <img
            src={src}
            alt={alt || 'Article image'}
            loading="lazy"
            className="max-w-full h-auto max-h-[460px] w-auto rounded-xl border border-slate-200 dark:border-slate-700 object-contain bg-white dark:bg-slate-950"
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
      blocks.push(<hr key={`hr-${i}`} className="my-5 border-slate-200/80 dark:border-slate-800" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      const headingTextPlain = content.replace(/[*`]/g, '').trim();
      if (level === 1) {
        blocks.push(
          <h1
            key={`h-${i}`}
            data-md-heading={headingTextPlain}
            className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50 mt-6 mb-3 pb-2 border-b border-slate-200 dark:border-slate-800"
          >
            {renderInline(content)}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={`h-${i}`}
            data-md-heading={headingTextPlain}
            className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-6 mb-2.5 flex items-center gap-2.5"
          >
            <span className="w-1 h-5 rounded-full bg-indigo-500 shrink-0" aria-hidden="true" />
            <span>{renderInline(content)}</span>
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3
            key={`h-${i}`}
            data-md-heading={headingTextPlain}
            className="text-[15px] sm:text-base font-bold text-slate-800 dark:text-slate-100 mt-4 mb-1.5"
          >
            {renderInline(content)}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={`h-${i}`}
            data-md-heading={headingTextPlain}
            className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mt-3 mb-1"
          >
            {renderInline(content)}
          </h4>
        );
      }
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
        <div key={`tbl-${i}`} className="my-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-slate-100/90 dark:bg-white/[0.04]">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="px-4 py-2.5 font-bold text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className="border-t border-slate-200/70 dark:border-slate-800/80 hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition-colors">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-4 py-2.5 text-slate-700 dark:text-slate-300 leading-relaxed">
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

    // Blockquote / Smart Callout Card
    if (line.trim().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const firstLine = quoteLines[0] || '';
      const isWarn = /^(?:\*\*)?(?:warning|caution|trap|pitfall)(?:\*\*)?:/i.test(firstLine);
      const isTip = /^(?:\*\*)?(?:tip|key|takeaway|important|formula)(?:\*\*)?:/i.test(firstLine);
      const isNote = /^(?:\*\*)?(?:note|info|source|remember)(?:\*\*)?:/i.test(firstLine);

      const boxTone = isWarn
        ? 'border-rose-500 bg-rose-500/10 text-rose-900 dark:text-rose-200'
        : isTip
        ? 'border-amber-500 bg-amber-500/10 text-amber-950 dark:text-amber-100'
        : 'border-indigo-500 bg-indigo-500/[0.07] text-slate-700 dark:text-slate-200';

      const CalloutIcon = isWarn ? AlertTriangle : isTip ? Lightbulb : Info;

      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className={`my-3.5 px-4 py-3 rounded-r-xl border-l-4 text-[13.5px] sm:text-[14px] leading-relaxed flex items-start gap-2.5 ${boxTone}`}
        >
          {(isWarn || isTip || isNote) && (
            <CalloutIcon className="w-4 h-4 shrink-0 mt-1 opacity-85" />
          )}
          <div className="space-y-1 min-w-0 flex-1">
            {quoteLines.map((ql, qi) => (
              <p key={qi}>{renderInline(ql)}</p>
            ))}
          </div>
        </blockquote>
      );
      continue;
    }

    // Unordered list (* or -), supporting nested sub-items & task checkboxes
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: Array<{ text: string; nested: boolean; checked?: boolean }> = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        const raw = lines[i];
        const indentMatch = raw.match(/^(\s*)/);
        const nested = (indentMatch?.[1]?.length || 0) >= 2;
        let body = raw.replace(/^\s*[-*•]\s+/, '');
        let checked: boolean | undefined;
        if (/^\[x\]\s+/i.test(body)) {
          checked = true;
          body = body.replace(/^\[x\]\s+/i, '');
        } else if (/^\[\s\]\s+/.test(body)) {
          checked = false;
          body = body.replace(/^\[\s\]\s+/, '');
        }
        items.push({ text: body, nested, checked });
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-3 pl-5 list-disc space-y-2 text-[14.5px] sm:text-[15px] text-slate-700 dark:text-slate-300">
          {items.map((item, ii) => (
            <li
              key={ii}
              className={`leading-[1.75] ${
                item.nested ? 'ml-5 list-[circle]' : ''
              } ${item.checked !== undefined ? 'list-none -ml-4 flex items-start gap-2' : ''}`}
            >
              {item.checked !== undefined && (
                <input
                  type="checkbox"
                  checked={item.checked}
                  readOnly
                  className="mt-1.5 accent-indigo-600 rounded"
                />
              )}
              <span>{renderInline(item.text)}</span>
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
        <ol key={`ol-${i}`} className="my-3 pl-5 list-decimal space-y-2 text-[14.5px] sm:text-[15px] text-slate-700 dark:text-slate-300">
          {items.map((item, ii) => (
            <li key={ii} className="leading-[1.75] pl-1">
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
      <p key={`p-${i}`} className="my-2 text-[14.5px] sm:text-[15px] text-slate-700 dark:text-slate-300 leading-[1.75]">
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return <div className={`space-y-1 ${className}`}>{blocks}</div>;
};
