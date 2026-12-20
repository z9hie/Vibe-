import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import type { SearchTrackResult, VibeBridge } from '../types';

const result: SearchTrackResult = {
  id: 'M7lc1UVf-VE',
  title: 'Audio stream test',
  author: 'Test Artist',
  duration: 120,
  cover: 'https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg',
  streamUrl: `https://audio.googlevideo.com/music.m4a?expire=${Math.floor(Date.now() / 1000) + 3600}`,
};

function createBridge(): VibeBridge {
  return {
    searchTrack: vi.fn().mockResolvedValue(result),
    searchTracks: vi.fn().mockResolvedValue([result]),
    resolveTrack: vi.fn().mockResolvedValue(result),
    setExpanded: vi.fn().mockResolvedValue(true),
    startWindowDrag: vi.fn().mockResolvedValue(true),
    moveWindowDrag: vi.fn().mockResolvedValue(true),
    endWindowDrag: vi.fn().mockResolvedValue(undefined),
    hide: vi.fn().mockResolvedValue(undefined),
    quit: vi.fn().mockResolvedValue(undefined),
    openExternal: vi.fn().mockResolvedValue(undefined),
    onExpanded: () => () => undefined,
  };
}

async function openAndPlay() {
  window.vibe = createBridge();
  const rendered = render(<App />);
  fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
  fireEvent.click(await screen.findByRole('button', { name: /Audio stream test/ }));
  await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
  const audio = vi.mocked(HTMLMediaElement.prototype.play).mock.contexts.at(-1) as HTMLAudioElement;
  return { ...rendered, audio };
}

describe('VibePlayer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    delete window.vibe;
  });

  afterEach(() => cleanup());

  it('shows the collapsed Dynamic Island and starts demo playback', async () => {
    render(<App />);
    expect(screen.getByText('Neon Motion')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Играть' }));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
  });

  it('opens the mini player with a right click', async () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    expect(await screen.findByText('ТВОЙ VIBE')).toBeInTheDocument();
    expect(screen.getByText('Сейчас в vibe')).toBeInTheDocument();
    expect(screen.getByText('Поиск YouTube недоступен')).toBeInTheDocument();
  });

  it('moves the collapsed island from its handle without opening the player', () => {
    window.vibe = createBridge();
    render(<App />);
    const handle = screen.getByTitle('Перетащить островок');
    const capture = vi.fn();
    handle.setPointerCapture = capture;
    fireEvent.pointerDown(handle, { pointerId: 7, button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(handle, { pointerId: 7, clientX: 32, clientY: 20 });
    fireEvent.pointerUp(handle, { pointerId: 7, clientX: 32, clientY: 20 });
    fireEvent.click(handle);
    expect(capture).toHaveBeenCalledWith(7);
    expect(window.vibe.startWindowDrag).toHaveBeenCalledTimes(1);
    expect(window.vibe.moveWindowDrag).toHaveBeenCalled();
    expect(window.vibe.endWindowDrag).toHaveBeenCalledTimes(1);
    expect(window.vibe.setExpanded).not.toHaveBeenCalled();
    expect(screen.queryByText('ТВОЙ VIBE')).not.toBeInTheDocument();
  });

  it('streams a selected result through Audio without an iframe', async () => {
    const { container, audio } = await openAndPlay();
    expect(container.querySelector('iframe')).toBeNull();
    expect(audio.src).toBe(result.streamUrl);
    expect(audio.preload).toBe('none');
    expect(audio.volume).toBe(0.8);
    expect(screen.getByRole('heading', { name: result.title })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Позиция воспроизведения' })).toBeEnabled();
    expect(window.vibe!.resolveTrack).not.toHaveBeenCalled();
  });

  it('does not present a fake demo track in the installed application', () => {
    window.vibe = createBridge();
    render(<App />);
    expect(screen.getByText('Выбери трек')).toBeInTheDocument();
    expect(screen.queryByText('Neon Motion')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Играть' })).toBeDisabled();
    expect(window.vibe.resolveTrack).not.toHaveBeenCalled();
  });

  it('shows several songs and resolves audio only for the selected song', async () => {
    window.vibe = createBridge();
    vi.mocked(window.vibe.searchTracks).mockResolvedValue([
      { ...result, streamUrl: undefined },
      { ...result, id: 'abcdefghijk', title: 'Another song', streamUrl: undefined },
    ]);
    render(<App />);
    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    expect(await screen.findByRole('button', { name: /Another song/ })).toBeInTheDocument();
    expect(window.vibe.resolveTrack).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Audio stream test/ }));
    await waitFor(() => expect(window.vibe!.resolveTrack).toHaveBeenCalledWith(result.id));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
  });

  it('connects pause, seek, volume and mute controls', async () => {
    const { audio } = await openAndPlay();
    fireEvent.change(screen.getByRole('slider', { name: 'Позиция воспроизведения' }), { target: { value: '500' } });
    expect(audio.currentTime).toBe(60);
    fireEvent.change(screen.getByRole('slider', { name: 'Громкость' }), { target: { value: '0.35' } });
    expect(audio.volume).toBe(0.35);
    expect(screen.getByRole('slider', { name: 'Громкость' })).toHaveStyle({ '--range-progress': '35%' });
    fireEvent.click(screen.getByTitle('Выключить звук'));
    expect(audio.muted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Пауза' }));
    expect(screen.getByRole('button', { name: 'Играть' })).toBeInTheDocument();
  });

  it('debounces the search field and sends the exact query through IPC', async () => {
    await openAndPlay();
    fireEvent.click(screen.getByRole('button', { name: 'Поиск' }));
    expect(screen.queryByText('Electronic')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Поиск музыки' }), { target: { value: 'Daft Punk Get Lucky' } });
    expect(screen.getByText('Ищем треки…')).toBeInTheDocument();
    await waitFor(() => expect(window.vibe!.searchTracks).toHaveBeenCalledWith('Daft Punk Get Lucky'), { timeout: 2000 });
    expect(await screen.findByRole('button', { name: /Audio stream test/ })).toBeInTheDocument();
  });

  it('shows a readable search error and offers retry', async () => {
    window.vibe = createBridge();
    vi.mocked(window.vibe.searchTracks).mockRejectedValue(new Error("Error invoking remote method 'search-tracks': Error: Проверь интернет"));
    render(<App />);
    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    expect(await screen.findByText('Проверь интернет')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(window.vibe!.searchTracks).toHaveBeenCalledTimes(2));
  });

  it('persists favorites without expiring stream URLs', async () => {
    await openAndPlay();
    fireEvent.click(screen.getByRole('button', { name: 'В избранное' }));
    const saved = JSON.parse(localStorage.getItem('vibe:favorites') || '[]');
    expect(saved).toHaveLength(1);
    expect(saved[0].audio).toBe('');
    expect(saved[0].youtubeId).toBe(result.id);
    expect(saved[0].streamExpiresAt).toBeUndefined();
  });

  it('repeats a single queued track without replacing the Audio instance', async () => {
    const { audio } = await openAndPlay();
    fireEvent.click(screen.getByTitle('Повтор'));
    fireEvent.click(screen.getByTitle('Повтор'));
    fireEvent.ended(audio);
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2));
    expect(audio.currentTime).toBe(0);
  });
});
