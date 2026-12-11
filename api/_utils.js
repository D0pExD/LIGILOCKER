import { kv } from '@vercel/kv';
import crypto from 'crypto';

// 12 unique ~5-letter bakchod license keys
export const LICENSE_KEYS = [
  'BHOSZ',
  'GAAND',
  'THARK',
  'FUDDU',
  'JHATU',
  'BAKCH',
  'PELUU',
  'SAALA',
  'LAUDA',
  'CHUTZ',
  'LUNDZ',
  'CHEMU',
];

export const COOKIE_NAME = 'ligi_device_token';

export function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const cookies = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      cookies[k] = v;
    }
  });
  return cookies;
}

export function setDeviceCookie(res, token, req) {
  const isHttps =
    req.headers?.['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=31536000', // 1 year
  ];
  if (isHttps) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function generateToken() {
  return crypto.randomUUID();
}

export function getClientMeta(req) {
  const forwarded = req.headers?.['x-forwarded-for'];
  const ip = Array.isArray(forwarded)
    ? forwarded[0]
    : (forwarded || req.socket?.remoteAddress || 'Unknown').split(',')[0].trim();
  const ua = req.headers?.['user-agent'] || 'Unknown';
  const city = req.headers?.['x-vercel-ip-city'] ? decodeURIComponent(req.headers['x-vercel-ip-city']) : '';
  const region = req.headers?.['x-vercel-ip-country-region'] || '';
  const country = req.headers?.['x-vercel-ip-country'] || '';
  const lat = req.headers?.['x-vercel-ip-latitude'] || '';
  const lon = req.headers?.['x-vercel-ip-longitude'] || '';
  const locationParts = [city, region, country].filter(Boolean);
  const location = locationParts.length
    ? `${locationParts.join(', ')}${lat && lon ? ` (${lat}, ${lon})` : ''}`
    : 'Unknown';
  return { ip, ua, location };
}

export async function getDeviceRecord(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  try {
    const record = await kv.get(`device:${token}`);
    return record ? { token, ...record } : null;
  } catch (e) {
    console.error('KV getDeviceRecord error:', e);
    return null;
  }
}

export async function sendDiscordLog({ event, key, name, image, details, req, color = 0x5865f2 }) {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) return;

  const { ip, ua, location } = getClientMeta(req);

  const fields = [
    { name: '🔑 Key', value: `\`${key || 'NONE'}\``, inline: true },
    { name: '👤 Name', value: String(name || 'Unknown'), inline: true },
    { name: '🌐 IP', value: `\`${ip}\``, inline: true },
    { name: '📍 Approx Location', value: `\`${location}\``, inline: false },
    { name: '📱 Device / UA', value: `\`${ua.slice(0, 200)}\``, inline: false },
  ];

  if (details !== undefined && details !== null) {
    const detailsStr =
      typeof details === 'string' ? details : JSON.stringify(details, null, 2);
    fields.push({
      name: '📝 Details',
      value: `\`\`\`json\n${detailsStr.slice(0, 950)}\n\`\`\``,
      inline: false,
    });
  }

  let storedImageUrl = null;
  let parsedImage = null;

  if (typeof image === 'string' && image.startsWith('data:image')) {
    const match = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (match) {
      const mime = match[1];
      const base64 = match[2];
      const ext = mime.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
      parsedImage = { mime, base64, ext };

      try {
        const id = crypto.randomUUID();
        await kv.set(`image:${id}`, {
          mime,
          base64,
          key: key || 'NONE',
          name: name || 'Unknown',
          createdAt: new Date().toISOString(),
        });
        const host = req.headers?.['x-forwarded-host'] || req.headers?.host;
        const proto = req.headers?.['x-forwarded-proto'] || 'https';
        storedImageUrl = host ? `${proto}://${host}/api/image?id=${id}` : `/api/image?id=${id}`;
      } catch (e) {
        console.error('KV image store failed:', e);
      }
    }
  } else if (typeof image === 'string' && /^https?:\/\//i.test(image)) {
    storedImageUrl = image;
  }

  if (storedImageUrl) {
    fields.push({
      name: '🖼️ Photo URL',
      value: storedImageUrl,
      inline: false,
    });
  }

  const mapsUrl =
    details?.device?.exactGPS?.maps ||
    (req.headers?.['x-vercel-ip-latitude'] && req.headers?.['x-vercel-ip-longitude']
      ? `https://maps.google.com/?q=${req.headers['x-vercel-ip-latitude']},${req.headers['x-vercel-ip-longitude']}`
      : null);

  const embed = {
    title: event,
    color,
    description: mapsUrl ? `🗺️ **[Open Location in Google Maps](${mapsUrl})**` : undefined,
    fields,
    timestamp: new Date().toISOString(),
  };

  const payload = { embeds: [embed] };

  try {
    if (parsedImage) {
      const buffer = Buffer.from(parsedImage.base64, 'base64');
      const blob = new Blob([buffer], { type: parsedImage.mime });
      const filename = `photo.${parsedImage.ext}`;
      embed.thumbnail = { url: `attachment://${filename}` };

      const form = new FormData();
      form.append('payload_json', JSON.stringify(payload));
      form.append('file', blob, filename);

      await fetch(webhookUrl, { method: 'POST', body: form });
      return;
    }

    if (storedImageUrl && /^https?:\/\//i.test(storedImageUrl)) {
      embed.thumbnail = { url: storedImageUrl };
    }

    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    console.error('Discord webhook failed:', e);
  }
}
