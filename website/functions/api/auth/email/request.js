import { isSameOrigin, json, readJson } from '../../../_lib/http.js';
import { CODE_SECONDS, RESEND_SECONDS, cleanDisplayName, emailAuthReady, generateCode, keyedHash, normalizeEmail, sendLoginEmail, takeQuota } from '../../../_lib/email.js';

export async function onRequestPost({ request, env }) {
  if (!isSameOrigin(request)) return json({ error: 'Недопустимый источник запроса.' }, 403);
  if (!emailAuthReady(env)) return json({ error: 'Вход по почте ещё не настроен.' }, 503);
  let body;
  try { body = await readJson(request, 2048); }
  catch (error) { return json({ error: error.message }, 400); }
  const email = normalizeEmail(body?.email);
  if (!email) return json({ error: 'Введи корректный email.' }, 400);
  const name = cleanDisplayName(body?.name);
  if (!name) return json({ error: 'Укажи имя для публикации отзывов.' }, 400);
  const now = Math.floor(Date.now() / 1000);
  // Cloudflare overwrites CF-Connecting-IP at the edge. Never trust X-Forwarded-For.
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const ipKey = await keyedHash(env.SESSION_SECRET, `send-ip:${ip}`);
  const emailKey = await keyedHash(env.SESSION_SECRET, `send-email:${email}`);
  if (!await takeQuota(env.DB, ipKey, 20, now) || !await takeQuota(env.DB, emailKey, 5, now)) {
    return json({ error: 'Слишком много писем. Попробуй через час.' }, 429, { 'Retry-After': '3600' });
  }
  const challenge = crypto.randomUUID();
  const code = generateCode();
  const hash = await keyedHash(env.SESSION_SECRET, `code:${challenge}:${code}`);
  const pending = await env.DB.prepare(
    'INSERT INTO email_login_codes (email, challenge, code_hash, display_name, attempts, expires_at, sent_at) ' +
    'VALUES (?, ?, ?, ?, 0, ?, ?) ON CONFLICT(email) DO UPDATE SET ' +
    'challenge = excluded.challenge, code_hash = excluded.code_hash, display_name = excluded.display_name, ' +
    'attempts = 0, expires_at = excluded.expires_at, sent_at = excluded.sent_at ' +
    'WHERE sent_at <= ? RETURNING challenge',
  ).bind(email, challenge, hash, name, now + CODE_SECONDS, now, now - RESEND_SECONDS).first();
  if (!pending) return json({ error: 'Повторное письмо можно запросить через минуту.' }, 429, { 'Retry-After': String(RESEND_SECONDS) });
  try {
    await sendLoginEmail(env, email, code, challenge);
  } catch {
    await env.DB.prepare('DELETE FROM email_login_codes WHERE challenge = ?').bind(challenge).run();
    return json({ error: 'Не удалось отправить письмо. Попробуй позже.' }, 502);
  }
  // Bounded cleanup, including unused addresses that never completed login.
  await env.DB.batch([
    env.DB.prepare('DELETE FROM email_login_codes WHERE email IN (SELECT email FROM email_login_codes WHERE expires_at < ? LIMIT 100)').bind(now),
    env.DB.prepare('DELETE FROM email_rate_limits WHERE key IN (SELECT key FROM email_rate_limits WHERE resets_at < ? LIMIT 100)').bind(now),
  ]);
  return json({ ok: true, challenge, expiresIn: CODE_SECONDS, retryAfter: RESEND_SECONDS });
}
