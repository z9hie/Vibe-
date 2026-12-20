import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AudioLines,
  Check,
  ChevronDown,
  Compass,
  ExternalLink,
  GripVertical,
  Heart,
  ListMusic,
  LoaderCircle,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DEMO_TRACKS } from './demo';
import { fetchYouTubeTracks, searchError } from './youtube';
import { useAudioPlayer } from './useAudioPlayer';
import type { RepeatMode, Track, View } from './types';

const EMPTY_TRACK: Track = {
  id: 'empty', title: 'Выбери трек', artist: 'Найди любимую музыку', album: 'YouTube Music',
  duration: 0, cover: '', audio: '', shareUrl: 'https://music.youtube.com/', license: '',
  tags: ['music'], accent: '#c7f36b', source: 'youtube',
};

const GENRES = [
  ['electronic', 'Electronic'],
  ['pop', 'Pop'],
  ['rock', 'Rock'],
  ['hiphop', 'Hip-hop'],
  ['ambient', 'Ambient'],
  ['jazz', 'Jazz'],
] as const;

function readJson<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
}

function Cover({ track, className = '' }: { track: Track; className?: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [track.id, track.cover]);

  return (
    <div
      className={`cover ${className}`}
      style={{ '--cover-accent': track.accent } as CSSProperties}
    >
      {track.cover && !failed ? (
        <img
          src={track.cover}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="cover-fallback"><Music2 size={22} /></div>
      )}
    </div>
  );
}

function Visualizer({ playing, accent }: { playing: boolean; accent: string }) {
  return (
    <div className={`visualizer ${playing ? 'is-playing' : ''}`} style={{ color: accent }} aria-hidden="true">
      {[0, 1, 2, 3].map((bar) => <span key={bar} />)}
    </div>
  );
}

export default function App() {
  const isElectron = Boolean(window.vibe);
  const requestId = useRef(0);
  const toastTimer = useRef<number | undefined>(undefined);
  const searchRef = useRef<HTMLInputElement>(null);
  const dragState = useRef<{ pointerId: number; x: number; y: number; moved: boolean } | null>(null);
  const ignoreIslandClick = useRef(false);

  const [expanded, setExpanded] = useState(false);
  const youtubeConfigured = Boolean(window.vibe?.searchTracks);
  const [tracks, setTracks] = useState<Track[]>(youtubeConfigured ? [] : DEMO_TRACKS);
  const [queue, setQueue] = useState<Track[]>(youtubeConfigured ? [] : DEMO_TRACKS);
  const [current, setCurrent] = useState<Track>(youtubeConfigured ? EMPTY_TRACK : DEMO_TRACKS[0]);
  const [favorites, setFavorites] = useState<Track[]>(() => readJson('vibe:favorites', []));
  const [view, setView] = useState<View>('discover');
  const [query, setQuery] = useState('');
  const [activeTag, setActiveTag] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [volume, setVolume] = useState(() => {
    const saved = localStorage.getItem('vibe:volume');
    const stored = saved === null ? NaN : Number(saved);
    return Number.isFinite(stored) && stored >= 0 && stored <= 1 ? stored : 0.8;
  });
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [toast, setToast] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const isFavorite = favorites.some((track) => track.id === current.id);
  const hasTrack = current.id !== EMPTY_TRACK.id;
  const activeList = view === 'queue' ? queue : view === 'favorites' ? favorites : tracks;
  const currentIndex = queue.findIndex((track) => track.id === current.id);

  const notify = useCallback((message: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(''), 2400);
  }, []);

  const { audioRef, playing, setPlaying, buffering, currentTime, duration, seek: seekTo, restart } =
    useAudioPlayer(current, volume, muted, notify);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const toggleExpanded = useCallback((value?: boolean) => {
    const next = value ?? !expanded;
    setExpanded(next);
    window.vibe?.setExpanded(next).catch(() => undefined);
  }, [expanded]);

  const startIslandDrag = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (!window.vibe || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    dragState.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    void window.vibe.startWindowDrag().catch(() => {
      dragState.current = null;
    });
  };

  const moveIslandDrag = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const state = dragState.current;
    if (!state || event.pointerId !== state.pointerId) return;
    if (!state.moved && Math.hypot(event.clientX - state.x, event.clientY - state.y) < 3) return;
    state.moved = true;
    void window.vibe?.moveWindowDrag().catch(() => undefined);
  };

  const finishIslandDrag = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const state = dragState.current;
    if (!state || event.pointerId !== state.pointerId) return;
    dragState.current = null;
    if (state.moved) {
      ignoreIslandClick.current = true;
      window.setTimeout(() => { ignoreIslandClick.current = false; }, 0);
    }
    void window.vibe?.endWindowDrag().catch(() => undefined);
  };

  const loadTracks = useCallback(async (id: number) => {
    if (!youtubeConfigured) {
      const normalized = query.trim().toLowerCase();
      const demo = DEMO_TRACKS.filter((track) => {
        const matchesQuery = !normalized || `${track.title} ${track.artist} ${track.tags.join(' ')}`.toLowerCase().includes(normalized);
        const matchesTag = !activeTag || track.tags.includes(activeTag);
        return matchesQuery && matchesTag;
      });
      setTracks(demo);
      setError(demo.length ? '' : 'В демо ничего не найдено. Запусти приложение через Electron для поиска на YouTube.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const result = await fetchYouTubeTracks({
        query: view === 'search' ? query : '',
        tag: view === 'discover' ? activeTag : '',
      });
      if (id !== requestId.current) return;
      setTracks(result);
      if (!result.length) setError('Ничего не найдено. Попробуй другой запрос.');
    } catch (reason) {
      if (id !== requestId.current) return;
      setError(searchError(reason));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [activeTag, query, youtubeConfigured, view]);

  useEffect(() => {
    const id = ++requestId.current;
    if (view !== 'discover' && view !== 'search') {
      setLoading(false);
      return;
    }
    setLoading(youtubeConfigured);
    const timer = window.setTimeout(() => void loadTracks(id), query && view === 'search' ? 450 : 0);
    return () => {
      window.clearTimeout(timer);
      requestId.current += 1;
    };
  }, [loadTracks, query, reloadKey, view, youtubeConfigured]);

  useEffect(() => {
    localStorage.setItem('vibe:favorites', JSON.stringify(favorites.map((track) =>
      track.source === 'youtube' ? { ...track, audio: '', streamExpiresAt: undefined } : track)));
  }, [favorites]);

  useEffect(() => {
    localStorage.setItem('vibe:volume', String(volume));
  }, [volume]);

  useEffect(() => {
    return window.vibe?.onExpanded((value) => setExpanded(value));
  }, []);

  const playTrack = useCallback((track: Track, list: Track[]) => {
    setQueue(list);
    if (track.id === current.id) {
      setPlaying((value) => !value);
      return;
    }
    setCurrent(track);
    setPlaying(true);
    setError('');
  }, [current.id]);

  const togglePlay = useCallback(() => {
    if (!current && queue.length) setCurrent(queue[0]);
    setPlaying((value) => !value);
  }, [current, queue]);

  const nextTrack = useCallback((fromEnded = false) => {
    if (!queue.length) return;

    if (shuffle && queue.length > 1) {
      const choices = queue.filter((track) => track.id !== current.id);
      setCurrent(choices[Math.floor(Math.random() * choices.length)]);
      setPlaying(true);
      return;
    }

    if (currentIndex >= 0 && currentIndex < queue.length - 1) {
      setCurrent(queue[currentIndex + 1]);
      setPlaying(true);
    } else if (repeat === 'all' || !fromEnded) {
      if (queue[0].id === current.id) restart();
      else setCurrent(queue[0]);
      setPlaying(true);
    } else {
      setPlaying(false);
      seekTo(0);
    }
  }, [current.id, currentIndex, queue, repeat, restart, seekTo, shuffle, setPlaying]);

  const previousTrack = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      seekTo(0);
      return;
    }
    if (!queue.length) return;
    const index = currentIndex <= 0 ? queue.length - 1 : currentIndex - 1;
    if (queue[index].id === current.id) restart();
    else setCurrent(queue[index]);
    setPlaying(true);
  }, [audioRef, current.id, currentIndex, queue, restart, seekTo, setPlaying]);

  const handleEnded = useCallback(() => {
    if (repeat === 'one') restart();
    else nextTrack(true);
  }, [nextTrack, repeat, restart]);

  useEffect(() => {
    const audio = audioRef.current;
    audio?.addEventListener('ended', handleEnded);
    return () => audio?.removeEventListener('ended', handleEnded);
  }, [audioRef, handleEnded]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const handlers: Array<[MediaSessionAction, () => void]> = [
      ['previoustrack', previousTrack],
      ['nexttrack', () => nextTrack(false)],
    ];
    for (const [action, handler] of handlers) {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch {}
    }
    return () => {
      for (const [action] of handlers) {
        try { navigator.mediaSession.setActionHandler(action, null); } catch {}
      }
    };
  }, [nextTrack, previousTrack]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';

      if (event.key === 'Escape') {
        if (expanded) toggleExpanded(false);
        return;
      }
      if (typing) return;

      if (event.code === 'Space') {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowRight' && event.ctrlKey) {
        nextTrack(false);
      } else if (event.key === 'ArrowLeft' && event.ctrlKey) {
        previousTrack();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded, nextTrack, previousTrack, toggleExpanded, togglePlay]);

  const toggleFavorite = (track: Track) => {
    const exists = favorites.some((item) => item.id === track.id);
    setFavorites((items) => exists ? items.filter((item) => item.id !== track.id) : [track, ...items]);
    notify(exists ? 'Удалено из избранного' : 'Добавлено в избранное');
  };

  const addToQueue = (track: Track) => {
    if (queue.some((item) => item.id === track.id)) {
      notify('Трек уже в очереди');
      return;
    }
    setQueue((items) => [...items, track]);
    notify('Добавлено в очередь');
  };

  const seek = (value: number) => {
    seekTo((value / 1000) * duration);
  };

  const openExternal = (url: string) => {
    if (window.vibe) window.vibe.openExternal(url).catch(() => undefined);
    else window.open(url, '_blank', 'noopener,noreferrer');
  };

  const selectView = (next: View) => {
    setView(next);
    if (next === 'search') window.setTimeout(() => searchRef.current?.focus(), 100);
  };

  const currentProgress = duration ? (currentTime / duration) * 1000 : 0;
  const heading = view === 'discover' ? 'Сейчас в vibe' : view === 'search' ? 'Поиск музыки' : view === 'queue' ? 'Очередь' : 'Избранное';

  const listContent = useMemo(() => {
    if ((view === 'discover' || view === 'search') && loading) {
      return <div className="list-state"><LoaderCircle className="spin" size={24} /><span>Ищем треки…</span></div>;
    }
    if ((view === 'discover' || view === 'search') && error) {
      return (
        <div className="list-state error-state">
          <AudioLines size={25} />
          <span>{error}</span>
          <button onClick={() => setReloadKey((value) => value + 1)}>Повторить</button>
        </div>
      );
    }
    if (!activeList.length) {
      return (
        <div className="list-state">
          {view === 'favorites' ? <Heart size={25} /> : <ListMusic size={25} />}
          <span>{view === 'favorites' ? 'Здесь появятся любимые треки' : 'Очередь пока пуста'}</span>
        </div>
      );
    }

    return activeList.map((track, index) => {
      const active = track.id === current.id;
      const liked = favorites.some((item) => item.id === track.id);
      return (
        <motion.article
          layout
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: Math.min(index * 0.018, 0.18) }}
          className={`track-row ${active ? 'active' : ''}`}
          key={`${view}-${track.id}`}
        >
          <button className="track-play" onClick={() => playTrack(track, activeList)}>
            <div className="track-cover-wrap">
              <Cover track={track} className="track-cover" />
              <span className="track-hover-icon">{active && playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</span>
              {active && <span className="track-active-dot" />}
            </div>
            <span className="track-copy">
              <strong style={active ? { color: track.accent } : undefined}>{track.title}</strong>
              <small>{track.artist}</small>
            </span>
          </button>
          <span className="track-meta">
            {track.tags[0] && <em>{track.tags[0]}</em>}
            <small>{active && duration ? formatTime(duration) : track.duration ? formatTime(track.duration) : '—'}</small>
          </span>
          <div className="track-actions">
            <button
              className={liked ? 'liked' : ''}
              onClick={() => toggleFavorite(track)}
              aria-label={liked ? 'Убрать из избранного' : 'Добавить в избранное'}
              title="В избранное"
            >
              <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
            </button>
            {view !== 'queue' && (
              <button onClick={() => addToQueue(track)} aria-label="Добавить в очередь" title="В очередь">
                <Plus size={16} />
              </button>
            )}
          </div>
        </motion.article>
      );
    });
  }, [activeList, current.id, duration, error, favorites, loading, playTrack, playing, view]);

  return (
    <main className={`app-stage ${isElectron ? 'electron-stage' : 'browser-stage'}`}>
      <AnimatePresence mode="wait" initial={false}>
        {!expanded ? (
          <motion.section
            key="island"
            className="island collapsed"
            initial={{ opacity: 0, y: -12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
            transition={{ type: 'spring', stiffness: 480, damping: 34 }}
            onContextMenu={(event) => { event.preventDefault(); toggleExpanded(true); }}
            onClick={() => {
              if (ignoreIslandClick.current) return;
              toggleExpanded(true);
            }}
            title="ПКМ — открыть VibePlayer"
            style={{ '--accent': current.accent } as CSSProperties}
          >
            <span
              className="island-drag-handle no-drag"
              role="img"
              aria-label="Переместить островок"
              title="Перетащить островок"
              onPointerDown={startIslandDrag}
              onPointerMove={moveIslandDrag}
              onPointerUp={finishIslandDrag}
              onPointerCancel={finishIslandDrag}
            >
              <GripVertical size={15} />
            </span>
            <Cover track={current} className="island-cover" />
            <div className="island-copy">
              <strong>{current.title}</strong>
              <span>{current.artist}</span>
            </div>
            <Visualizer playing={playing} accent={current.accent} />
            <button
              className="island-play"
              disabled={!hasTrack}
              onClick={(event) => { event.stopPropagation(); togglePlay(); }}
              aria-label={playing ? 'Пауза' : 'Играть'}
            >
              {buffering ? <LoaderCircle className="spin" size={17} /> : playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
            </button>
          </motion.section>
        ) : (
          <motion.section
            key="player"
            className="island expanded"
            initial={{ opacity: 0, y: -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            style={{ '--accent': current.accent } as CSSProperties}
          >
            <header className="player-header drag-region">
              <div className="brand">
                <span className="brand-mark"><AudioLines size={18} /></span>
                <span>VIBE<small>PLAYER</small></span>
              </div>
              <div className="header-status">
                <i className={youtubeConfigured ? 'online' : ''} />
                {youtubeConfigured ? 'YouTube Music' : 'Demo'}
              </div>
              <div className="header-actions no-drag">
                <button onClick={() => toggleExpanded(false)} aria-label="Свернуть" title="Свернуть (Esc)">
                  <ChevronDown size={19} />
                </button>
              </div>
            </header>

            <section className="now-playing">
              <Cover track={current} className="hero-cover" />
              <div className="now-copy">
                <span className="eyebrow">{buffering ? 'ЗАГРУЖАЕМ АУДИО…' : playing ? 'СЕЙЧАС ИГРАЕТ' : 'ТВОЙ VIBE'}</span>
                <h1>{current.title}</h1>
                <p>{current.artist}</p>
                <small>{current.album}</small>
                <div className="now-badges">
                  <span>{current.tags[0] || 'music'}</span>
                  <button onClick={() => openExternal(current.shareUrl)} title="Открыть источник">
                    <ExternalLink size={12} /> {current.source === 'youtube' ? 'YouTube' : 'Demo'}
                  </button>
                </div>
              </div>
              <button
                className={`favorite-main ${isFavorite ? 'liked' : ''}`}
                disabled={!hasTrack}
                onClick={() => toggleFavorite(current)}
                aria-label="В избранное"
              >
                <Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} />
              </button>
            </section>

            <section className="transport">
              <div className="timeline">
                <span>{formatTime(currentTime)}</span>
                <input
                  aria-label="Позиция воспроизведения"
                  type="range"
                  min="0"
                  max="1000"
                  disabled={!duration}
                  value={currentProgress}
                  onChange={(event) => seek(Number(event.target.value))}
                  style={{ '--range-progress': `${currentProgress / 10}%` } as CSSProperties}
                />
                <span>{formatTime(duration)}</span>
              </div>
              <div className="transport-row">
                <button className={shuffle ? 'toggled' : ''} onClick={() => setShuffle((value) => !value)} title="Shuffle">
                  <Shuffle size={17} />
                </button>
                <button onClick={previousTrack} title="Предыдущий"><SkipBack size={21} fill="currentColor" /></button>
                <button className="play-main" disabled={!hasTrack} onClick={togglePlay} aria-label={playing ? 'Пауза' : 'Играть'} title={playing ? 'Пауза' : 'Играть'}>
                  {buffering ? <LoaderCircle className="spin" size={24} /> : playing ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
                </button>
                <button onClick={() => nextTrack(false)} title="Следующий"><SkipForward size={21} fill="currentColor" /></button>
                <button
                  className={repeat !== 'off' ? 'toggled' : ''}
                  onClick={() => setRepeat((value) => value === 'off' ? 'all' : value === 'all' ? 'one' : 'off')}
                  title="Повтор"
                >
                  {repeat === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}
                </button>
                <div className="volume-control">
                  <button onClick={() => setMuted((value) => !value)} title={muted ? 'Включить звук' : 'Выключить звук'}>
                    {muted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
                  </button>
                  <input
                    aria-label="Громкость"
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={muted ? 0 : volume}
                    style={{ '--range-progress': `${(muted ? 0 : volume) * 100}%` } as CSSProperties}
                    onChange={(event) => { setMuted(false); setVolume(Number(event.target.value)); }}
                  />
                </div>
              </div>
            </section>

            <nav className="tabs">
              <button className={view === 'discover' ? 'selected' : ''} onClick={() => selectView('discover')}>
                <Compass size={16} /><span>Обзор</span>
              </button>
              <button className={view === 'search' ? 'selected' : ''} onClick={() => selectView('search')}>
                <Search size={16} /><span>Поиск</span>
              </button>
              <button className={view === 'queue' ? 'selected' : ''} onClick={() => selectView('queue')}>
                <ListMusic size={16} /><span>Очередь</span><i>{queue.length}</i>
              </button>
              <button className={view === 'favorites' ? 'selected' : ''} onClick={() => selectView('favorites')}>
                <Heart size={16} /><span>Любимое</span>
              </button>
            </nav>

            <section className="library">
              {(view === 'discover' || view === 'search') && (
                <div className="library-tools">
                  <div className="section-heading">
                    <div><span className="eyebrow">{youtubeConfigured ? 'YOUTUBE MUSIC' : 'DEMO CATALOG'}</span><h2>{heading}</h2></div>
                    <span className="catalog-status">{youtubeConfigured ? 'Только песни' : 'Демо-каталог'}</span>
                  </div>
                  {view === 'search' && (
                    <label className="search-box">
                      {loading ? <LoaderCircle className="spin" size={17} /> : <Search size={17} />}
                      <input
                        aria-label="Поиск музыки"
                        maxLength={300}
                        ref={searchRef}
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Трек, артист или настроение…"
                        autoComplete="off"
                      />
                      {query && <button onClick={() => setQuery('')} aria-label="Очистить"><X size={15} /></button>}
                    </label>
                  )}
                  {view === 'discover' && <div className="genre-list">
                    <button className={!activeTag ? 'selected' : ''} onClick={() => setActiveTag('')}>Для тебя</button>
                    {GENRES.map(([id, label]) => (
                      <button key={id} className={activeTag === id ? 'selected' : ''} onClick={() => setActiveTag(activeTag === id ? '' : id)}>{label}</button>
                    ))}
                  </div>}
                </div>
              )}

              {(view === 'queue' || view === 'favorites') && (
                <div className="library-title-row">
                  <div><span className="eyebrow">МОЯ МУЗЫКА</span><h2>{heading}</h2></div>
                  {view === 'queue' && <button onClick={() => { setQueue([]); notify('Очередь очищена'); }} title="Очистить очередь"><Trash2 size={16} /></button>}
                </div>
              )}

              {!youtubeConfigured && view === 'discover' && (
                <div className="demo-banner">
                  <span><AudioLines size={17} /></span>
                  <span><strong>Поиск YouTube недоступен</strong><small>Запусти VibePlayer как приложение, чтобы искать музыку на YouTube</small></span>
                </div>
              )}

              <div className="track-list" aria-busy={loading}>{listContent}</div>
            </section>

            <footer className="player-footer">
              <span><i className={playing ? 'pulse' : ''} /> {buffering ? 'Загрузка аудио…' : playing ? 'Воспроизведение' : 'Пауза'}</span>
              <span><kbd>Space</kbd> play <kbd>Ctrl</kbd> + <kbd>←</kbd><kbd>→</kbd></span>
            </footer>

            <AnimatePresence>
              {toast && <motion.div className="toast" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 5 }}><Check size={15} />{toast}</motion.div>}
            </AnimatePresence>
          </motion.section>
        )}
      </AnimatePresence>

      {!isElectron && !expanded && <div className="preview-hint">ПКМ по Dynamic Island — открыть плеер <span>•</span> Space — play/pause</div>}
    </main>
  );
}
