import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SearchTrackResult, VibeBridge } from '../types';
import { fetchYouTubeTracks, mapYouTubeTrack, resolveAudioUrl } from '../youtube';

const result: SearchTrackResult = {
  id: 'M7lc1UVf-VE', title: 'Track', author: 'Artist', duration: 120, cover: '',
  streamUrl: `https://audio.googlevideo.com/music.m4a?expire=${Math.floor(Date.now() / 1000) + 3600}`,
};

function createBridge(): VibeBridge {
  return {
    searchTrack: vi.fn().mockResolvedValue(result),
    searchTracks: vi.fn().mockResolvedValue([result]),
    resolveTrack: vi.fn().mockResolvedValue({ ...result, streamUrl: 'https://audio.googlevideo.com/fresh.m4a' }),
    setExpanded: vi.fn(),
    startWindowDrag: vi.fn(),
    moveWindowDrag: vi.fn(),
    endWindowDrag: vi.fn(),
    hide: vi.fn(), quit: vi.fn(), openExternal: vi.fn(), onExpanded: () => () => undefined,
  };
}

afterEach(() => { delete window.vibe; });

describe('YouTube audio metadata', () => {
  it('maps search results into the existing Track model', () => {
    expect(mapYouTubeTrack(result)).toMatchObject({
      id: `youtube:${result.id}`, title: result.title, artist: result.author,
      audio: result.streamUrl, source: 'youtube', youtubeId: result.id,
      shareUrl: `https://www.youtube.com/watch?v=${result.id}`,
    });
  });

  it('returns music catalog results and preserves the user query', async () => {
    window.vibe = createBridge();
    expect(await fetchYouTubeTracks({ query: '  Artist Track  ' })).toHaveLength(1);
    expect(window.vibe.searchTracks).toHaveBeenCalledWith('Artist Track');
    expect(window.vibe.searchTrack).not.toHaveBeenCalled();
  });

  it('uses a valid cached stream without another network extraction', async () => {
    window.vibe = createBridge();
    expect(await resolveAudioUrl(mapYouTubeTrack(result))).toBe(result.streamUrl);
    expect(window.vibe.resolveTrack).not.toHaveBeenCalled();
  });

  it('maps several metadata-only songs without extracting their streams', async () => {
    window.vibe = createBridge();
    vi.mocked(window.vibe.searchTracks).mockResolvedValue([
      { ...result, streamUrl: undefined }, { ...result, id: 'abcdefghijk', title: 'Second song', streamUrl: undefined },
    ]);
    const tracks = await fetchYouTubeTracks({ query: 'Artist' });
    expect(tracks).toHaveLength(2);
    expect(tracks.every((track) => track.audio === '' && track.streamExpiresAt === undefined)).toBe(true);
    expect(window.vibe.resolveTrack).not.toHaveBeenCalled();
  });

  it.each([
    { audio: '', streamExpiresAt: undefined },
    { audio: result.streamUrl, streamExpiresAt: Date.now() - 1 },
    { audio: result.streamUrl, streamExpiresAt: Date.now() + 30_000 },
  ])('refreshes saved or expiring URLs by video ID', async (cached) => {
    window.vibe = createBridge();
    const track = { ...mapYouTubeTrack(result), ...cached };
    expect(await resolveAudioUrl(track)).toBe('https://audio.googlevideo.com/fresh.m4a');
    expect(window.vibe.resolveTrack).toHaveBeenCalledWith(result.id);
    expect(window.vibe.searchTrack).not.toHaveBeenCalled();
  });

  it('allows explicit URL refresh after a playback error', async () => {
    window.vibe = createBridge();
    await resolveAudioUrl(mapYouTubeTrack(result), true);
    expect(window.vibe.resolveTrack).toHaveBeenCalledWith(result.id);
  });

  it('keeps browser-only previews local to the demo catalog', async () => {
    await expect(fetchYouTubeTracks({ query: 'Track' })).rejects.toThrow('только в приложении');
  });
});
