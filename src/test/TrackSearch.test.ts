import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { createTrackSearch, resolveBinaryPath, parseTrack } = require('../../electron/track-search.cjs');
const metadata = {
  id: 'M7lc1UVf-VE', title: 'Test track', uploader: 'Artist', duration: 120,
  thumbnail: 'https://i.ytimg.com/cover.jpg', url: 'https://audio.googlevideo.com/stream.m4a',
};
const options = { isPackaged: false, resourcesPath: '/app/resources', projectRoot: '/project' };

function createSearch(error: object | null = null, stdout = JSON.stringify(metadata), stderr = '') {
  const execFile = vi.fn((_file, _args, _options, callback) => callback(error, stdout, stderr));
  return { service: createTrackSearch({ ...options, existsSync: () => true, execFile }), execFile };
}

describe('yt-dlp search service', () => {
  it('resolves dev and packaged binaries outside app.asar', () => {
    expect(resolveBinaryPath({ ...options, existsSync: () => true })).toBe(path.join('/project', 'public', 'yt-dlp.exe'));
    expect(resolveBinaryPath({ ...options, existsSync: (candidate: string) => candidate.includes('bin') }))
      .toBe(path.join('/project', 'electron', 'bin', 'yt-dlp.exe'));
    expect(resolveBinaryPath({ ...options, isPackaged: true, existsSync: () => true }))
      .toBe(path.join('/app/resources', 'yt-dlp.exe'));
    expect(() => resolveBinaryPath({ ...options, existsSync: () => false })).toThrow('Не найден yt-dlp.exe');
  });

  it('passes queries as arguments without a shell and hides the Windows console', async () => {
    const { service, execFile } = createSearch();
    await expect(service.searchTrack(' artist & song ')).resolves.toMatchObject({
      id: metadata.id, title: metadata.title, author: 'Artist', cover: metadata.thumbnail,
      duration: 120, streamUrl: metadata.url,
    });
    expect(execFile).toHaveBeenCalledWith(expect.any(String), [
      '-j', '-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '--playlist-items', '1',
      'https://music.youtube.com/search?q=artist+%26+song#songs',
    ], expect.objectContaining({ windowsHide: true, timeout: 60_000, maxBuffer: 8 * 1024 * 1024 }), expect.any(Function));
    expect(execFile.mock.calls[0][2]).not.toHaveProperty('shell');
  });

  it.each(['', '  ', null, 42, 'x'.repeat(301), 'query\n--exec'])('rejects invalid input: %j', async (query) => {
    const { service, execFile } = createSearch();
    await expect(service.searchTrack(query)).rejects.toThrow('Введи название');
    expect(execFile).not.toHaveBeenCalled();
  });

  it('refreshes a known video rather than searching for a different result', async () => {
    const { service, execFile } = createSearch();
    await service.resolveTrack(metadata.id);
    expect(execFile.mock.calls[0][1].at(-1)).toBe(`https://www.youtube.com/watch?v=${metadata.id}`);
    await expect(service.resolveTrack('../anything')).rejects.toThrow('Некорректный идентификатор');
  });

  it.each([
    [{ killed: true }, '', 'не ответил вовремя'],
    [{ code: 'ENOENT' }, '', 'Не удалось запустить'],
    [{ code: 1 }, 'ERROR: no video results', 'Трек не найден'],
    [{ code: 1 }, 'ERROR: Sign in to confirm', 'ограничил доступ'],
    [{ code: 1 }, 'ERROR: connection reset', 'Проверь интернет'],
  ])('maps process errors to readable messages', async (error, stderr, message) => {
    const { service } = createSearch(error, '', stderr);
    await expect(service.searchTrack('test')).rejects.toThrow(message);
  });

  it.each([
    ['', 'Трек не найден'],
    ['not json', 'некорректный ответ'],
    ['null', 'Трек не найден'],
    [JSON.stringify({ ...metadata, url: undefined }), 'нет доступного аудиопотока'],
    [JSON.stringify({ ...metadata, url: 'file:///local.mp3' }), 'нет доступного аудиопотока'],
    [JSON.stringify({ ...metadata, is_live: true }), 'Прямые эфиры'],
  ])('validates extractor output', (stdout, message) => {
    expect(() => parseTrack(stdout)).toThrow(message);
  });

  it('uses music metadata and tolerates JSONL line endings', () => {
    expect(parseTrack('\r\n' + JSON.stringify({ ...metadata, track: 'Song', artist: 'Singer', duration: null }) + '\r\n'))
      .toMatchObject({ title: 'Song', author: 'Singer', duration: 0 });
  });

  it('cancels obsolete searches and kills outstanding processes on disposal', async () => {
    const signals: AbortSignal[] = [];
    const execFile = vi.fn((_file, _args, settings, callback) => {
      signals.push(settings.signal);
      settings.signal.addEventListener('abort', () => callback({ code: 'ABORT_ERR' }, '', ''));
    });
    const service = createTrackSearch({ ...options, existsSync: () => true, execFile });
    const first = expect(service.searchTrack('first')).rejects.toThrow('отменён');
    const second = expect(service.searchTrack('second')).rejects.toThrow('отменён');
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
    service.dispose();
    await Promise.all([first, second]);
    expect(signals[1].aborted).toBe(true);
  });
});
