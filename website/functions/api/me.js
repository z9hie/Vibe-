import { getSession } from '../_lib/session.js';
import { json } from '../_lib/http.js';

export async function onRequestGet({ request, env }) {
  const session = await getSession(request, env.SESSION_SECRET);
  if (!session) return json({ user: null, review: null });
  if (!env.DB) return json({ user: { name: session.name }, review: null });

  const review = await env.DB.prepare(
    'SELECT rating, comment FROM reviews WHERE provider = ? AND provider_user_id = ?',
  ).bind(session.provider, session.id).first();
  return json({
    user: { name: session.name },
    review: review ? { rating: review.rating, comment: review.comment } : null,
  });
}
