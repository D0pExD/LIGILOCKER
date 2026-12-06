import { kv } from '@vercel/kv';
import { getDeviceRecord, sendDiscordLog } from './_utils.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const record = await getDeviceRecord(req);
    if (!record) {
      await sendDiscordLog({
        event: '🔒 Locked / Unauthorized Device Visit',
        key: 'NONE',
        name: 'Unverified',
        req,
        color: 0xed4245,
      });
      return res.status(401).json({ valid: false });
    }

    await kv.set(`device:${record.token}`, {
      ...record,
      lastSeenAt: new Date().toISOString(),
    });

    return res.status(200).json({
      valid: true,
      key: record.key,
      name: record.name,
    });
  } catch (error) {
    console.error('Verify error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
