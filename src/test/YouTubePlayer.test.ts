import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { APP_ID, configureYouTubePlayer } = require('../../electron/youtube-player.cjs');
const { build } = require('../../package.json');

function createPlayer() {
  const onBeforeSendHeaders = vi.fn();
  configureYouTubePlayer({
    id: 42,
    session: { webRequest: { onBeforeSendHeaders } },
  });
  return onBeforeSendHeaders.mock.calls[0];
}

describe('YouTube embedded player identity', () => {
  it('uses the same application ID as the Windows installer', () => {
    expect(APP_ID).toBe(build.appId);
  });

  it('only registers a handler for YouTube embed requests', () => {
    const [filter] = createPlayer();
    expect(filter).toEqual({ urls: ['https://www.youtube.com/embed/*'] });
  });

  it.each([{}, { referer: 'file:///player/index.html' }, { Referer: 'https://www.youtube.com/' }])(
    'identifies the application without duplicate referrer headers: %j',
    (headers) => {
      const [, handler] = createPlayer();
      const callback = vi.fn();
      const requestHeaders = { Accept: 'text/html', ...headers };
      const originalHeaders = { ...requestHeaders };
      handler({ webContentsId: 42, resourceType: 'subFrame', requestHeaders }, callback);

      expect(callback).toHaveBeenCalledExactlyOnceWith({
        requestHeaders: { Accept: 'text/html', Referer: `https://${build.appId}/` },
      });
      expect(requestHeaders).toEqual(originalHeaders);
    },
  );

  it.each([
    { webContentsId: 7, resourceType: 'subFrame' },
    { webContentsId: 42, resourceType: 'mainFrame' },
    { webContentsId: 42, resourceType: 'xhr' },
  ])('leaves unrelated requests unchanged: %j', (details) => {
    const [, handler] = createPlayer();
    const callback = vi.fn();
    const requestHeaders = { Referer: 'https://example.org/' };
    handler({ ...details, requestHeaders }, callback);
    expect(callback).toHaveBeenCalledExactlyOnceWith({ requestHeaders });
  });
});
