function decodeHtml(str: string): string {
  return str
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

function resolveUrl(raw: string, baseUrl: string): string {
  const cleaned = decodeHtml(raw || '').trim();
  if (!cleaned || cleaned.startsWith('data:')) return '';
  try {
    return new URL(cleaned, baseUrl).href;
  } catch {
    return '';
  }
}

function inlineHtmlToMd(html: string, baseUrl: string): string {
  let out = html;
  // Images inside inline html
  out = out.replace(/<img\b[^>]*>/gi, (tag) => {
    const srcMatch =
      tag.match(/\bdata-src=["']([^"']+)["']/i) ||
      tag.match(/\bsrc=["']([^"']+)["']/i);
    const altMatch = tag.match(/\balt=["']([^"']*)["']/i);
    const abs = srcMatch ? resolveUrl(srcMatch[1], baseUrl) : '';
    if (!abs) return '';
    const alt = decodeHtml(altMatch?.[1] || 'Image').replace(/[\[\]]/g, '').trim();
    return `\n\n![${alt}](${abs})\n\n`;
  });
  // Links
  out = out.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, text) => {
    const abs = resolveUrl(href, baseUrl);
    const label = decodeHtml(text.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (!abs || !label) return label;
    return `[${label}](${abs})`;
  });
  // Bold / Italic / Code
  out = out
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, c) => `**${c.replace(/<[^>]+>/g, '').trim()}**`)
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, c) => `*${c.replace(/<[^>]+>/g, '').trim()}*`)
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_m, c) => `\`${decodeHtml(c.replace(/<[^>]+>/g, '')).trim()}\``);

  return decodeHtml(out.replace(/<[^>]+>/g, '')).replace(/[ \t]+/g, ' ').trim();
}

function htmlToCleanMarkdown(html: string, baseUrl: string): { title: string; markdown: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtml(titleMatch[1].replace(/<[^>]+>/g, '')).trim() : 'Article';

  const ogImgMatch =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
    html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
  const heroImg = ogImgMatch ? resolveUrl(ogImgMatch[1], baseUrl) : '';

  const articleMatch =
    html.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
    html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  let body = articleMatch ? articleMatch[1] : html;

  body = body
    .replace(/<(script|style|noscript|svg|nav|footer|header|aside|iframe|form|button)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_m, inner) => {
      const langMatch = inner.match(/language-([a-zA-Z0-9_+-]+)/i);
      const lang = langMatch ? langMatch[1] : '';
      const code = decodeHtml(inner.replace(/<[^>]+>/g, '')).trim();
      return `\n\n\`\`\`${lang}\n${code}\n\`\`\`\n\n`;
    })
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_m, t) => `\n\n# ${inlineHtmlToMd(t, baseUrl)}\n\n`)
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_m, t) => `\n\n## ${inlineHtmlToMd(t, baseUrl)}\n\n`)
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_m, t) => `\n\n### ${inlineHtmlToMd(t, baseUrl)}\n\n`)
    .replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, (_m, t) => `\n\n#### ${inlineHtmlToMd(t, baseUrl)}\n\n`)
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, t) => `\n\n> ${inlineHtmlToMd(t, baseUrl)}\n\n`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, t) => `\n- ${inlineHtmlToMd(t, baseUrl)}`)
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_m, t) => {
      const clean = inlineHtmlToMd(t, baseUrl);
      return clean ? `\n\n${clean}\n\n` : '';
    });

  // Catch any standalone <img> tags outside <p>
  body = body.replace(/<img\b[^>]*>/gi, (tag) => {
    const srcMatch =
      tag.match(/\bdata-src=["']([^"']+)["']/i) ||
      tag.match(/\bsrc=["']([^"']+)["']/i);
    const altMatch = tag.match(/\balt=["']([^"']*)["']/i);
    const abs = srcMatch ? resolveUrl(srcMatch[1], baseUrl) : '';
    if (!abs) return '';
    const alt = decodeHtml(altMatch?.[1] || 'Image').replace(/[\[\]]/g, '').trim();
    return `\n\n![${alt}](${abs})\n\n`;
  });

  let markdown = decodeHtml(body.replace(/<[^>]+>/g, ''))
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (heroImg && !markdown.includes(heroImg)) {
    markdown = `![${title}](${heroImg})\n\n${markdown}`;
  }

  return { title, markdown };
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const url = String(req.query?.url || '').trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      res.status(400).json({ error: 'Valid http(s) URL is required.' });
      return;
    }

    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; GATETrackerReader/1.0)',
        Accept: 'text/html,application/xhtml+xml,text/plain',
      },
    });

    if (!resp.ok) {
      res.status(resp.status).json({ error: `Could not load article (${resp.status}).` });
      return;
    }

    const html = await resp.text();
    const { title, markdown } = htmlToCleanMarkdown(html, url);

    if (!markdown || markdown.length < 40) {
      res.status(200).json({
        ok: true,
        title,
        markdown: `# ${title}\n\nThis site uses client-side rendering or blocks automated text extraction.\n\n[Open Original Article](${url})`,
      });
      return;
    }

    res.status(200).json({ ok: true, title, markdown });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to extract article.' });
  }
}
