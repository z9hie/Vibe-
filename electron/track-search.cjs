const { execFile: defaultExecFile } = require('node:child_process');
const { existsSync: defaultExistsSync } = require('node:fs');
const path = require('node:path');

const AUDIO_FORMAT = 'bestaudio[ext=m4a]/bestaudio';

function resolveBinaryPath({ isPackaged, resourcesPath, projectRoot, existsSync = defaultExistsSync }) {
  const candidates = isPackaged
    ? [path.join(resourcesPath, 'yt-dlp.exe')]
    : [path.join(projectRoot, 'public', 'yt-dlp.exe'), path.join(projectRoot, 'electron', 'bin', 'yt-dlp.exe')];
  const binary = candidates.find((candidate) => existsSync(candidate));
  if (!binary) throw new Error('Не найден yt-dlp.exe. Помести его в public/ и пересобери приложение.');
  return binary;
}

function parseTrack(stdout) {
  const line = String(stdout).split(/\r?\n/).find((value) => value.trim());
  if (!line) throw new Error('Трек не найден. Попробуй другое название или исполнителя.');
  let data;
  try {
    data = JSON.parse(line);
  } catch {
    throw new Error('yt-dlp вернул некорректный ответ. Обнови yt-dlp.exe и повтори поиск.');
  }
  if (!data || typeof data !== 'object') throw new Error('Трек не найден. Попробуй другой запрос.');
  if (data.is_live) throw new Error('Прямые эфиры не поддерживаются. Выбери обычный трек.');
  let stream;
  try {
    stream = new URL(data.url);
    if (stream.protocol !== 'https:' || stream.username || stream.password) throw new Error();
  } catch {
    throw new Error('Для этого трека нет доступного аудиопотока. Выбери другой трек.');
  }
  const id = typeof data.id === 'string' && /^[\w-]{11}$/.test(data.id) ? data.id : '';
  if (!id) throw new Error('yt-dlp не вернул идентификатор трека. Попробуй другой запрос.');
  return {
    id,
    title: data.track || data.title || 'Без названия',
    author: data.artist || data.creator || data.uploader || data.channel || 'Неизвестный исполнитель',
    cover: data.thumbnail || data.thumbnails?.at(-1)?.url || '',
    duration: Number.isFinite(data.duration) && data.duration > 0 ? data.duration : 0,
    streamUrl: stream.toString(),
  };
}

function extractionError(error, stderr) {
  const details = `${stderr || ''} ${error.message || ''}`;
  if (error.code === 'ENOENT') return new Error('Не удалось запустить yt-dlp.exe. Проверь наличие файла.');
  if (error.code === 'ABORT_ERR') return new Error('Предыдущий поиск отменён.');
  if (error.killed || /timed?\s*out|timeout/i.test(details)) {
    return new Error('Сервер не ответил вовремя. Проверь интернет и повтори поиск.');
  }
  if (/no video results|no matches|not found|unavailable|private video|removed/i.test(details)) {
    return new Error('Трек не найден или недоступен. Попробуй другой запрос.');
  }
  if (/sign in|bot|age.restricted|geo.restricted|not available in your country/i.test(details)) {
    return new Error('YouTube ограничил доступ к этому треку. Попробуй другой трек позже.');
  }
  if (/network|connection|resolve|HTTP Error|unable to download/i.test(details)) {
    return new Error('Не удалось получить аудиопоток. Проверь интернет и актуальность yt-dlp.exe.');
  }
  return new Error('Не удалось загрузить трек. Обнови yt-dlp.exe или попробуй другой запрос.');
}

function musicSearchUrl(query) {
  if (typeof query !== 'string' || !query.trim() || query.trim().length > 300 || /[\u0000-\u001f]/.test(query)) {
    throw new Error('Введи название трека или исполнителя (до 300 символов).');
  }
  const url = new URL('https://music.youtube.com/search');
  url.searchParams.set('q', query.trim());
  url.hash = 'songs';
  return url.toString();
}

function parseMusicSearch(stdout) {
  let data;
  try {
    data = JSON.parse(String(stdout));
  } catch {
    throw new Error('yt-dlp вернул некорректный музыкальный каталог. Обнови yt-dlp.exe.');
  }
  if (!Array.isArray(data?.entries)) throw new Error('YouTube Music не вернул список песен. Повтори поиск позже.');
  const unique = new Map();
  for (const entry of data.entries) {
    if (!entry || typeof entry.id !== 'string' || !/^[\w-]{11}$/.test(entry.id) ||
        typeof entry.title !== 'string' || !entry.title.trim() || entry.is_live || entry._type === 'playlist') continue;
    if (unique.has(entry.id)) continue;
    unique.set(entry.id, {
      id: entry.id,
      title: entry.title,
      author: entry.artist || entry.artists?.join(', ') || entry.uploader || entry.channel || 'YouTube Music',
      cover: entry.thumbnail || entry.thumbnails?.at(-1)?.url || `https://i.ytimg.com/vi/${entry.id}/hqdefault.jpg`,
      duration: Number.isFinite(entry.duration) && entry.duration > 0 ? entry.duration : 0,
    });
    if (unique.size === 12) break;
  }
  return [...unique.values()];
}

function createTrackSearch({ execFile = defaultExecFile, fetch: fetchMetadata = globalThis.fetch, ...options }) {
  const controllers = new Map();
  const metadataCache = new Map();

  async function enrichMusic(tracks, signal) {
    return Promise.all(tracks.map(async (track) => {
      const cached = metadataCache.get(track.id);
      if (cached && cached.expires > Date.now()) return { ...track, ...cached.metadata };
      try {
        const url = new URL('https://www.youtube.com/oembed');
        url.searchParams.set('url', `https://www.youtube.com/watch?v=${track.id}`);
        url.searchParams.set('format', 'json');
        const response = await fetchMetadata(url.toString(), {
          signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)]),
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) return track;
        const data = await response.json();
        const metadata = {
          author: typeof data.author_name === 'string' && data.author_name.trim()
            ? data.author_name.replace(/\s*-\s*Topic$/i, '').trim() : track.author,
          cover: typeof data.thumbnail_url === 'string' && data.thumbnail_url.startsWith('https://')
            ? data.thumbnail_url : track.cover,
        };
        if (metadataCache.size >= 128) metadataCache.delete(metadataCache.keys().next().value);
        metadataCache.set(track.id, { metadata, expires: Date.now() + 60 * 60_000 });
        return { ...track, ...metadata };
      } catch {
        if (signal.aborted) throw new Error('Предыдущий поиск отменён.');
        return track;
      }
    }));
  }

  function extract(input, kind, catalog = false) {
    const binary = resolveBinaryPath(options);
    controllers.get(kind)?.abort();
    const controller = new AbortController();
    controllers.set(kind, controller);
    return new Promise((resolve, reject) => {
      const args = catalog
        ? ['--ignore-config', '--flat-playlist', '--dump-single-json', '--playlist-end', '12', input]
        : ['-j', '-f', AUDIO_FORMAT, '--no-playlist', ...(kind === 'search' ? ['--playlist-items', '1'] : []), input];
      execFile(binary, args, {
        windowsHide: true,
        timeout: 60_000,
        maxBuffer: 8 * 1024 * 1024,
        encoding: 'utf8',
        signal: controller.signal,
      }, async (error, stdout, stderr) => {
        if (error) {
          if (controllers.get(kind) === controller) controllers.delete(kind);
          reject(extractionError(error, stderr));
          return;
        }
        try {
          const result = catalog ? await enrichMusic(parseMusicSearch(stdout), controller.signal) : parseTrack(stdout);
          if (controller.signal.aborted) throw new Error('Предыдущий поиск отменён.');
          resolve(result);
        } catch (reason) {
          reject(reason);
        } finally {
          if (controllers.get(kind) === controller) controllers.delete(kind);
        }
      });
    });
  }

  return {
    async searchTrack(query) {
      return extract(musicSearchUrl(query), 'search');
    },
    async searchTracks(query) {
      return extract(musicSearchUrl(query), 'search', true);
    },
    async resolveTrack(videoId) {
      if (typeof videoId !== 'string' || !/^[\w-]{11}$/.test(videoId)) {
        throw new Error('Некорректный идентификатор трека. Выполни поиск ещё раз.');
      }
      return extract(`https://www.youtube.com/watch?v=${videoId}`, 'playback');
    },
    dispose() {
      for (const controller of controllers.values()) controller.abort();
      controllers.clear();
      metadataCache.clear();
    },
  };
}

module.exports = { createTrackSearch, resolveBinaryPath, parseTrack, parseMusicSearch };
