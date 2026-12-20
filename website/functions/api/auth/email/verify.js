import { isSameOrigin, json, readJson } from '../../../_lib/http.js';
import { emailAuthReady, keyedHash, MAX_ATTEMPTS, takeQuota, verifyCode } from '../../../_lib/email.js';
import { createSessionCookie } from '../../../_lib/session.js';

export async function onRequestPost({ request, env }) {
  if (!isSameOrigin(request)) return json({ error: 'Недопустимый источник запроса.' }, 403);
  if (!emailAuthReady(env)) return json({ error: 'Вход по почте ещё не настроен.' }, 503);
  let body;
  try { body = await readJson(request, 1024); }
  catch (error) { return json({ error: error.message }, 400); }
  if (typeof body?.challenge !== 'string' || !/^[a-f0-9-]{36}$/.test(body.challenge) ||
      typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) {
    return json({ error: 'Введи шестизначный код из письма.' }, 400);
  }
  const now = Math.floor(Date.now() / 1000);
  const ipKey = await keyedHash(env.SESSION_SECRET, `verify-ip:${request.headers.get('CF-Connecting-IP') || 'local'}`);
  if (!await takeQuota(env.DB, ipKey, 60, now)) {
    return json({ error: 'Слишком много попыток. Попробуй через час.' }, 429, { 'Retry-After': '3600' });
  }
  // Reserve each attempt atomically, so parallel guesses cannot exceed the limit.
  const pending = await env.DB.prepare(
    'UPDATE email_login_codes SET attempts = attempts + 1 ' +
    'WHERE challenge = ? AND expires_at > ? AND attempts < ? RETURNING *',
  ).bind(body.challenge, now, MAX_ATTEMPTS).first();
  const invalid = () => json({ error: 'Код неверный, истёк или попытки закончились. Проверь код или запроси новый.' }, 400);
  if (!pending || !await verifyCode(env.SESSION_SECRET, body.challenge, body.code, pending.code_hash)) return invalid();
  const consumed = await env.DB.prepare('DELETE FROM email_login_codes WHERE challenge = ? RETURNING email')
    .bind(body.challenge).first();
  if (!consumed) return invalid();
  const user = await env.DB.prepare(
    'INSERT INTO email_users (id, email, display_name, created_at) VALUES (?, ?, ?, ?) ' +
    'ON CONFLICT(email) DO UPDATE SET display_name = excluded.display_name RETURNING id, display_name',
  ).bind(crypto.randomUUID(), pending.email, pending.display_name, now).first();
  const cookie = await createSessionCookie({ provider: 'email', id: user.id, name: user.display_name }, env.SESSION_SECRET);
  return json({ user: { name: user.display_name } }, 200, { 'Set-Cookie': cookie });
}
