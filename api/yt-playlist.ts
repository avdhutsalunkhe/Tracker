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

function parseYouTubeInput(input: string): { playlistId: string; videoId: string } {
  const trimmed = input.trim();
  if (!trimmed) return { playlistId: '', videoId: '' };

  let playlistId = '';
  let videoId = '';

  try {
    const u = new URL(trimmed);
    playlistId = u.searchParams.get('list')?.trim() || '';
    videoId = u.searchParams.get('v')?.trim() || '';
    if (!videoId && u.hostname.includes('youtu.be')) {
      videoId = u.pathname.replace(/^\//, '').split('/')[0] || '';
    }
    if (!videoId && u.pathname.includes('/shorts/')) {
      videoId = u.pathname.split('/shorts/')[1]?.split('/')[0] || '';
    }
    return { playlistId, videoId };
  } catch {
    // Raw ID (playlist IDs usually start with PL/UU/OL/FL, video IDs are 11 chars)
    if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
      return { playlistId: '', videoId: trimmed };
    }
    return { playlistId: trimmed, videoId: '' };
  }
}

async function fetchSingleVideoTrack(videoId: string) {
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  let title = `YouTube Video (${videoId})`;
  let author = 'YouTube';
  try {
    const oembedResp = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`
    );
    if (oembedResp.ok) {
      const meta = await oembedResp.json();
      if (meta?.title) title = meta.title;
      if (meta?.author_name) author = meta.author_name;
    }
  } catch {
    // fallback to default title
  }
  return {
    videoId,
    title,
    author,
    published: '',
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    url: watchUrl,
  };
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const rawInput = String(req.query?.playlistId || req.query?.url || '').trim();
    const { playlistId, videoId } = parseYouTubeInput(rawInput);

    if (!playlistId && !videoId) {
      res.status(400).json({ error: 'Please paste a valid YouTube Playlist URL or Video URL.' });
      return;
    }

    // If only a single video URL was pasted (watch?v=... or youtu.be/...), play it directly
    if (!playlistId && videoId) {
      const track = await fetchSingleVideoTrack(videoId);
      res.status(200).json({
        ok: true,
        playlistId: videoId,
        title: track.title,
        tracks: [track],
      });
      return;
    }

    const feedUrl = `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`;
    const resp = await fetch(feedUrl);
    if (!resp.ok) {
      // Fallback: if URL also had a video ID (e.g. Mix playlist RD...), play that video
      if (videoId) {
        const track = await fetchSingleVideoTrack(videoId);
        res.status(200).json({
          ok: true,
          playlistId: videoId,
          title: track.title,
          tracks: [track],
        });
        return;
      }
      res.status(resp.status).json({
        error: `Could not fetch playlist (${resp.status}). Make sure it is a Public or Unlisted YouTube Playlist (URL with list=PL...), not a Private playlist or YouTube Mix.`,
      });
      return;
    }

    const xml = await resp.text();
    const feedTitle = decodeXml(extractTag(xml.split('<entry>')[0] || '', 'title')) || 'YouTube Playlist';
    const entries = xml.split('<entry>').slice(1);

    const tracks = entries
      .map((raw) => {
        const vid = extractTag(raw, 'yt:videoId');
        const title = decodeXml(extractTag(raw, 'title'));
        const author = decodeXml(extractTag(extractTag(raw, 'author'), 'name'));
        const published = extractTag(raw, 'published');
        if (!vid) return null;
        return {
          videoId: vid,
          title: title || 'Untitled Track',
          author: author || 'YouTube',
          published,
          thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${vid}`,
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
