import { isSameOrigin, json } from '../../_lib/http.js';
import { clearSessionCookie } from '../../_lib/session.js';

export function onRequestPost({ request }) {
  if (!isSameOrigin(request)) return json({ error: 'Недопустимый источник запроса.' }, 403);
  return json({ ok: true }, 200, { 'set-cookie': clearSessionCookie() });
}
