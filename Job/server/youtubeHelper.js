const YT_REGEX = /https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=[\w-]+[^\s]*|shorts\/[\w-]+[^\s]*)|youtu\.be\/[\w-]+[^\s]*)/gi;

export function extractYouTubeUrls(text) {
  if (!text) return [];
  const matches = text.match(YT_REGEX) || [];
  return Array.from(new Set(matches)).slice(0, 5);
}

/**
 * Fetches a YouTube watch page (free, keyless) and extracts the video title,
 * full description (where job apply links & eligibility live), and external URLs.
 */
export async function fetchYouTubeJobContext(url) {
  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!resp.ok) return null;
    const html = await resp.text();

    let title = '';
    let description = '';

    // Parse ytInitialPlayerResponse JSON for exact shortDescription & title
    const marker = 'var ytInitialPlayerResponse = ';
    const idx = html.indexOf(marker);
    if (idx !== -1) {
      const slice = html.slice(idx + marker.length);
      const endIdx = slice.indexOf(';</script>');
      if (endIdx !== -1) {
        try {
          const playerJson = JSON.parse(slice.slice(0, endIdx));
          title = playerJson?.videoDetails?.title || '';
          description = playerJson?.videoDetails?.shortDescription || '';
        } catch {
          // fallback to regex below
        }
      }
    }

    if (!description) {
      const m = html.match(/"shortDescription":"((?:\\.|[^"\\])*)"/);
      if (m?.[1]) {
        try {
          description = JSON.parse(`"${m[1]}"`);
        } catch {
          description = m[1];
        }
      }
    }

    if (!title) {
      const tm = html.match(/<title>([^<]+)<\/title>/i);
      if (tm?.[1]) title = tm[1].replace(/\s*-\s*YouTube\s*$/i, '').trim();
    }

    const urls = Array.from(
      new Set((description.match(/https?:\/\/[^\s)"'<>]+/gi) || []).filter((u) => !u.includes('youtube.com')))
    ).slice(0, 8);

    if (!title && !description) return null;
    return {
      url,
      title,
      description: description.slice(0, 2500),
      extractedLinks: urls,
    };
  } catch {
    return null;
  }
}

export async function enrichMessagesWithYouTube(batches) {
  const enriched = [];
  for (const batch of batches) {
    const outMessages = [];
    for (const msg of batch.messages || []) {
      const ytUrls = extractYouTubeUrls(msg);
      if (ytUrls.length === 0) {
        outMessages.push(msg);
        continue;
      }
      const ytContexts = [];
      for (const yUrl of ytUrls) {
        const info = await fetchYouTubeJobContext(yUrl);
        if (info) {
          ytContexts.push(
            `[YouTube Video Analysis: ${info.url}]\nTitle: ${info.title}\nExtracted Links: ${info.extractedLinks.join(', ') || 'None'}\nDescription:\n${info.description}`
          );
        }
      }
      outMessages.push(
        ytContexts.length ? `${msg}\n\n${ytContexts.join('\n\n')}` : msg
      );
    }
    enriched.push({ ...batch, messages: outMessages });
  }
  return enriched;
}
