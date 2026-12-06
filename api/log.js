import { getDeviceRecord, sendDiscordLog } from './_utils.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { event, details, name, image } = req.body || {};
    const record = await getDeviceRecord(req);

    await sendDiscordLog({
      event: event || '📌 App Activity',
      key: record?.key || 'UNVERIFIED',
      name: name || record?.name || 'Unknown',
      image,
      details,
      req,
      color: 0x5865f2,
    });

    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('Log error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
