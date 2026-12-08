import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfConvertResult {
  title: string;
  markdown: string;
  pageCount: number;
  originalBytes: number;
  markdownBytes: number;
  savedPct: number;
}

interface TextItemLike {
  str: string;
  transform: number[];
  height?: number;
  hasEOL?: boolean;
}

/**
 * Converts a PDF File into clean, compact Markdown in-browser using pdfjs-dist.
 * Preserves headings (via font size inference), bullet lists, and page breaks.
 */
export async function convertPdfToMarkdown(
  file: File,
  onProgress?: (page: number, total: number) => void
): Promise<PdfConvertResult> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const totalPages = pdf.numPages;

  // Sample font sizes from first few pages to estimate body font size
  const fontSizes: number[] = [];
  const sampleCount = Math.min(totalPages, 5);
  for (let p = 1; p <= sampleCount; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    for (const item of content.items as TextItemLike[]) {
      const text = (item.str || '').trim();
      if (!text) continue;
      const h = Math.abs(item.transform?.[3] || item.height || 10);
      if (h > 4 && h < 72) fontSizes.push(Math.round(h * 10) / 10);
    }
  }

  fontSizes.sort((a, b) => a - b);
  const bodySize = fontSizes.length > 0 ? fontSizes[Math.floor(fontSizes.length * 0.5)] : 11;

  const pageMarkdowns: string[] = [];

  for (let p = 1; p <= totalPages; p++) {
    onProgress?.(p, totalPages);
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const items = content.items as TextItemLike[];

    // Group items into visual lines by Y coordinate
    const lines: Array<{ y: number; text: string; maxFont: number }> = [];
    for (const item of items) {
      const str = item.str ?? '';
      if (!str.trim() && !item.hasEOL) continue;
      const y = Math.round((item.transform?.[5] ?? 0) * 2) / 2;
      const h = Math.abs(item.transform?.[3] || item.height || bodySize);

      const existing = lines.find((l) => Math.abs(l.y - y) <= 2.5);
      if (existing) {
        existing.text += (existing.text.endsWith(' ') || str.startsWith(' ') ? '' : ' ') + str;
        existing.maxFont = Math.max(existing.maxFont, h);
      } else {
        lines.push({ y, text: str, maxFont: h });
      }
    }

    // Sort top-to-bottom (higher Y is higher on page in PDF coordinates)
    lines.sort((a, b) => b.y - a.y);

    const mdLines: string[] = [];
    let paragraphBuf = '';

    const flushParagraph = () => {
      if (paragraphBuf.trim()) {
        mdLines.push(paragraphBuf.trim());
        paragraphBuf = '';
      }
    };

    for (const line of lines) {
      const clean = line.text.replace(/\s+/g, ' ').trim();
      if (!clean) {
        flushParagraph();
        continue;
      }

      // Skip standalone page numbers
      if (/^(page\s*)?\d{1,4}$/i.test(clean)) continue;

      // Heading detection based on font ratio vs median body size
      const ratio = line.maxFont / Math.max(1, bodySize);
      if (ratio >= 1.55 && clean.length <= 120) {
        flushParagraph();
        mdLines.push(`\n# ${clean}\n`);
        continue;
      }
      if (ratio >= 1.25 && clean.length <= 140) {
        flushParagraph();
        mdLines.push(`\n## ${clean}\n`);
        continue;
      }

      // Bullet / numbered list detection
      if (/^[•●▪◦‣-]\s+/.test(clean)) {
        flushParagraph();
        mdLines.push(`- ${clean.replace(/^[•●▪◦‣-]\s+/, '')}`);
        continue;
      }
      if (/^\d+[.)]\s+/.test(clean)) {
        flushParagraph();
        mdLines.push(clean.replace(/^(\d+)\)\s+/, '$1. '));
        continue;
      }

      // Merge hyphenated or wrapped prose lines
      if (paragraphBuf.endsWith('-')) {
        paragraphBuf = paragraphBuf.slice(0, -1) + clean;
      } else {
        paragraphBuf += (paragraphBuf ? ' ' : '') + clean;
      }

      // Flush on sentence end if line looks complete
      if (/[.?!:]$/.test(clean) && clean.length < 95) {
        flushParagraph();
      }
    }

    flushParagraph();
    const extracted = mdLines.join('\n').trim();
    if (extracted.length >= 25) {
      pageMarkdowns.push(extracted);
    } else {
      // Scanned / handwritten PDF page (no selectable text): render to canvas & OCR via Gemini or embed image
      try {
        const viewport = page.getViewport({ scale: 1.35 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          const base64Data = dataUrl.split(',')[1] || '';

          let ocrMarkdown = '';
          const geminiKey = (
            (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) ||
            localStorage.getItem('avdhut_gemini_key_v1') ||
            ''
          ).trim();

          if (geminiKey && base64Data) {
            try {
              if (geminiKey.startsWith('AQ.')) {
                const resp = await fetch(
                  `https://generativelanguage.googleapis.com/v1beta/interactions?key=${encodeURIComponent(geminiKey)}`,
                  {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      model: 'gemini-3.5-flash-lite',
                      input: [
                        { type: 'text', text: 'Transcribe these handwritten/slide GATE class notes into clean, well-structured Markdown with headings, formulas ($...$), and code blocks.' },
                        { type: 'image', data: base64Data, mime_type: 'image/jpeg' },
                      ],
                    }),
                  }
                );
                if (resp.ok) {
                  const json = await resp.json();
                  const steps = Array.isArray(json?.steps) ? json.steps : [];
                  const modelStep = [...steps].reverse().find((s: { type?: string }) => s?.type === 'model_output');
                  ocrMarkdown = modelStep?.content?.[0]?.text?.trim() || '';
                }
              }
            } catch {
              // fall back to embedded page image
            }
          }

          if (ocrMarkdown.length >= 20) {
            pageMarkdowns.push(`### Page ${p}\n\n${ocrMarkdown}`);
          } else {
            pageMarkdowns.push(`### Page ${p}\n\n![Page ${p}](${dataUrl})`);
          }
        }
      } catch {
        // ignore page render failure
      }
    }
  }

  const baseTitle = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || 'Converted Book';
  const markdown = `# ${baseTitle}\n\n${pageMarkdowns.join('\n\n---\n\n')}`.trim();
  const markdownBytes = new TextEncoder().encode(markdown).length;
  const originalBytes = file.size;
  const savedPct = originalBytes > 0 ? Math.max(0, Math.round((1 - markdownBytes / originalBytes) * 100)) : 0;

  return {
    title: baseTitle,
    markdown,
    pageCount: totalPages,
    originalBytes,
    markdownBytes,
    savedPct,
  };
}
