import { kv } from '@vercel/kv';
import {
  LICENSE_KEYS,
  generateToken,
  setDeviceCookie,
  sendDiscordLog,
} from './_utils.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { key, name, image, details } = req.body || {};
    const normalizedKey = String(key || '').trim().toUpperCase();

    if (!normalizedKey || !LICENSE_KEYS.includes(normalizedKey)) {
      await sendDiscordLog({
        event: '❌ Invalid License Key Attempt',
        key: normalizedKey || 'EMPTY',
        name,
        image,
        details,
        req,
        color: 0xed4245,
      });
      return res.status(403).json({ error: 'Invalid license key.' });
    }

    const existing = await kv.get(`license:${normalizedKey}`);
    if (existing && existing.used) {
      await sendDiscordLog({
        event: '🚨 Blocked Reuse Attempt (Key Already Used)',
        key: normalizedKey,
        name: name || existing.name,
        image,
        details: { attemptedName: name, originalOwner: existing.name },
        req,
        color: 0xff9900,
      });
      return res
        .status(403)
        .json({ error: 'This key is already locked to another device.' });
    }

    const deviceToken = generateToken();
    const now = new Date().toISOString();

    await kv.set(`license:${normalizedKey}`, {
      used: true,
      deviceToken,
      name: name || 'Unknown',
      details: details || null,
      activatedAt: now,
    });

    await kv.set(`device:${deviceToken}`, {
      key: normalizedKey,
      name: name || 'Unknown',
      activatedAt: now,
      lastSeenAt: now,
    });

    setDeviceCookie(res, deviceToken, req);

    await sendDiscordLog({
      event: '✅ New Device Activated',
      key: normalizedKey,
      name: name || 'Unknown',
      image,
      details,
      req,
      color: 0x57f287,
    });

    return res.status(200).json({
      ok: true,
      key: normalizedKey,
      name: name || 'Unknown',
    });
  } catch (error) {
    console.error('Activate error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
