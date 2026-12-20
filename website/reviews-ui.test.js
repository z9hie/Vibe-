import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('./reviews.js', import.meta.url), 'utf8');

async function settle() {
  for (let i = 0; i < 10; i += 1) await setImmediate();
}

test('email forms support login, logout, and a second login', async (t) => {
  const dom = new JSDOM(html, { url: 'https://example.com/', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { document, Event } = dom.window;
  let signedIn = false;
  let requestCount = 0;
  dom.window.fetch = async (path, options = {}) => {
    let data;
    switch (path) {
      case '/api/config': data = { reviewsReady: true, emailLoginReady: true }; break;
      case '/api/reviews': data = { summary: { total: 0 }, reviews: [] }; break;
      case '/api/me': data = { user: signedIn ? { name: 'Слушатель' } : null, review: null }; break;
      case '/api/auth/email/request': {
        const body = JSON.parse(options.body);
        assert.equal(body.email, 'user@example.com');
        assert.equal(body.name, 'Слушатель');
        requestCount += 1;
        data = { challenge: `challenge-${requestCount}`, retryAfter: 60 };
        break;
      }
      case '/api/auth/email/verify':
        assert.equal(JSON.parse(options.body).code, '123456');
        signedIn = true;
        data = { user: { name: 'Слушатель' } };
        break;
      case '/api/auth/logout': signedIn = false; data = { ok: true }; break;
      default: throw new Error(`Unexpected request: ${path}`);
    }
    return { ok: true, json: async () => data };
  };
  dom.window.eval(script);
  await settle();
  const emailForm = document.querySelector('[data-email-form]');
  const codeForm = document.querySelector('[data-code-form]');
  const auth = document.querySelector('[data-email-auth]');
  const editor = document.querySelector('[data-review-editor]');
  assert.equal(auth.hidden, false);
  emailForm.elements.name.value = 'Слушатель';
  emailForm.elements.email.value = 'user@example.com';
  emailForm.dispatchEvent(new Event('submit', { cancelable: true }));
  await settle();
  assert.equal(codeForm.hidden, false);
  assert.equal(emailForm.hidden, true);
  assert.equal(document.querySelector('[data-resend-code]').disabled, true);
  codeForm.elements.code.value = '123456';
  codeForm.dispatchEvent(new Event('submit', { cancelable: true }));
  await settle();
  assert.equal(editor.hidden, false);
  assert.equal(auth.hidden, true);
  document.querySelector('[data-logout]').click();
  await settle();
  assert.equal(auth.hidden, false);
  assert.equal(emailForm.hidden, false);
  emailForm.dispatchEvent(new Event('submit', { cancelable: true }));
  await settle();
  assert.equal(requestCount, 2);
  assert.equal(codeForm.hidden, false);
  document.querySelector('[data-change-email]').click();
  assert.equal(emailForm.hidden, false);
  assert.equal(codeForm.hidden, true);
});

test('unconfigured sending shows a setup message instead of a broken login form', async (t) => {
  const dom = new JSDOM(html, { url: 'https://example.com/', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  dom.window.fetch = async (path) => ({
    ok: true,
    json: async () => path === '/api/config'
      ? { reviewsReady: true, emailLoginReady: false }
      : { summary: {}, reviews: [] },
  });
  dom.window.eval(script);
  await settle();
  assert.equal(dom.window.document.querySelector('[data-email-auth]').hidden, true);
  assert.match(dom.window.document.querySelector('[data-review-setup]').textContent, /отправки писем/);
});
