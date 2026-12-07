/**
 * Lightweight bidirectional Markdown <-> Semantic HTML converter
 * for the Visual Text Editor (WYSIWYG) so users can edit documents
 * directly as formatted text rather than raw Markdown syntax.
 */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}

function formatInlineMdToHtml(text: string): string {
  // Protect inline code spans first
  const codeSpans: string[] = [];
  let out = text.replace(/`([^`\n]+)`/g, (_m, code) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  out = escapeHtml(out);

  // Links [label](url)
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, url) => {
    const safeUrl = /^(https?:|mailto:|\/|#)/i.test(url.trim()) ? url.trim() : '#';
    return `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  // Bold **text** or __text__
  out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__(.+?)__/g, '<strong>$1</strong>');

  // Strikethrough ~~text~~
  out = out.replace(/~~(.+?)~~/g, '<del>$1</del>');

  // Italic *text* or _text_
  out = out.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');
  out = out.replace(/(?<!\w)_([^_\n]+)_(?!\w)/g, '<em>$1</em>');

  // Restore inline code spans
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_m, idxStr) => codeSpans[Number(idxStr)] || '');
  return out;
}

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('|') && trimmed.includes('|', 1);
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|')) return false;
  const cells = trimmed.replace(/^\||\|$/g, '').split('|');
  return cells.length > 0 && cells.every((c) => /^\s*:?-{2,}:?\s*$/.test(c));
}

function parseTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());
}

export function markdownToHtml(md: string): string {
  const normalized = (md || '').replace(/\r\n/g, '\n');
  if (!normalized.trim()) return '<p><br></p>';

  const lines = normalized.split('\n');
  const htmlParts: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Blank line
    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block ```lang
    const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || '';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing ```
      htmlParts.push(
        `<pre data-lang="${escapeAttr(lang)}"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      htmlParts.push('<hr />');
      i++;
      continue;
    }

    // Heading # ... ######
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      htmlParts.push(`<h${level}>${formatInlineMdToHtml(headingMatch[2])}</h${level}>`);
      i++;
      continue;
    }

    // Markdown table
    if (i + 1 < lines.length && isTableRow(line) && isTableSeparator(lines[i + 1])) {
      const headers = parseTableCells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(parseTableCells(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers
        .map((h) => `<th>${formatInlineMdToHtml(h)}</th>`)
        .join('')}</tr></thead>`;
      const tbody =
        rows.length > 0
          ? `<tbody>${rows
              .map(
                (r) =>
                  `<tr>${headers
                    .map((_, colIdx) => `<td>${formatInlineMdToHtml(r[colIdx] || '')}</td>`)
                    .join('')}</tr>`
              )
              .join('')}</tbody>`
          : '';
      htmlParts.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      htmlParts.push(
        `<blockquote><p>${quoteLines.map((q) => formatInlineMdToHtml(q)).join('<br />')}</p></blockquote>`
      );
      continue;
    }

    // Unordered list (- , * )
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const itemText = lines[i].trim().replace(/^[-*+]\s+/, '');
        items.push(`<li>${formatInlineMdToHtml(itemText)}</li>`);
        i++;
      }
      htmlParts.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list (1. )
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const itemText = lines[i].trim().replace(/^\d+\.\s+/, '');
        items.push(`<li>${formatInlineMdToHtml(itemText)}</li>`);
        i++;
      }
      htmlParts.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,6}\s|```|>|[-*+]\s|\d+\.\s|-{3,}$|\*{3,}$)/.test(lines[i].trim()) &&
      !(i + 1 < lines.length && isTableRow(lines[i]) && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    if (paraLines.length > 0) {
      htmlParts.push(`<p>${paraLines.map((p) => formatInlineMdToHtml(p)).join('<br />')}</p>`);
    } else {
      i++;
    }
  }

  return htmlParts.join('\n') || '<p><br></p>';
}

function serializeInlineChildren(node: Node): string {
  let result = '';
  node.childNodes.forEach((child) => {
    result += serializeNodeToMd(child, true);
  });
  return result;
}

function serializeTableToMd(tableEl: HTMLElement): string {
  const rows: string[][] = [];
  tableEl.querySelectorAll('tr').forEach((tr) => {
    const cells: string[] = [];
    tr.querySelectorAll('th, td').forEach((cell) => {
      cells.push(serializeInlineChildren(cell).replace(/\n+/g, ' ').trim());
    });
    if (cells.length > 0) rows.push(cells);
  });
  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  const padRow = (r: string[]) =>
    `| ${Array.from({ length: colCount }, (_, i) => r[i] || '').join(' | ')} |`;
  const lines = [
    padRow(rows[0]),
    `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`,
    ...rows.slice(1).map(padRow),
  ];
  return `\n\n${lines.join('\n')}\n\n`;
}

function serializeNodeToMd(node: Node, inline = false): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent || '').replace(/\u00a0/g, ' ');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();

  switch (tag) {
    case 'BR':
      return inline ? '\n' : '\n';
    case 'HR':
      return '\n\n---\n\n';
    case 'STRONG':
    case 'B': {
      const inner = serializeInlineChildren(el).trim();
      return inner ? `**${inner}**` : '';
    }
    case 'EM':
    case 'I': {
      const inner = serializeInlineChildren(el).trim();
      return inner ? `*${inner}*` : '';
    }
    case 'DEL':
    case 'S':
    case 'STRIKE': {
      const inner = serializeInlineChildren(el).trim();
      return inner ? `~~${inner}~~` : '';
    }
    case 'U': {
      const inner = serializeInlineChildren(el).trim();
      return inner ? `<u>${inner}</u>` : '';
    }
    case 'CODE': {
      if (el.parentElement?.tagName.toUpperCase() === 'PRE') {
        return el.textContent || '';
      }
      const inner = (el.textContent || '').replace(/`/g, "'");
      return inner ? `\`${inner}\`` : '';
    }
    case 'PRE': {
      const lang = el.getAttribute('data-lang') || '';
      const code = el.textContent || '';
      return `\n\n\`\`\`${lang}\n${code.replace(/\n$/, '')}\n\`\`\`\n\n`;
    }
    case 'A': {
      const href = el.getAttribute('href') || '#';
      const label = serializeInlineChildren(el).trim() || href;
      return `[${label}](${href})`;
    }
    case 'H1':
    case 'H2':
    case 'H3':
    case 'H4':
    case 'H5':
    case 'H6': {
      const level = Number(tag.slice(1));
      const inner = serializeInlineChildren(el).replace(/\n+/g, ' ').trim();
      return inner ? `\n\n${'#'.repeat(level)} ${inner}\n\n` : '';
    }
    case 'BLOCKQUOTE': {
      const inner = serializeInlineChildren(el).trim();
      if (!inner) return '';
      const quoted = inner
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n');
      return `\n\n${quoted}\n\n`;
    }
    case 'UL': {
      const items: string[] = [];
      el.childNodes.forEach((child) => {
        if (child.nodeType === Node.ELEMENT_NODE && (child as HTMLElement).tagName.toUpperCase() === 'LI') {
          const text = serializeInlineChildren(child).replace(/\n+$/, '').trim();
          items.push(`- ${text}`);
        }
      });
      return items.length > 0 ? `\n\n${items.join('\n')}\n\n` : '';
    }
    case 'OL': {
      const items: string[] = [];
      let idx = 1;
      el.childNodes.forEach((child) => {
        if (child.nodeType === Node.ELEMENT_NODE && (child as HTMLElement).tagName.toUpperCase() === 'LI') {
          const text = serializeInlineChildren(child).replace(/\n+$/, '').trim();
          items.push(`${idx}. ${text}`);
          idx++;
        }
      });
      return items.length > 0 ? `\n\n${items.join('\n')}\n\n` : '';
    }
    case 'TABLE':
      return serializeTableToMd(el);
    case 'P':
    case 'DIV': {
      let inner = '';
      el.childNodes.forEach((c) => {
        inner += serializeNodeToMd(c, true);
      });
      const cleaned = inner.replace(/\n{3,}/g, '\n\n').trim();
      if (!cleaned) return '\n';
      return inline ? `${cleaned}\n` : `\n\n${cleaned}\n\n`;
    }
    default: {
      let inner = '';
      el.childNodes.forEach((c) => {
        inner += serializeNodeToMd(c, inline);
      });
      return inner;
    }
  }
}

export function htmlToMarkdown(html: string): string {
  if (!html || typeof DOMParser === 'undefined') return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  let out = '';
  doc.body.childNodes.forEach((node) => {
    out += serializeNodeToMd(node, false);
  });
  return out
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
