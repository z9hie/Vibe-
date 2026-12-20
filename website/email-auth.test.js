import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from './worker.js';
import { cleanDisplayName, generateCode, normalizeEmail } from './functions/_lib/email.js';
import { readJson } from './functions/_lib/http.js';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('./migrations/0001_reviews.sql', import.meta.url), 'utf8'));
  // An existing review must survive the schema change.
  sqlite.exec("INSERT INTO reviews (provider, provider_user_id, display_name, rating, created_at, updated_at) VALUES ('telegram', '42', 'Слушатель', 4, 1, 1)");
  sqlite.exec(readFileSync(new URL('./migrations/0002_email_auth.sql', import.meta.url), 'utf8'));
  return {
    sqlite,
    prepare(sql) {
      let args = [];
      const statement = {
        bind(...values) { args = values; return statement; },
        async first() { return sqlite.prepare(sql).get(...args) || null; },
        async all() { return { results: sqlite.prepare(sql).all(...args) }; },
        async run() { return sqlite.prepare(sql).run(...args); },
      };
      return statement;
    },
    batch(statements) { return Promise.all(statements.map((statement) => statement.run())); },
  };
}

function environment() {
  return {
    DB: database(),
    SESSION_SECRET: 'local-test-secret-not-used-in-production-123456',
    RESEND_API_KEY: 'test-only',
    EMAIL_FROM: 'VibePlayer <login@example.com>',
  };
}

function call(env, path, body, cookie) {
  return worker.fetch(new Request(`https://example.com${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Origin: 'https://example.com', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }), env);
}

test('email addresses and public names are normalized', () => {
  assert.equal(normalizeEmail(' User@Example.com '), 'user@example.com');
  assert.equal(normalizeEmail('not-an-email'), null);
  assert.equal(normalizeEmail('a\r\n@example.com'), null);
  assert.equal(normalizeEmail('a..b@example.com'), null);
  assert.equal(cleanDisplayName('  Имя\n Фамилия  '), 'Имя Фамилия');
  assert.match(generateCode(), /^\d{6}$/);
});

test('request body limit works without Content-Length', async () => {
  const request = new Request('https://example.com', { method: 'POST', body: JSON.stringify({ text: 'я'.repeat(100) }) });
  await assert.rejects(readJson(request, 32), /Слишком большой запрос/);
});

test('email login and review lifecycle with real SQL migrations', async (t) => {
  const env = environment();
  t.after(() => env.DB.sqlite.close());
  let deliveredCode;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    const mail = JSON.parse(options.body);
    assert.deepEqual(mail.to, ['user@example.com']);
    deliveredCode = mail.text.match(/\b\d{6}\b/)[0];
    return new Response('{"id":"test-message"}', { status: 200 });
  });
  assert.equal((await (await call(env, '/api/config')).json()).emailLoginReady, true);
  const sent = await call(env, '/api/auth/email/request', { email: 'User@Example.com', name: 'Музыкант' });
  assert.equal(sent.status, 200);
  const { challenge } = await sent.json();
  const stored = env.DB.sqlite.prepare('SELECT * FROM email_login_codes').get();
  assert.notEqual(stored.code_hash, deliveredCode);
  const repeated = await call(env, '/api/auth/email/request', { email: 'user@example.com', name: 'Музыкант' });
  assert.equal(repeated.status, 429);
  const loggedIn = await call(env, '/api/auth/email/verify', { challenge, code: deliveredCode });
  assert.equal(loggedIn.status, 200);
  const setCookie = loggedIn.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly; Secure; SameSite=Lax/);
  const cookie = setCookie.split(';')[0];
  const account = await (await call(env, '/api/me', undefined, cookie)).json();
  assert.deepEqual(account, { user: { name: 'Музыкант' }, review: null });
  assert.equal((await call(env, '/api/auth/email/verify', { challenge, code: deliveredCode })).status, 400);
  assert.equal((await call(env, '/api/reviews', { rating: 5, comment: 'Очень удобно' }, cookie)).status, 200);
  assert.equal((await call(env, '/api/reviews', { rating: 4, comment: 'Обновил отзыв' }, cookie)).status, 200);
  assert.equal(env.DB.sqlite.prepare("SELECT COUNT(*) AS count FROM reviews WHERE provider = 'email'").get().count, 1);
  const feed = await (await call(env, '/api/reviews')).json();
  assert.equal(feed.summary.total, 2);
  assert.equal(feed.reviews.some((review) => review.display_name === 'Слушатель'), true);
  assert.equal(JSON.stringify(feed).includes('user@example.com'), false);
  const deleted = await worker.fetch(new Request('https://example.com/api/reviews', {
    method: 'DELETE', headers: { Origin: 'https://example.com', Cookie: cookie },
  }), env);
  assert.equal(deleted.status, 200);
  assert.equal(env.DB.sqlite.prepare("SELECT COUNT(*) AS count FROM reviews WHERE provider = 'telegram'").get().count, 1);
  const logout = await call(env, '/api/auth/logout', {}, cookie);
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
});

test('expired codes and exhausted attempts require a new email', async (t) => {
  const env = environment();
  t.after(() => env.DB.sqlite.close());
  let code;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    code = JSON.parse(options.body).text.match(/\b\d{6}\b/)[0];
    return new Response('{}');
  });
  const { challenge } = await (await call(env, '/api/auth/email/request', { email: 'user@example.com', name: 'Имя' })).json();
  env.DB.sqlite.prepare('UPDATE email_login_codes SET expires_at = 1').run();
  assert.equal((await call(env, '/api/auth/email/verify', { challenge, code })).status, 400);
  env.DB.sqlite.prepare('UPDATE email_login_codes SET expires_at = ?, attempts = 5').run(Math.floor(Date.now() / 1000) + 600);
  assert.equal((await call(env, '/api/auth/email/verify', { challenge, code })).status, 400);
});

test('failed email delivery removes the pending code', async (t) => {
  const env = environment();
  t.after(() => env.DB.sqlite.close());
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 503 }));
  assert.equal((await call(env, '/api/auth/email/request', { email: 'user@example.com', name: 'Имя' })).status, 502);
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS count FROM email_login_codes').get().count, 0);
});

test('unconfigured mail and anonymous review writes are rejected', async (t) => {
  const env = environment();
  t.after(() => env.DB.sqlite.close());
  assert.equal((await call(env, '/api/reviews', { rating: 5 })).status, 401);
  delete env.RESEND_API_KEY;
  assert.equal((await call(env, '/api/auth/email/request', { email: 'user@example.com', name: 'Имя' })).status, 503);
});

test('five wrong codes exhaust a challenge and email quotas block more messages', async (t) => {
  const env = environment();
  t.after(() => env.DB.sqlite.close());
  let deliveredCode;
  let messages = 0;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    deliveredCode = JSON.parse(options.body).text.match(/\b\d{6}\b/)[0];
    messages += 1;
    return new Response('{}');
  });
  const { challenge } = await (await call(env, '/api/auth/email/request', { email: 'user@example.com', name: 'Имя' })).json();
  const wrongCode = deliveredCode === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await call(env, '/api/auth/email/verify', { challenge, code: wrongCode })).status, 400);
  }
  assert.equal((await call(env, '/api/auth/email/verify', { challenge, code: deliveredCode })).status, 400);
  for (let i = 0; i < 4; i += 1) {
    env.DB.sqlite.prepare('UPDATE email_login_codes SET sent_at = 0').run();
    assert.equal((await call(env, '/api/auth/email/request', { email: 'user@example.com', name: 'Имя' })).status, 200);
  }
  env.DB.sqlite.prepare('UPDATE email_login_codes SET sent_at = 0').run();
  assert.equal((await call(env, '/api/auth/email/request', { email: 'user@example.com', name: 'Имя' })).status, 429);
  assert.equal(messages, 5);
});

test('cross-origin email requests do not send mail', async () => {
  const response = await worker.fetch(new Request('https://example.com/api/auth/email/request', {
    method: 'POST', headers: { Origin: 'https://other.example' },
    body: JSON.stringify({ email: 'user@example.com', name: 'Имя' }),
  }), {});
  assert.equal(response.status, 403);
});
