import { useCallback, useEffect, useRef, useState } from 'react';
import type { Track } from './types';
import { resolveAudioUrl, searchError } from './youtube';

export function useAudioPlayer(track: Track, volume: number, muted: boolean, onError: (message: string) => void) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const generation = useRef(0);
  const ready = useRef(false);
  const preparing = useRef(false);
  const refresh = useRef(false);
  const expiresAt = useRef(0);
  const desiredPlaying = useRef(false);
  const recovering = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(track.duration);
  const [restartKey, setRestartKey] = useState(0);

  const fail = useCallback((message: string) => {
    ready.current = false;
    refresh.current = true;
    recovering.current = false;
    setPlaying(false);
    setBuffering(false);
    onError(message);
  }, [onError]);

  const recover = useCallback(async (audio: HTMLAudioElement, version: number, initialError: unknown) => {
    if (recovering.current || version !== generation.current || !desiredPlaying.current) return;
    recovering.current = true;
    preparing.current = true;
    ready.current = false;
    refresh.current = true;
    setBuffering(true);
    let lastError = initialError;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => window.setTimeout(resolve, 300 * attempt));
      if (version !== generation.current || !desiredPlaying.current) {
        recovering.current = false;
        preparing.current = false;
        return;
      }
      try {
        const url = await resolveAudioUrl(track, true);
        if (!url) throw new Error('Для этого трека не удалось получить аудиопоток.');
        if (version !== generation.current || !desiredPlaying.current) {
          recovering.current = false;
          preparing.current = false;
          return;
        }
        const resumeAt = Number.isFinite(audio.currentTime) ? Math.max(0, audio.currentTime) : 0;
        audio.pause();
        audio.src = url;
        audio.load();
        if (resumeAt > 0) {
          const restorePosition = () => {
            if (version !== generation.current || !desiredPlaying.current) return;
            const mediaDuration = audio.duration;
            const latestPosition = Number.isFinite(mediaDuration) && mediaDuration > 0
              ? Math.min(resumeAt, Math.max(0, mediaDuration - 0.25))
              : resumeAt;
            try { audio.currentTime = latestPosition; } catch {}
          };
          if (audio.readyState >= 1) restorePosition();
          else audio.addEventListener('loadedmetadata', restorePosition, { once: true });
        }
        const expiration = Number(new URL(url).searchParams.get('expire')) * 1000;
        expiresAt.current = expiration > 0 ? expiration : Date.now() + 10 * 60_000;
        await audio.play();
        ready.current = true;
        refresh.current = false;
        recovering.current = false;
        preparing.current = false;
        return;
      } catch (reason) {
        lastError = reason;
        if (reason instanceof DOMException && reason.name === 'AbortError') {
          recovering.current = false;
          preparing.current = false;
          return;
        }
      }
    }
    preparing.current = false;
    fail(searchError(lastError));
  }, [fail, track]);

  const start = useCallback((audio: HTMLAudioElement, version: number) => {
    if (audio.ended) audio.currentTime = 0;
    audio.volume = Math.min(1, Math.max(0, volume));
    audio.muted = muted;
    setBuffering(true);
    audio.play().catch((reason: unknown) => {
      if (version !== generation.current || !desiredPlaying.current) return;
      if (reason instanceof DOMException && reason.name === 'AbortError') return;
      void recover(audio, version, reason);
    });
  }, [muted, recover, volume]);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'none';
    audioRef.current = audio;
    const updateTime = () => setCurrentTime(audio.currentTime);
    const onPlaying = () => {
      recovering.current = false;
      setBuffering(false);
    };
    const onWaiting = () => { if (desiredPlaying.current) setBuffering(true); };
    const onFailure = () => {
      if (audio.getAttribute('src') && desiredPlaying.current) {
        void recover(audio, generation.current, new Error('Аудиопоток оборвался.'));
      }
    };
    audio.addEventListener('timeupdate', updateTime);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('stalled', onWaiting);
    audio.addEventListener('error', onFailure);
    return () => {
      generation.current += 1;
      audio.removeEventListener('timeupdate', updateTime);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('stalled', onWaiting);
      audio.removeEventListener('error', onFailure);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audioRef.current = null;
    };
  }, [recover]);

  useEffect(() => { desiredPlaying.current = playing; }, [playing]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = Math.min(1, Math.max(0, volume));
    audio.muted = muted;
  }, [muted, volume, fail]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    generation.current += 1;
    ready.current = false;
    preparing.current = false;
    recovering.current = false;
    refresh.current = false;
    expiresAt.current = 0;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    setCurrentTime(0);
    setDuration(track.duration);
    setBuffering(false);
    const updateDuration = () => {
      setDuration(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : track.duration);
    };
    audio.addEventListener('loadedmetadata', updateDuration);
    audio.addEventListener('durationchange', updateDuration);
    return () => {
      audio.removeEventListener('loadedmetadata', updateDuration);
      audio.removeEventListener('durationchange', updateDuration);
    };
  }, [track, fail]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!playing) {
      audio.pause();
      setBuffering(false);
      return;
    }
    if (!track.audio && !track.youtubeId) {
      setPlaying(false);
      return;
    }
    if (track.source === 'youtube' && expiresAt.current <= Date.now() + 60_000) ready.current = false;
    if (ready.current) {
      start(audio, generation.current);
      return;
    }
    setBuffering(true);
    if (preparing.current) return;
    preparing.current = true;
    const version = generation.current;
    resolveAudioUrl(track, refresh.current).then((url) => {
      if (version !== generation.current) return;
      if (!url) throw new Error('Для этого трека нет аудиопотока. Выполни поиск заново.');
      audio.src = url;
      audio.load();
      const expiration = Number(new URL(url).searchParams.get('expire')) * 1000;
      expiresAt.current = expiration > 0 ? expiration : Date.now() + 10 * 60_000;
      ready.current = true;
      preparing.current = false;
      if (desiredPlaying.current) start(audio, version);
    }).catch((reason: unknown) => {
      if (version !== generation.current) return;
      preparing.current = false;
      void recover(audio, version, reason);
    });
  }, [fail, playing, recover, restartKey, start, track]);

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !ready.current || !Number.isFinite(seconds) || !Number.isFinite(duration) || duration <= 0) return;
    const position = Math.min(duration, Math.max(0, seconds));
    audio.currentTime = position;
    setCurrentTime(position);
  }, [duration]);

  const restart = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setCurrentTime(0);
    setPlaying(true);
    setRestartKey((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album,
        artwork: track.cover ? [{ src: track.cover }] : [],
      });
    } catch {}
    return () => { navigator.mediaSession.metadata = null; };
  }, [track]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    try {
      navigator.mediaSession.setPositionState(duration > 0 && Number.isFinite(duration)
        ? { duration, playbackRate: 1, position: Math.min(duration, Math.max(0, currentTime)) }
        : {});
    } catch {}
  }, [currentTime, duration, playing]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ['play', () => setPlaying(true)],
      ['pause', () => setPlaying(false)],
      ['stop', () => { setPlaying(false); seek(0); }],
      ['seekto', (details) => { if (details.seekTime !== undefined) seek(details.seekTime); }],
      ['seekbackward', (details) => seek((audioRef.current?.currentTime || 0) - (details.seekOffset ?? 10))],
      ['seekforward', (details) => seek((audioRef.current?.currentTime || 0) + (details.seekOffset ?? 10))],
    ];
    for (const [action, handler] of handlers) {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch {}
    }
    return () => {
      for (const [action] of handlers) {
        try { navigator.mediaSession.setActionHandler(action, null); } catch {}
      }
      navigator.mediaSession.playbackState = 'none';
    };
  }, [seek]);

  return { audioRef, playing, setPlaying, buffering, currentTime, duration, seek, restart };
}
