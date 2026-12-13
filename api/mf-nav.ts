export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const q = String(req.query?.q || '').trim();
  const code = String(req.query?.code || '').trim();

  if (!q && !code) {
    res.status(400).json({ error: 'Provide ?code=<schemeCode> or ?q=<searchQuery>' });
    return;
  }

  const targetUrl = q
    ? `https://api.mfapi.in/mf/search?q=${encodeURIComponent(q)}`
    : `https://api.mfapi.in/mf/${encodeURIComponent(code)}`;

  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TrackerApp/1.0)',
        Accept: 'application/json',
      },
    });
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: `MFAPI returned HTTP ${upstream.status}` });
      return;
    }
    const data = await upstream.json();
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.status(200).json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to reach MFAPI.in' });
  }
}
