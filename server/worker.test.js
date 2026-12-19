// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './worker';

const jamendoResponse = {
  headers: { status: 'success', code: 0, error_message: '', results_count: 1 },
  results: [{ id: 1, name: 'Track' }],
};

function env() {
  return { JAMENDO_CLIENT_ID: 'server-secret' };
}

function ctx() {
  return { waitUntil: vi.fn() };
}

describe('Jamendo proxy worker', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => jamendoResponse,
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('caches', undefined);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('adds the private key only on the server side', async () => {
    const response = await worker.fetch(
      new Request('https://proxy.test/v1/tracks?query=lofi&tag=electronic&limit=10'),
      env(),
      ctx(),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await response.json()).toEqual(jamendoResponse);

    const upstream = new URL(fetchMock.mock.calls[0][0]);
    expect(upstream.origin + upstream.pathname).toBe('https://api.jamendo.com/v3.0/tracks/');
    expect(upstream.searchParams.get('client_id')).toBe('server-secret');
    expect(upstream.searchParams.get('search')).toBe('lofi');
    expect(upstream.searchParams.get('tags')).toBe('electronic');
    expect(upstream.searchParams.get('limit')).toBe('10');
    expect(upstream.searchParams.get('order')).toBe('relevance');
  });

  it('removes the private key from pagination links and responses', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        headers: {
          status: 'success',
          code: 0,
          next: 'https://api.jamendo.com/v3.0/tracks?client_id=server-secret&offset=10',
        },
        results: [],
      }),
    });

    const response = await worker.fetch(
      new Request('https://proxy.test/v1/tracks?query=lofi&tag=electronic&limit=10'),
      env(),
      ctx(),
    );
    const body = await response.text();
    const data = JSON.parse(body);

    expect(response.status).toBe(200);
    expect(body).not.toContain('server-secret');
    expect(data.headers.next).toBe('https://proxy.test/v1/tracks?limit=10&offset=10&query=lofi&tag=electronic');
  });

  it('loads fresh releases by default and popular tracks on request', async () => {
    await worker.fetch(new Request('https://proxy.test/v1/tracks?sort=latest'), env(), ctx());
    let upstream = new URL(fetchMock.mock.calls.at(-1)[0]);
    expect(upstream.searchParams.get('order')).toBe('releasedate_desc');
    expect(upstream.searchParams.get('groupby')).toBe('artist_id');

    await worker.fetch(new Request('https://proxy.test/v1/tracks?sort=popular'), env(), ctx());
    upstream = new URL(fetchMock.mock.calls.at(-1)[0]);
    expect(upstream.searchParams.get('order')).toBe('popularity_week');
  });

  it('reports configuration status without making upstream calls', async () => {
    const response = await worker.fetch(new Request('https://proxy.test/health'), env(), ctx());
    expect(await response.json()).toEqual({ ok: true, configured: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects unknown routes and non-GET requests', async () => {
    const missing = await worker.fetch(new Request('https://proxy.test/unknown'), env(), ctx());
    const post = await worker.fetch(new Request('https://proxy.test/v1/tracks', { method: 'POST' }), env(), ctx());
    expect(missing.status).toBe(404);
    expect(post.status).toBe(405);
  });
});