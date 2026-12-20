import * as config from './functions/api/config.js';
import * as me from './functions/api/me.js';
import * as reviews from './functions/api/reviews.js';
import * as emailRequest from './functions/api/auth/email/request.js';
import * as emailVerify from './functions/api/auth/email/verify.js';
import * as logout from './functions/api/auth/logout.js';
import { json } from './functions/_lib/http.js';

const routes = {
  '/api/config': { GET: config.onRequestGet },
  '/api/me': { GET: me.onRequestGet },
  '/api/reviews': {
    GET: reviews.onRequestGet,
    POST: reviews.onRequestPost,
    DELETE: reviews.onRequestDelete,
  },
  '/api/auth/email/request': { POST: emailRequest.onRequestPost },
  '/api/auth/email/verify': { POST: emailVerify.onRequestPost },
  '/api/auth/logout': { POST: logout.onRequestPost },
};

export default {
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;
    if (pathname !== '/api' && !pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }
    const route = routes[pathname];
    if (!route) return json({ error: 'Не найдено.' }, 404);
    const handler = route[request.method];
    if (!handler) {
      return json({ error: 'Метод не поддерживается.' }, 405, {
        Allow: Object.keys(route).join(', '),
      });
    }
    try {
      return await handler({ request, env });
    } catch (error) {
      console.error('API request failed:', pathname, error);
      return json({ error: 'Временная ошибка сервера. Попробуй позже.' }, 500);
    }
  },
};
