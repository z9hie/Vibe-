import { isSameOrigin, json, readJson } from '../../_lib/http.js';
import { createSessionCookie } from '../../_lib/session.js';
import { validBotUsername, verifyTelegramUser } from '../../_lib/telegram.js';

export async function onRequestPost({ request, env }) {
  if (!isSameOrigin(request)) return json({ error: 'Недопустимый источник запроса.' }, 403);
  const botUsername = validBotUsername(env.TELEGRAM_BOT_USERNAME);
  if (!env.TELEGRAM_BOT_TOKEN || !env.SESSION_SECRET || !env.DB || !botUsername) {
    return json({ error: 'Вход через Telegram ещё не настроен.' }, 503);
  }

  let body;
  try {
    body = await readJson(request);
  } catch (error) {
    return json({ error: error.message }, 400);
  }
  const user = await verifyTelegramUser(body?.user, env.TELEGRAM_BOT_TOKEN);
  if (!user) return json({ error: 'Не удалось подтвердить Telegram-аккаунт. Попробуй войти ещё раз.' }, 401);

  try {
    const sessionCookie = await createSessionCookie(user, env.SESSION_SECRET);
    return json({ user: { name: user.name } }, 200, { 'set-cookie': sessionCookie });
  } catch {
    return json({ error: 'Не удалось создать сессию.' }, 503);
  }
}
