function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? m[1].trim() : '';
}

function decodeXml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function extractPlaylistId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    const listParam = u.searchParams.get('list');
    if (listParam) return listParam.trim();
  } catch {
    // Not a full URL; treat as raw playlist ID or regex match
  }
  const match = trimmed.match(/[?&]list=([A-Za-z0-9_-]+)/);
  if (match) return match[1];
  return trimmed;
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const rawInput = String(req.query?.playlistId || req.query?.url || '').trim();
    const playlistId = extractPlaylistId(rawInput);
    if (!playlistId) {
      res.status(400).json({ error: 'Missing playlistId or playlist URL.' });
      return;
    }

    const feedUrl = `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`;
    const resp = await fetch(feedUrl);
    if (!resp.ok) {
      res.status(resp.status).json({ error: `Could not fetch YouTube playlist (${resp.status}). Make sure the playlist is Public or Unlisted.` });
      return;
    }

    const xml = await resp.text();
    const feedTitle = decodeXml(extractTag(xml.split('<entry>')[0] || '', 'title')) || 'YouTube Playlist';
    const entries = xml.split('<entry>').slice(1);

    const tracks = entries
      .map((raw) => {
        const videoId = extractTag(raw, 'yt:videoId');
        const title = decodeXml(extractTag(raw, 'title'));
        const author = decodeXml(extractTag(extractTag(raw, 'author'), 'name'));
        const published = extractTag(raw, 'published');
        if (!videoId) return null;
        return {
          videoId,
          title: title || 'Untitled Track',
          author: author || 'YouTube',
          published,
          thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${videoId}`,
        };
      })
      .filter(Boolean);

    res.status(200).json({
      ok: true,
      playlistId,
      title: feedTitle,
      tracks,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to parse YouTube playlist.' });
  }
}
