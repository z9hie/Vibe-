import { isSameOrigin, json, readJson } from '../_lib/http.js';
import { getSession } from '../_lib/session.js';

const REVIEW_LIMIT = 800;

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ error: 'Отзывы ещё не настроены.' }, 503);
  const [summary, result] = await Promise.all([
    env.DB.prepare(
      'SELECT COUNT(*) AS total, COALESCE(ROUND(AVG(rating), 1), 0) AS average, ' +
      'COALESCE(SUM(CASE WHEN rating >= 4 THEN 1 ELSE 0 END), 0) AS positive, ' +
      'COALESCE(SUM(CASE WHEN rating <= 2 THEN 1 ELSE 0 END), 0) AS negative FROM reviews',
    ).first(),
    env.DB.prepare(
      'SELECT display_name, rating, comment, created_at, updated_at ' +
      'FROM reviews ORDER BY updated_at DESC LIMIT 40',
    ).all(),
  ]);
  return json({ summary, reviews: result.results || [] });
}

export async function onRequestPost({ request, env }) {
  if (!isSameOrigin(request)) return json({ error: 'Недопустимый источник запроса.' }, 403);
  if (!env.DB) return json({ error: 'Отзывы ещё не настроены.' }, 503);
  const session = await getSession(request, env.SESSION_SECRET);
  if (!session) return json({ error: 'Войди через Telegram, чтобы оставить отзыв.' }, 401);

  let body;
  try {
    body = await readJson(request, 4096);
  } catch (error) {
    return json({ error: error.message }, 400);
  }
  const rating = Number(body?.rating);
  const comment = typeof body?.comment === 'string'
    ? body.comment.replace(/\u0000/g, '').trim()
    : '';
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return json({ error: 'Выбери оценку от 1 до 5.' }, 400);
  }
  if (comment.length > REVIEW_LIMIT) return json({ error: 'Отзыв должен быть короче 800 символов.' }, 400);

  await env.DB.prepare(
      'INSERT INTO reviews (provider, provider_user_id, display_name, rating, comment, created_at, updated_at) ' +
      'VALUES (?, ?, ?, ?, ?, unixepoch(), unixepoch()) ' +
    'ON CONFLICT(provider, provider_user_id) DO UPDATE SET ' +
      'display_name = excluded.display_name, rating = excluded.rating, ' +
    'comment = excluded.comment, updated_at = unixepoch()',
  ).bind('telegram', session.id, session.name, rating, comment).run();
  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  if (!isSameOrigin(request)) return json({ error: 'Недопустимый источник запроса.' }, 403);
  if (!env.DB) return json({ error: 'Отзывы ещё не настроены.' }, 503);
  const session = await getSession(request, env.SESSION_SECRET);
  if (!session) return json({ error: 'Войди через Telegram, чтобы управлять отзывом.' }, 401);
  await env.DB.prepare('DELETE FROM reviews WHERE provider = ? AND provider_user_id = ?')
    .bind('telegram', session.id).run();
  return json({ ok: true });
}
