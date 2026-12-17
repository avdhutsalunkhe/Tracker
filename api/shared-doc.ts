import { MongoClient } from 'mongodb';

let cachedClientPromise: Promise<MongoClient> | null = null;

function sanitizeMongoUri(raw: string): string {
  const m = raw.match(/^(mongodb(?:\+srv)?:\/\/)([^:]+):(.+)@([^@/]+.*)$/i);
  if (!m) return raw;
  const [, proto, user, pass, rest] = m;
  const safePass = pass.includes('%40') ? pass : encodeURIComponent(pass);
  return `${proto}${encodeURIComponent(decodeURIComponent(user))}:${safePass}@${rest}`;
}

function getMongoClient(): Promise<MongoClient> {
  const rawUri = (process.env.MONGODB_URI || '').trim();
  if (!rawUri) {
    throw new Error('MONGODB_URI is not set');
  }
  const uri = sanitizeMongoUri(rawUri);
  if (!cachedClientPromise) {
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000,
      autoSelectFamily: false,
    });
    cachedClientPromise = client.connect().catch((err) => {
      cachedClientPromise = null;
      throw err;
    });
  }
  return cachedClientPromise;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const client = await getMongoClient();
    const db = client.db((process.env.MONGODB_DB || 'tracker_trading').trim());
    const col = db.collection('shared_personal_docs');

    if (req.method === 'GET') {
      const id = String(req.query?.id || '').trim();
      if (!id) return res.status(400).json({ error: 'Missing id' });
      const doc = await col.findOne({ docId: id }, { projection: { _id: 0 } });
      if (!doc) return res.status(404).json({ error: 'Document not found' });
      return res.status(200).json({ ok: true, doc });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const docId = String(body.id || body.docId || '').trim();
      const title = String(body.title || 'Untitled Document').slice(0, 300);
      const content = String(body.content || '');
      const themeId = String(body.themeId || 'auto');
      if (!docId || !content) {
        return res.status(400).json({ error: 'id and content are required' });
      }
      const record = {
        docId,
        id: docId,
        title,
        content,
        themeId,
        updatedAt: new Date().toISOString(),
      };
      await col.updateOne({ docId }, { $set: record }, { upsert: true });
      return res.status(200).json({ ok: true, doc: record });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
}
