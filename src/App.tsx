import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AudioLines,
  Check,
  ChevronDown,
  Compass,
  ExternalLink,
  Heart,
  KeyRound,
  Library,
  ListMusic,
  LoaderCircle,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DEMO_TRACKS } from './demo';
import { fetchJamendoTracks } from './jamendo';
import type { RepeatMode, Track, View } from './types';

const GENRES = [
  ['electronic', 'Electronic'],
  ['pop', 'Pop'],
  ['rock', 'Rock'],
  ['hiphop', 'Hip-hop'],
  ['ambient', 'Ambient'],
  ['jazz', 'Jazz'],
] as const;

const isElectron = Boolean(window.vibe);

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
  const audioRef = useRef<HTMLAudioElement>(null);
  const requestId = useRef(0);
  const toastTimer = useRef<number | undefined>(undefined);
  const searchRef = useRef<HTMLInputElement>(null);

  const [expanded, setExpanded] = useState(false);
  const [clientId, setClientId] = useState(
    () => localStorage.getItem('vibe:jamendo-client-id') || import.meta.env.VITE_JAMENDO_CLIENT_ID || '',
  );
  const [draftClientId, setDraftClientId] = useState(clientId);
  const [tracks, setTracks] = useState<Track[]>(DEMO_TRACKS);
  const [queue, setQueue] = useState<Track[]>(DEMO_TRACKS);
  const [current, setCurrent] = useState<Track>(DEMO_TRACKS[0]);
  const [favorites, setFavorites] = useState<Track[]>(() => readJson('vibe:favorites', []));
  const [view, setView] = useState<View>('discover');
  const [query, setQuery] = useState('');
  const [activeTag, setActiveTag] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(() => {
    const stored = Number(localStorage.getItem('vibe:volume'));
    return Number.isFinite(stored) && stored >= 0 && stored <= 1 ? stored : 0.8;
  });
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const isFavorite = favorites.some((track) => track.id === current.id);
  const activeList = view === 'queue' ? queue : view === 'favorites' ? favorites : tracks;
  const currentIndex = queue.findIndex((track) => track.id === current.id);

  const notify = useCallback((message: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(''), 2400);
  }, []);

  const toggleExpanded = useCallback((value?: boolean) => {
    const next = value ?? !expanded;
    setExpanded(next);
    window.vibe?.setExpanded(next).catch(() => undefined);
  }, [expanded]);

  const loadTracks = useCallback(async () => {
    if (!clientId.trim()) {
      const normalized = query.trim().toLowerCase();
      const demo = DEMO_TRACKS.filter((track) => {
        const matchesQuery = !normalized || `${track.title} ${track.artist} ${track.tags.join(' ')}`.toLowerCase().includes(normalized);
        const matchesTag = !activeTag || track.tags.includes(activeTag);
        return matchesQuery && matchesTag;
      });
      setTracks(demo);
      setError(demo.length ? '' : 'В демо ничего не найдено. Подключи Jamendo для поиска по каталогу.');
      setLoading(false);
      return;
    }

    const id = ++requestId.current;
    setLoading(true);
    setError('');

    try {
      const result = await fetchJamendoTracks({
        clientId,
        query: view === 'search' ? query : '',
        tag: activeTag,
      });
      if (id !== requestId.current) return;
      setTracks(result);
      if (!result.length) setError('Ничего не найдено. Попробуй другой запрос.');
    } catch (reason) {
      if (id !== requestId.current) return;
      setError(reason instanceof Error ? reason.message : 'Не удалось загрузить музыку');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [activeTag, clientId, query, view]);

  useEffect(() => {
    if (view !== 'discover' && view !== 'search') return;
    const timer = window.setTimeout(loadTracks, query && view === 'search' ? 450 : 0);
    return () => window.clearTimeout(timer);
  }, [loadTracks, query, reloadKey, view]);

  useEffect(() => {
    localStorage.setItem('vibe:favorites', JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    localStorage.setItem('vibe:volume', String(volume));
    const audio = audioRef.current;
    if (audio) {
      audio.volume = volume;
      audio.muted = muted;
    }
  }, [muted, volume]);

  useEffect(() => window.vibe?.onExpanded((value) => setExpanded(value)), []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.src = current.audio;
    audio.load();
    setCurrentTime(0);
    setDuration(current.duration);
  }, [current]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.play().catch(() => {
        setPlaying(false);
        notify('Нажми Play ещё раз — источник не ответил');
      });
    } else {
      audio.pause();
    }
  }, [current, notify, playing]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: current.title,
        artist: current.artist,
        album: current.album,
        artwork: current.cover ? [{ src: current.cover, sizes: '300x300' }] : [],
      });
    } catch {
      // Media Session is optional in some WebView versions.
    }
  }, [current]);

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
      setCurrent(queue[0]);
      setPlaying(true);
    } else {
      setPlaying(false);
      setCurrentTime(0);
      if (audioRef.current) audioRef.current.currentTime = 0;
    }
  }, [current.id, currentIndex, queue, repeat, shuffle]);

  const previousTrack = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    if (!queue.length) return;
    const index = currentIndex <= 0 ? queue.length - 1 : currentIndex - 1;
    setCurrent(queue[index]);
    setPlaying(true);
  }, [currentIndex, queue]);

  const handleEnded = useCallback(() => {
    if (repeat === 'one' && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => setPlaying(false));
      return;
    }
    nextTrack(true);
  }, [nextTrack, repeat]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const handlers: Array<[MediaSessionAction, () => void]> = [
      ['play', () => setPlaying(true)],
      ['pause', () => setPlaying(false)],
      ['previoustrack', previousTrack],
      ['nexttrack', () => nextTrack(false)],
    ];
    try {
      handlers.forEach(([action, handler]) => navigator.mediaSession.setActionHandler(action, handler));
    } catch {
      // Unsupported actions can safely be ignored.
    }
  }, [nextTrack, previousTrack]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';

      if (event.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (expanded) toggleExpanded(false);
        return;
      }
      if (typing || settingsOpen) return;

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
  }, [expanded, nextTrack, previousTrack, settingsOpen, toggleExpanded, togglePlay]);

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

  const saveSettings = (event: FormEvent) => {
    event.preventDefault();
    const value = draftClientId.trim();
    setClientId(value);
    if (value) localStorage.setItem('vibe:jamendo-client-id', value);
    else localStorage.removeItem('vibe:jamendo-client-id');
    setSettingsOpen(false);
    setView('discover');
    notify(value ? 'Jamendo подключён' : 'Включён демо‑режим');
  };

  const seek = (value: number) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const nextTime = (value / 1000) * duration;
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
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
            <small>{formatTime(track.duration)}</small>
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
  }, [activeList, current.id, error, favorites, loading, playTrack, playing, view]);

  return (
    <main className={`app-stage ${isElectron ? 'electron-stage' : 'browser-stage'}`}>
      <audio
        ref={audioRef}
        preload="none"
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || current.duration)}
        onEnded={handleEnded}
        onError={() => {
          if (playing) notify('Поток недоступен — выбери другой трек');
          setPlaying(false);
        }}
      />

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
            onClick={() => toggleExpanded(true)}
            title="ПКМ — открыть VibePlayer"
            style={{ '--accent': current.accent } as CSSProperties}
          >
            <Cover track={current} className="island-cover" />
            <div className="island-copy">
              <strong>{current.title}</strong>
              <span>{current.artist}</span>
            </div>
            <Visualizer playing={playing} accent={current.accent} />
            <button
              className="island-play"
              onClick={(event) => { event.stopPropagation(); togglePlay(); }}
              aria-label={playing ? 'Пауза' : 'Играть'}
            >
              {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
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
                <i className={clientId ? 'online' : ''} />
                {clientId ? 'Jamendo' : 'Demo'}
              </div>
              <div className="header-actions no-drag">
                <button onClick={() => { setDraftClientId(clientId); setSettingsOpen(true); }} aria-label="Настройки" title="Настройки">
                  <Settings size={17} />
                </button>
                <button onClick={() => toggleExpanded(false)} aria-label="Свернуть" title="Свернуть (Esc)">
                  <ChevronDown size={19} />
                </button>
              </div>
            </header>

            <section className="now-playing">
              <Cover track={current} className="hero-cover" />
              <div className="now-copy">
                <span className="eyebrow">{playing ? 'СЕЙЧАС ИГРАЕТ' : 'ТВОЙ VIBE'}</span>
                <h1>{current.title}</h1>
                <p>{current.artist}</p>
                <small>{current.album}</small>
                <div className="now-badges">
                  <span>{current.tags[0] || 'music'}</span>
                  <button onClick={() => openExternal(current.shareUrl)} title="Открыть источник">
                    <ExternalLink size={12} /> {current.id.startsWith('demo') ? 'Demo' : 'Jamendo'}
                  </button>
                </div>
              </div>
              <button
                className={`favorite-main ${isFavorite ? 'liked' : ''}`}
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
                <button className="play-main" onClick={togglePlay} title={playing ? 'Пауза' : 'Играть'}>
                  {playing ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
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
                    <div><span className="eyebrow">JAMENDO CATALOG</span><h2>{heading}</h2></div>
                    {!clientId && <button className="connect-button" onClick={() => setSettingsOpen(true)}><KeyRound size={14} /> Подключить</button>}
                  </div>
                  {view === 'search' && (
                    <label className="search-box">
                      <Search size={17} />
                      <input
                        ref={searchRef}
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Трек, артист или настроение…"
                        autoComplete="off"
                      />
                      {query && <button onClick={() => setQuery('')} aria-label="Очистить"><X size={15} /></button>}
                    </label>
                  )}
                  <div className="genre-list">
                    <button className={!activeTag ? 'selected' : ''} onClick={() => setActiveTag('')}>Для тебя</button>
                    {GENRES.map(([id, label]) => (
                      <button key={id} className={activeTag === id ? 'selected' : ''} onClick={() => setActiveTag(activeTag === id ? '' : id)}>{label}</button>
                    ))}
                  </div>
                </div>
              )}

              {(view === 'queue' || view === 'favorites') && (
                <div className="library-title-row">
                  <div><span className="eyebrow">МОЯ МУЗЫКА</span><h2>{heading}</h2></div>
                  {view === 'queue' && <button onClick={() => { setQueue([]); notify('Очередь очищена'); }} title="Очистить очередь"><Trash2 size={16} /></button>}
                </div>
              )}

              {!clientId && view === 'discover' && (
                <button className="demo-banner" onClick={() => setSettingsOpen(true)}>
                  <span><KeyRound size={17} /></span>
                  <span><strong>Демо‑режим</strong><small>Добавь Jamendo client_id для полного каталога</small></span>
                  <ChevronDown size={16} className="rotate-arrow" />
                </button>
              )}

              <div className="track-list">{listContent}</div>
            </section>

            <footer className="player-footer">
              <span><i className={playing ? 'pulse' : ''} /> {playing ? 'Воспроизведение' : 'Пауза'}</span>
              <span><kbd>Space</kbd> play <kbd>Ctrl</kbd> + <kbd>←</kbd><kbd>→</kbd></span>
            </footer>

            <AnimatePresence>
              {settingsOpen && (
                <motion.div className="settings-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <motion.form
                    className="settings-panel"
                    initial={{ y: 18, scale: 0.98 }}
                    animate={{ y: 0, scale: 1 }}
                    exit={{ y: 12, scale: 0.98 }}
                    onSubmit={saveSettings}
                  >
                    <div className="settings-heading">
                      <span className="settings-icon"><KeyRound size={21} /></span>
                      <div><span className="eyebrow">ИСТОЧНИК МУЗЫКИ</span><h2>Подключить Jamendo</h2></div>
                      <button type="button" onClick={() => setSettingsOpen(false)}><X size={18} /></button>
                    </div>
                    <p>Создай бесплатное приложение в Jamendo Developer Portal и вставь его <b>client_id</b>. Это не пароль.</p>
                    <button type="button" className="developer-link" onClick={() => openExternal('https://devportal.jamendo.com/')}>
                      Открыть Developer Portal <ExternalLink size={14} />
                    </button>
                    <label className="client-field">
                      <span>Jamendo client_id</span>
                      <input
                        value={draftClientId}
                        onChange={(event) => setDraftClientId(event.target.value)}
                        placeholder="Например, 7a1b2c3d"
                        autoFocus
                        spellCheck={false}
                      />
                    </label>
                    <div className="settings-note"><Library size={17} /><span>Треки воспроизводятся через официальный API Jamendo. Права и лицензии принадлежат авторам.</span></div>
                    <div className="settings-actions">
                      {clientId && <button type="button" className="secondary" onClick={() => {
                        setDraftClientId('');
                        setClientId('');
                        localStorage.removeItem('vibe:jamendo-client-id');
                        setSettingsOpen(false);
                        setView('discover');
                        notify('Jamendo отключён, включён демо‑режим');
                      }}>Отключить</button>}
                      <button type="submit" className="primary"><Check size={17} /> Сохранить</button>
                    </div>
                  </motion.form>
                </motion.div>
              )}
            </AnimatePresence>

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