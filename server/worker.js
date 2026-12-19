const JAMENDO_URL = 'https://api.jamendo.com/v3.0/tracks/';
const CACHE_VERSION = '3';
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 90;
const buckets = new Map();

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function responseWithCors(response) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function json(data, status = 200, extraHeaders = {}) {
  return responseWithCors(new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  }));
}

function allowRequest(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const now = Date.now();
  const bucket = buckets.get(ip);

  if (!bucket || now - bucket.started > WINDOW_MS) {
    buckets.set(ip, { started: now, count: 1 });
    return true;
  }

  bucket.count += 1;
  if (buckets.size > 10_000) {
    for (const [key, value] of buckets) {
      if (now - value.started > WINDOW_MS) buckets.delete(key);
    }
  }
  return bucket.count <= MAX_REQUESTS_PER_WINDOW;
}

function numberParam(value, fallback, min, max) {
  const parsed = Number.parseInt(value || '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return responseWithCors(new Response(null, { status: 204 }));
    }

    if (request.method !== 'GET') {
      return json({ error: 'Method not allowed' }, 405);
    }

    if (url.pathname === '/health') {
      return json({ ok: true, configured: Boolean(env.JAMENDO_CLIENT_ID) });
    }

    if (url.pathname !== '/v1/tracks') {
      return json({ error: 'Not found' }, 404);
    }

    if (!allowRequest(request)) {
      return json({ error: 'Too many requests' }, 429, { 'Retry-After': '60' });
    }

    if (!env.JAMENDO_CLIENT_ID) {
      return json({ error: 'Jamendo is not configured on the server' }, 503);
    }

    const cacheUrl = new URL(url);
    cacheUrl.searchParams.set('_cache', CACHE_VERSION);
    const cacheKey = new Request(cacheUrl.toString(), request);
    const cache = globalThis.caches?.default;
    if (cache) {
      const cached = await cache.match(cacheKey);
      if (cached) return responseWithCors(cached);
    }

    const query = (url.searchParams.get('query') || '').trim().slice(0, 120);
    const tag = (url.searchParams.get('tag') || '').trim().slice(0, 40);
    const sort = url.searchParams.get('sort') === 'popular' ? 'popular' : 'latest';
    const limit = numberParam(url.searchParams.get('limit'), 30, 1, 50);
    const offset = numberParam(url.searchParams.get('offset'), 0, 0, 10_000);

    const params = new URLSearchParams({
      client_id: env.JAMENDO_CLIENT_ID,
      format: 'json',
      limit: String(limit),
      offset: String(offset),
      type: 'single albumtrack',
      include: 'musicinfo',
      audioformat: 'mp32',
      imagesize: '300',
      order: query ? 'relevance' : sort === 'popular' ? 'popularity_week' : 'releasedate_desc',
    });

    if (query) params.set('search', query);
    else params.set('groupby', 'artist_id');
    if (tag) params.set('tags', tag);

    let data;
    try {
      const upstream = await fetch(`${JAMENDO_URL}?${params.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      if (!upstream.ok) return json({ error: `Jamendo HTTP ${upstream.status}` }, 502);
      data = await upstream.json();
    } catch {
      return json({ error: 'Jamendo is unavailable' }, 502);
    }

    if (data?.headers?.status !== 'success') {
      return json({ error: data?.headers?.error_message || 'Jamendo API error' }, 502);
    }

    if (data.headers.next) {
      const nextParams = new URLSearchParams({
        limit: String(limit),
        offset: String(offset + limit),
      });
      if (query) nextParams.set('query', query);
      else nextParams.set('sort', sort);
      if (tag) nextParams.set('tag', tag);
      data.headers.next = `${url.origin}/v1/tracks?${nextParams.toString()}`;
    }

    const body = JSON.stringify(data);
    if (body.includes(env.JAMENDO_CLIENT_ID)) {
      return json({ error: 'Unsafe upstream response' }, 502);
    }

    const response = json(data, 200, { 'Cache-Control': 'public, max-age=300' });
    if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  },
};