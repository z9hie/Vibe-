import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';

const request = (path, method = 'GET') => new Request(`https://example.com${path}`, { method });

test('static files are handled by assets', async () => {
  const response = await worker.fetch(request('/'), {
    ASSETS: { fetch: () => new Response('site') },
  });
  assert.equal(await response.text(), 'site');
});

test('configuration reports missing bindings without failing', async () => {
  const response = await worker.fetch(request('/api/config'), {});
  assert.deepEqual(await response.json(), {
    reviewsReady: false, telegramLoginReady: false, botUsername: '',
  });
});

test('reviews report missing database', async () => {
  const response = await worker.fetch(request('/api/reviews'), {});
  assert.equal(response.status, 503);
});

test('unknown API route returns JSON 404', async () => {
  const response = await worker.fetch(request('/api/missing'), {});
  assert.equal(response.status, 404);
});

test('unsupported method returns 405 with Allow header', async () => {
  const response = await worker.fetch(request('/api/config', 'POST'), {});
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
});

test('cross-origin review writes are rejected', async () => {
  const response = await worker.fetch(request('/api/reviews', 'POST'), {});
  assert.equal(response.status, 403);
});
