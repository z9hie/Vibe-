const encoder = new TextEncoder();
export const CODE_SECONDS = 10 * 60;
export const RESEND_SECONDS = 60;
export const MAX_ATTEMPTS = 5;

export function normalizeEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email)) return null;
  const local = email.split('@')[0];
  return local.length <= 64 && !local.startsWith('.') && !local.endsWith('.') && !local.includes('..') ? email : null;
}

export function cleanDisplayName(value) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
    : '';
}

export function emailAuthReady(env) {
  return Boolean(env.DB && env.RESEND_API_KEY && env.EMAIL_FROM &&
    typeof env.SESSION_SECRET === 'string' && env.SESSION_SECRET.length >= 32);
}

async function key(secret, usage) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, usage);
}

export async function keyedHash(secret, value) {
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', await key(secret, ['sign']), encoder.encode(value)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function verifyCode(secret, challenge, code, hash) {
  const bytes = Uint8Array.from(hash.match(/.{2}/g), (pair) => Number.parseInt(pair, 16));
  return crypto.subtle.verify('HMAC', await key(secret, ['verify']), bytes, encoder.encode(`code:${challenge}:${code}`));
}

export function generateCode() {
  const buffer = new Uint32Array(1);
  do { crypto.getRandomValues(buffer); } while (buffer[0] >= 4294000000);
  return String(buffer[0] % 1000000).padStart(6, '0');
}

// Atomic UPSERT: simultaneous requests share the same hourly quota.
export async function takeQuota(db, quotaKey, limit, now) {
  const row = await db.prepare(
    'INSERT INTO email_rate_limits (key, count, resets_at) VALUES (?, 1, ?) ' +
    'ON CONFLICT(key) DO UPDATE SET ' +
    'count = CASE WHEN resets_at <= ? THEN 1 ELSE count + 1 END, ' +
    'resets_at = CASE WHEN resets_at <= ? THEN excluded.resets_at ELSE resets_at END ' +
    'WHERE resets_at <= ? OR count < ? RETURNING key',
  ).bind(quotaKey, now + 3600, now, now, now, limit).first();
  return Boolean(row);
}

export async function sendLoginEmail(env, email, code, challenge) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `login/${challenge}`,
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [email],
      subject: 'Код входа в VibePlayer',
      text: `Твой код входа в VibePlayer: ${code}\n\nКод действует 10 минут. Никому его не сообщай.\nЕсли ты не запрашивал вход на vibecodrs.tech, просто проигнорируй письмо.`,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('Email delivery failed');
  await response.body?.cancel();
}
