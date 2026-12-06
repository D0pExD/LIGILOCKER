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
  return { ip, ua };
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

  const { ip, ua } = getClientMeta(req);

  const fields = [
    { name: '🔑 Key', value: `\`${key || 'NONE'}\``, inline: true },
    { name: '👤 Name', value: String(name || 'Unknown'), inline: true },
    { name: '🌐 IP', value: `\`${ip}\``, inline: true },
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

  const embed = {
    title: event,
    color,
    fields,
    timestamp: new Date().toISOString(),
  };

  if (typeof image === 'string' && /^https?:\/\//i.test(image)) {
    embed.thumbnail = { url: image };
  } else if (typeof image === 'string' && image.startsWith('data:image')) {
    fields.push({ name: '🖼️ Image', value: 'Base64 image present', inline: true });
  }

  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds: [embed] }),
    });
  } catch (e) {
    console.error('Discord webhook failed:', e);
  }
}
