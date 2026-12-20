import { json } from '../_lib/http.js';
import { emailAuthReady } from '../_lib/email.js';

export function onRequestGet({ env }) {
  return json({
    reviewsReady: Boolean(env.DB),
    emailLoginReady: emailAuthReady(env),
  });
}
