import type { JamendoResponse, JamendoTrack, Track } from './types';

const API_URL = 'https://api.jamendo.com/v3.0/tracks/';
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
  };
}

export async function fetchJamendoTracks({
  clientId,
  query = '',
  tag = '',
  offset = 0,
  limit = 30,
}: {
  clientId: string;
  query?: string;
  tag?: string;
  offset?: number;
  limit?: number;
}): Promise<Track[]> {
  const params: Record<string, string | number> = {
    client_id: clientId.trim(),
    format: 'json',
    limit,
    offset,
    type: 'single albumtrack',
    include: 'musicinfo',
    audioformat: 'mp32',
    imagesize: 300,
    order: query ? 'relevance' : 'popularity_week',
  };

  if (query.trim()) params.search = query.trim();
  if (tag) params.tags = tag;

  let data: JamendoResponse;

  if (window.vibe?.requestJamendo) {
    data = await window.vibe.requestJamendo(params);
  } else {
    const search = new URLSearchParams(
      Object.entries(params).map(([key, value]) => [key, String(value)]),
    );
    const response = await fetch(`${API_URL}?${search.toString()}`);
    if (!response.ok) throw new Error(`Jamendo HTTP ${response.status}`);
    data = await response.json();
    if (data?.headers?.status !== 'success') {
      throw new Error(data?.headers?.error_message || 'Ошибка Jamendo API');
    }
  }

  return (data.results || []).map(mapTrack).filter((track) => Boolean(track.audio));
}