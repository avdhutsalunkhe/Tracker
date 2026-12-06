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

function stripTags(html: string): string {
  return decodeHtml(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function htmlToCleanMarkdown(html: string): { title: string; markdown: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : 'Article';

  // Prefer <article> or <main> if present
  const articleMatch =
    html.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
    html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  let body = articleMatch ? articleMatch[1] : html;

  body = body
    .replace(/<(script|style|noscript|svg|nav|footer|header|aside|iframe)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi, (_m, code) => {
      return `\n\n\`\`\`\n${decodeHtml(code.replace(/<[^>]+>/g, '')).trim()}\n\`\`\`\n\n`;
    })
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_m, t) => `\n\n# ${stripTags(t)}\n\n`)
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_m, t) => `\n\n## ${stripTags(t)}\n\n`)
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_m, t) => `\n\n### ${stripTags(t)}\n\n`)
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, t) => `\n\n> ${stripTags(t)}\n\n`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, t) => `\n- ${stripTags(t)}`)
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_m, t) => {
      const clean = stripTags(t);
      return clean ? `\n\n${clean}\n\n` : '';
    });

  const markdown = decodeHtml(body.replace(/<[^>]+>/g, ''))
    .replace(/\n{3,}/g, '\n\n')
    .trim();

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
    const { title, markdown } = htmlToCleanMarkdown(html);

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
