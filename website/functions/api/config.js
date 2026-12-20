import { json } from '../_lib/http.js';
import { validBotUsername } from '../_lib/telegram.js';

export function onRequestGet({ env }) {
  const botUsername = validBotUsername(env.TELEGRAM_BOT_USERNAME);
  const authReady = Boolean(
    env.DB &&
    env.TELEGRAM_BOT_TOKEN &&
    botUsername &&
    typeof env.SESSION_SECRET === 'string' &&
    env.SESSION_SECRET.length >= 32,
  );
  return json({
    reviewsReady: Boolean(env.DB),
    telegramLoginReady: authReady,
    botUsername: authReady ? botUsername : '',
  });
}
