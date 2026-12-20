import { StrictMode } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_TRACKS } from '../demo';
import { useAudioPlayer } from '../useAudioPlayer';
import { resolveAudioUrl } from '../youtube';

vi.mock('../youtube', async (importOriginal) => ({
  ...await importOriginal<typeof import('../youtube')>(),
  resolveAudioUrl: vi.fn(),
}));

const track = { ...DEMO_TRACKS[0], duration: 120, cover: 'https://example.org/cover.jpg' };
const secondTrack = { ...track, id: 'second', title: 'Second track', audio: 'https://example.org/second.mp3' };

describe('HTML5 Audio engine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(HTMLMediaElement.prototype.play).mockReset().mockImplementation(function (this: HTMLMediaElement) {
      this.dispatchEvent(new Event('playing'));
      return Promise.resolve();
    });
    vi.mocked(resolveAudioUrl).mockResolvedValue(track.audio);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'mediaSession');
  });

  it('loads audio only on play and cleans up its source on unmount', async () => {
    const onError = vi.fn();
    const { result, unmount } = renderHook(() => useAudioPlayer(track, 0.6, false, onError));
    const audio = result.current.audioRef.current!;
    expect(resolveAudioUrl).not.toHaveBeenCalled();
    act(() => result.current.setPlaying(true));
    await waitFor(() => expect(audio.src).toBe(track.audio));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(result.current.buffering).toBe(false);
    unmount();
    expect(audio.getAttribute('src')).toBeNull();
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it('updates time, duration, seeking, volume and buffering without recreating Audio', async () => {
    const onError = vi.fn();
    const { result, rerender } = renderHook(({ volume, muted }) => useAudioPlayer(track, volume, muted, onError), {
      initialProps: { volume: 0.6, muted: false },
    });
    const audio = result.current.audioRef.current!;
    act(() => result.current.setPlaying(true));
    await waitFor(() => expect(audio.src).toBe(track.audio));
    Object.defineProperty(audio, 'duration', { configurable: true, value: 150 });
    act(() => audio.dispatchEvent(new Event('loadedmetadata')));
    act(() => { audio.currentTime = 30; audio.dispatchEvent(new Event('timeupdate')); });
    expect(result.current.duration).toBe(150);
    expect(result.current.currentTime).toBe(30);
    act(() => result.current.seek(999));
    expect(audio.currentTime).toBe(150);
    act(() => result.current.seek(-10));
    expect(audio.currentTime).toBe(0);
    act(() => audio.dispatchEvent(new Event('waiting')));
    expect(result.current.buffering).toBe(true);
    act(() => audio.dispatchEvent(new Event('playing')));
    expect(result.current.buffering).toBe(false);
    rerender({ volume: 0.2, muted: true });
    expect(result.current.audioRef.current).toBe(audio);
    expect(audio.volume).toBe(0.2);
    expect(audio.muted).toBe(true);
    expect(resolveAudioUrl).toHaveBeenCalledTimes(1);
  });

  it('does not autoplay when paused during URL resolution', async () => {
    let finish!: (value: string) => void;
    vi.mocked(resolveAudioUrl).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const onError = vi.fn();
    const { result } = renderHook(() => useAudioPlayer(track, 0.8, false, onError));
    act(() => result.current.setPlaying(true));
    expect(result.current.buffering).toBe(true);
    act(() => result.current.setPlaying(false));
    await act(async () => finish(track.audio));
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(result.current.buffering).toBe(false);
  });

  it('ignores an obsolete URL after switching tracks', async () => {
    let finish!: (value: string) => void;
    vi.mocked(resolveAudioUrl)
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce(secondTrack.audio);
    const onError = vi.fn();
    const { result, rerender } = renderHook(({ selected }) => useAudioPlayer(selected, 0.8, false, onError), {
      initialProps: { selected: track },
    });
    act(() => result.current.setPlaying(true));
    rerender({ selected: secondTrack });
    await waitFor(() => expect(result.current.audioRef.current!.src).toBe(secondTrack.audio));
    await act(async () => finish(track.audio));
    expect(result.current.audioRef.current!.src).toBe(secondTrack.audio);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  });

  it('reports extraction errors after automatic retries and allows a manual retry', async () => {
    vi.mocked(resolveAudioUrl).mockRejectedValue(new Error('Проверь интернет'));
    const onError = vi.fn();
    const { result } = renderHook(() => useAudioPlayer(track, 0.8, false, onError));
    act(() => result.current.setPlaying(true));
    await waitFor(() => expect(onError).toHaveBeenCalledWith('Проверь интернет'), { timeout: 3000 });
    expect(resolveAudioUrl).toHaveBeenCalledTimes(4);
    expect(result.current.playing).toBe(false);
    vi.mocked(resolveAudioUrl).mockResolvedValue(track.audio);
    act(() => result.current.setPlaying(true));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1));
    expect(resolveAudioUrl).toHaveBeenLastCalledWith(track, true);
  });

  it('refreshes a failed stream when Play is pressed again', async () => {
    const onError = vi.fn();
    const { result } = renderHook(() => useAudioPlayer(track, 0.8, false, onError));
    act(() => result.current.setPlaying(true));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1));
    act(() => result.current.audioRef.current!.dispatchEvent(new Event('error')));
    await waitFor(() => expect(resolveAudioUrl).toHaveBeenLastCalledWith(track, true));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2));
    expect(result.current.playing).toBe(true);
    expect(onError).not.toHaveBeenCalled();
  });

  it('automatically refreshes the stream and resumes after a playback failure', async () => {
    const freshUrl = 'https://audio.googlevideo.com/fresh.m4a';
    vi.mocked(resolveAudioUrl)
      .mockResolvedValueOnce(track.audio)
      .mockResolvedValueOnce(freshUrl);
    vi.mocked(HTMLMediaElement.prototype.play)
      .mockRejectedValueOnce(new Error('stream failed'))
      .mockImplementationOnce(function (this: HTMLMediaElement) {
        this.dispatchEvent(new Event('playing'));
        return Promise.resolve();
      });
    const onError = vi.fn();
    const { result } = renderHook(() => useAudioPlayer(track, 0.8, false, onError));

    act(() => result.current.setPlaying(true));
    await waitFor(() => expect(result.current.audioRef.current?.src).toBe(freshUrl));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2));
    expect(resolveAudioUrl).toHaveBeenLastCalledWith(track, true);
    expect(onError).not.toHaveBeenCalled();
    expect(result.current.playing).toBe(true);
  });

  it('keeps the current playback position when refreshing a failed stream', async () => {
    const freshUrl = 'https://audio.googlevideo.com/positioned.m4a';
    vi.mocked(resolveAudioUrl)
      .mockResolvedValueOnce(track.audio)
      .mockResolvedValueOnce(freshUrl);
    vi.mocked(HTMLMediaElement.prototype.play)
      .mockImplementationOnce(function (this: HTMLMediaElement) {
        Object.defineProperty(this, 'currentTime', { configurable: true, writable: true, value: 37 });
        return Promise.reject(new Error('stream failed'));
      });
    const onError = vi.fn();
    const { result } = renderHook(() => useAudioPlayer(track, 0.8, false, onError));
    act(() => result.current.setPlaying(true));
    await waitFor(() => expect(result.current.audioRef.current?.src).toBe(freshUrl));
    const audio = result.current.audioRef.current!;
    Object.defineProperty(audio, 'duration', { configurable: true, value: 120 });
    act(() => audio.dispatchEvent(new Event('loadedmetadata')));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2));
    expect(audio.currentTime).toBe(37);
  });

  it('refreshes a stream automatically after the audio element reports an error', async () => {
    const freshUrl = 'https://audio.googlevideo.com/recovered.m4a';
    vi.mocked(resolveAudioUrl)
      .mockResolvedValueOnce(track.audio)
      .mockResolvedValueOnce(freshUrl);
    const onError = vi.fn();
    const { result } = renderHook(() => useAudioPlayer(track, 0.8, false, onError));

    act(() => result.current.setPlaying(true));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1));
    act(() => result.current.audioRef.current!.dispatchEvent(new Event('error')));
    await waitFor(() => expect(result.current.audioRef.current?.src).toBe(freshUrl));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2));
    expect(resolveAudioUrl).toHaveBeenLastCalledWith(track, true);
    expect(onError).not.toHaveBeenCalled();
  });

  it('stops after three automatic stream retries and shows the final error', async () => {
    vi.mocked(HTMLMediaElement.prototype.play)
      .mockRejectedValueOnce(new Error('stream failed'))
      .mockRejectedValueOnce(new Error('stream failed'))
      .mockRejectedValueOnce(new Error('stream failed'))
      .mockRejectedValueOnce(new Error('stream failed'));
    const onError = vi.fn();
    const { result } = renderHook(() => useAudioPlayer(track, 0.8, false, onError));

    act(() => result.current.setPlaying(true));
    await waitFor(() => expect(onError).toHaveBeenCalledWith('stream failed'), { timeout: 3000 });
    expect(resolveAudioUrl).toHaveBeenCalledTimes(4);
    expect(result.current.playing).toBe(false);
  });

  it('supports Media Session metadata, playback state, seek actions and cleanup', async () => {
    const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
    const mediaSession = {
      metadata: null as MediaMetadata | null,
      playbackState: 'none',
      setPositionState: vi.fn(),
      setActionHandler: vi.fn((action: MediaSessionAction, handler: MediaSessionActionHandler | null) => handlers.set(action, handler)),
    };
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: mediaSession });
    vi.stubGlobal('MediaMetadata', class {
      constructor(metadata: MediaMetadataInit) { Object.assign(this, metadata); }
    });
    const onError = vi.fn();
    const { result, unmount } = renderHook(() => useAudioPlayer(track, 0.8, false, onError));
    expect(mediaSession.metadata).toMatchObject({ title: track.title, artist: track.artist, artwork: [{ src: track.cover }] });
    act(() => handlers.get('play')?.({ action: 'play' }));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1));
    expect(mediaSession.playbackState).toBe('playing');
    act(() => handlers.get('seekto')?.({ action: 'seekto', seekTime: 45 }));
    expect(result.current.audioRef.current!.currentTime).toBe(45);
    expect(mediaSession.setPositionState).toHaveBeenLastCalledWith({ duration: 120, playbackRate: 1, position: 45 });
    act(() => handlers.get('pause')?.({ action: 'pause' }));
    expect(result.current.playing).toBe(false);
    expect(mediaSession.playbackState).toBe('paused');
    unmount();
    expect(mediaSession.metadata).toBeNull();
    expect(mediaSession.playbackState).toBe('none');
    expect(handlers.get('play')).toBeNull();
  });

  it('survives StrictMode effect cleanup without losing playback', async () => {
    const onError = vi.fn();
    const { result } = renderHook(() => useAudioPlayer(track, 0.8, false, onError), { wrapper: StrictMode });
    act(() => result.current.setPlaying(true));
    await waitFor(() => expect(result.current.audioRef.current!.src).toBe(track.audio));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  });
});
