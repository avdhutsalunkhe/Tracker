import React, { useEffect, useId, useState } from 'react';
import { AlertTriangle, Check, Copy, Maximize2, Minimize2, ZoomIn, ZoomOut } from 'lucide-react';

interface MermaidBlockProps {
  code: string;
}

function sanitizeSvg(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

export const MermaidBlock: React.FC<MermaidBlockProps> = ({ code }) => {
  const uniqueId = useId().replace(/:/g, '_');
  const [svgHtml, setSvgHtml] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );
  const [zoom, setZoom] = useState<number>(1);
  const [expanded, setExpanded] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  // Watch app dark/light theme changes live
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mod = await import('mermaid');
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: isDark ? 'dark' : 'default',
          fontFamily: 'ui-sans-serif, system-ui, -apple-system, sans-serif',
        });
        const renderId = `mermaid_${uniqueId}_${isDark ? 'd' : 'l'}_${Date.now()}`;
        const { svg } = await mermaid.render(renderId, code.trim());
        if (!cancelled) {
          setSvgHtml(sanitizeSvg(svg));
          setErrorMsg(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Invalid Mermaid diagram syntax';
          setErrorMsg(msg);
          setSvgHtml('');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, isDark, uniqueId]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (errorMsg) {
    return (
      <div className="my-3 rounded-xl overflow-hidden border border-amber-500/40 bg-amber-500/5">
        <div className="px-3 py-2 bg-amber-500/15 border-b border-amber-500/25 flex items-center justify-between gap-2 text-xs text-amber-700 dark:text-amber-300">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            Mermaid syntax warning — showing raw diagram source
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
            title="Copy source"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>
        <pre
          className="p-3.5 overflow-x-auto text-xs font-mono text-slate-800 dark:text-slate-200"
          style={{ whiteSpace: 'pre', overflowX: 'auto' }}
        >
          <code>{code}</code>
        </pre>
      </div>
    );
  }

  return (
    <>
      <div className="my-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1117] overflow-hidden shadow-xs">
        <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            Mermaid Diagram
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
              title="Zoom out"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] font-mono text-slate-500 min-w-[36px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
              title="Zoom in"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleCopy}
              title="Copy Mermaid source"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setExpanded(true)}
              title="Expand diagram"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div
          className="p-4 overflow-x-auto cursor-zoom-in flex justify-center"
          onClick={() => setExpanded(true)}
          title="Click to expand diagram"
        >
          {svgHtml ? (
            <div
              className="inline-block origin-top transition-transform [&_svg]:max-w-full [&_svg]:h-auto"
              style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
              dangerouslySetInnerHTML={{ __html: svgHtml }}
            />
          ) : (
            <div className="py-6 text-xs text-slate-400">Rendering diagram...</div>
          )}
        </div>
      </div>

      {/* Click-to-Expand Fullscreen Modal */}
      {expanded && svgHtml && (
        <div
          className="fixed inset-0 z-[95] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setExpanded(false)}
        >
          <div
            className="w-full max-w-5xl max-h-[90vh] rounded-2xl bg-white dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
                Expanded Diagram
              </span>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-rose-500"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            </div>
            <div
              className="flex-1 overflow-auto p-6 flex items-center justify-center [&_svg]:max-w-full [&_svg]:h-auto"
              dangerouslySetInnerHTML={{ __html: svgHtml }}
            />
          </div>
        </div>
      )}
    </>
  );
};
