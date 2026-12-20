import type { MusicSearchResult, Track } from './types';

const ACCENTS = ['#ff5f6d', '#ff9f43', '#c7f36b', '#70d7ff', '#a996ff', '#f48ac2'];

export function searchError(reason: unknown): string {
  const message = reason instanceof Error ? reason.message : 'Не удалось загрузить музыку';
  return message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
}

export function mapYouTubeTrack(track: MusicSearchResult): Track {
  const sum = [...track.id].reduce((total, char) => total + char.charCodeAt(0), 0);
  const streamUrl = track.streamUrl || '';
  const expires = streamUrl ? Number(new URL(streamUrl).searchParams.get('expire')) * 1000 : 0;
  return {
    id: `youtube:${track.id}`,
    title: track.title,
    artist: track.author,
    album: 'YouTube Music',
    duration: track.duration,
    cover: track.cover,
    audio: streamUrl,
    shareUrl: `https://www.youtube.com/watch?v=${track.id}`,
    license: '',
    tags: ['music', 'youtube'],
    accent: ACCENTS[sum % ACCENTS.length],
    source: 'youtube',
    youtubeId: track.id,
    streamExpiresAt: streamUrl ? (expires > 0 ? expires : Date.now() + 10 * 60_000) : undefined,
  };
}

export async function fetchYouTubeTracks({ query = '', tag = '' }: { query?: string; tag?: string }): Promise<Track[]> {
  if (!window.vibe?.searchTracks) throw new Error('Поиск доступен только в приложении VibePlayer');
  const results = await window.vibe.searchTracks(query.trim() || `${tag || 'chill'} music`);
  return results.map(mapYouTubeTrack);
}

export async function resolveAudioUrl(track: Track, refresh = false): Promise<string> {
  if (track.source !== 'youtube') return track.audio;
  if (!refresh && track.audio && (track.streamExpiresAt || 0) > Date.now() + 60_000) return track.audio;
  if (!window.vibe?.resolveTrack || !track.youtubeId) throw new Error('Найди этот трек заново, чтобы получить аудиопоток.');
  const result = await window.vibe.resolveTrack(track.youtubeId);
  return result.streamUrl;
}
