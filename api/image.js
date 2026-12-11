import { kv } from '@vercel/kv';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query || {};
  if (!id || typeof id !== 'string') {
    return res.status(400).json({ error: 'Missing image id' });
  }

  try {
    const record = await kv.get(`image:${id}`);
    if (!record || !record.base64) {
      return res.status(404).json({ error: 'Image not found' });
    }

    const buffer = Buffer.from(record.base64, 'base64');
    res.setHeader('Content-Type', record.mime || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.status(200).send(buffer);
  } catch (error) {
    console.error('Image fetch error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
