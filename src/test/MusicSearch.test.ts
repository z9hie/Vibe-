import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { createTrackSearch, parseMusicSearch } = require('../../electron/track-search.cjs');
const entries = [
  { id: 'aj_AsXIWaRg', title: 'Бимер', _type: 'url' },
  { id: 'rAUJE2WLZxM', title: 'rockstar', _type: 'url' },
];

function createSearch() {
  const execFile = vi.fn((_file, _args, _settings, callback) => callback(null, JSON.stringify({ entries }), ''));
  const fetchMetadata = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ author_name: '3g0th2002 - Topic', thumbnail_url: 'https://i.ytimg.com/cover.jpg' }),
  });
  const service = createTrackSearch({
    isPackaged: false, projectRoot: '/project', existsSync: () => true, execFile, fetch: fetchMetadata,
  });
  return { service, execFile, fetchMetadata };
}

describe('YouTube Music songs catalog', () => {
  it('uses the songs section instead of the first general YouTube video', async () => {
    const { service, execFile, fetchMetadata } = createSearch();
    const tracks = await service.searchTracks('3g0th2002');
    expect(execFile.mock.calls[0][1]).toEqual([
      '--ignore-config', '--flat-playlist', '--dump-single-json', '--playlist-end', '12',
      'https://music.youtube.com/search?q=3g0th2002#songs',
    ]);
    expect(execFile.mock.calls[0][2]).toMatchObject({ windowsHide: true, timeout: 60_000 });
    expect(tracks).toHaveLength(2);
    expect(tracks[0]).toMatchObject({ title: 'Бимер', author: '3g0th2002', cover: 'https://i.ytimg.com/cover.jpg' });
    expect(tracks[0]).not.toHaveProperty('streamUrl');
    expect(fetchMetadata).toHaveBeenCalledTimes(2);
  });

  it('escapes the query without letting it select the videos section', async () => {
    const { service, execFile } = createSearch();
    await service.searchTracks('artist & q=something#videos');
    const input = new URL(execFile.mock.calls[0][1].at(-1));
    expect(input.searchParams.get('q')).toBe('artist & q=something#videos');
    expect(input.hash).toBe('#songs');
  });

  it('caches display metadata without caching audio streams', async () => {
    const { service, fetchMetadata } = createSearch();
    await service.searchTracks('artist');
    await service.searchTracks('artist again');
    expect(fetchMetadata).toHaveBeenCalledTimes(2);
  });

  it('keeps the songs visible if optional oEmbed metadata fails', async () => {
    const { service, fetchMetadata } = createSearch();
    fetchMetadata.mockRejectedValue(new Error('offline'));
    const tracks = await service.searchTracks('artist');
    expect(tracks).toHaveLength(2);
    expect(tracks[0]).toMatchObject({ author: 'YouTube Music', cover: 'https://i.ytimg.com/vi/aj_AsXIWaRg/hqdefault.jpg' });
  });

  it('deduplicates IDs and ignores malformed entries and live streams', () => {
    const parsed = parseMusicSearch(JSON.stringify({ entries: [
      ...entries, entries[0], null, { id: '../invalid', title: 'bad' },
      { id: 'abcdefghijk', title: 'Live', is_live: true },
      { id: 'abcdefghijk', title: 'Playlist', _type: 'playlist' },
    ] }));
    expect(parsed).toHaveLength(2);
    expect(parseMusicSearch('{"entries":[]}')).toEqual([]);
  });

  it('rejects malformed catalogs instead of falling back to ordinary videos', () => {
    expect(() => parseMusicSearch('not json')).toThrow('некорректный музыкальный каталог');
    expect(() => parseMusicSearch('{}')).toThrow('список песен');
  });

  it.each(['', ' ', null, 'x'.repeat(301)])('validates catalog queries: %j', async (query) => {
    const { service, execFile } = createSearch();
    await expect(service.searchTracks(query)).rejects.toThrow('Введи название');
    expect(execFile).not.toHaveBeenCalled();
  });
});
