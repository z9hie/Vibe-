import type { JamendoResponse, JamendoTrack, Track } from './types';

const ACCENTS = ['#c7f36b', '#a996ff', '#70d7ff', '#ff9f7a', '#f48ac2', '#f4d35e'];

function accentFor(id: string) {
  const sum = [...id].reduce((total, char) => total + char.charCodeAt(0), 0);
  return ACCENTS[sum % ACCENTS.length];
}

export function mapTrack(track: JamendoTrack): Track {
  const tags = track.musicinfo?.tags;
  return {
    id: String(track.id),
    title: track.name || 'Без названия',
    artist: track.artist_name || 'Неизвестный исполнитель',
    album: track.album_name || 'Single',
    duration: Number(track.duration) || 0,
    cover: track.image || track.album_image || '',
    audio: track.audio,
    shareUrl: track.shareurl || `https://www.jamendo.com/track/${track.id}`,
    license: track.license_ccurl || '',
    tags: [...(tags?.genres || []), ...(tags?.vartags || [])].slice(0, 3),
    accent: accentFor(String(track.id)),
    year: track.releasedate?.slice(0, 4) || '',
  };
}

export async function fetchJamendoTracks({
  proxyUrl,
  query = '',
  tag = '',
  offset = 0,
  limit = 30,
  sort = 'latest',
}: {
  proxyUrl: string;
  query?: string;
  tag?: string;
  offset?: number;
  limit?: number;
  sort?: 'latest' | 'popular';
}): Promise<Track[]> {
  if (!proxyUrl) throw new Error('Jamendo proxy is not configured');

  const params = new URLSearchParams({
    query: query.trim(),
    tag,
    offset: String(offset),
    limit: String(limit),
    sort,
  });

  const response = await fetch(`${proxyUrl.replace(/\/+$/, '')}/v1/tracks?${params.toString()}`);
  const data = await response.json().catch(() => null) as JamendoResponse | { error?: string } | null;

  if (!response.ok) {
    const message = data && 'error' in data ? data.error : '';
    throw new Error(message || `Ошибка музыкального сервера (${response.status})`);
  }

  if (!data || !('headers' in data) || data.headers.status !== 'success') {
    throw new Error('Некорректный ответ музыкального сервера');
  }

  return (data.results || []).map(mapTrack).filter((track) => Boolean(track.audio));
}