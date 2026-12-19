import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import type { JamendoBridge, JamendoResponse } from '../types';

const response: JamendoResponse = {
  headers: { status: 'success', code: 0, error_message: '', results_count: 1 },
  results: [{
    id: '42',
    name: 'API Track',
    duration: 185,
    artist_name: 'API Artist',
    album_name: 'API Album',
    album_image: '',
    image: '',
    audio: 'https://example.com/track.mp3',
    shareurl: 'https://www.jamendo.com/track/42',
    license_ccurl: 'https://creativecommons.org/licenses/by/3.0/',
    musicinfo: { tags: { genres: ['electronic'], vartags: [], instruments: [] } },
  }],
};

function installBridge() {
  const bridge: JamendoBridge = {
    setExpanded: vi.fn().mockResolvedValue(true),
    hide: vi.fn().mockResolvedValue(undefined),
    quit: vi.fn().mockResolvedValue(undefined),
    openExternal: vi.fn().mockResolvedValue(undefined),
    requestJamendo: vi.fn().mockResolvedValue(response),
    onExpanded: vi.fn().mockReturnValue(() => undefined),
  };
  window.vibe = bridge;
  return bridge;
}

describe('VibePlayer', () => {
  beforeEach(() => {
    localStorage.clear();
    delete window.vibe;
  });

  afterEach(() => cleanup());

  it('shows the collapsed Dynamic Island and starts playback', async () => {
    render(<App />);
    expect(screen.getByText('Neon Motion')).toBeInTheDocument();
    expect(screen.getByText('Vibe Demo')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Играть' }));
    await waitFor(() => expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalled());
  });

  it('opens the mini player with a right click', async () => {
    render(<App />);
    const island = screen.getByTitle('ПКМ — открыть VibePlayer');
    fireEvent.contextMenu(island);

    expect(await screen.findByText('ТВОЙ VIBE')).toBeInTheDocument();
    expect(screen.getByText('Сейчас в vibe')).toBeInTheDocument();
    expect(screen.getByText('Демо‑режим')).toBeInTheDocument();
  });

  it('loads Jamendo tracks through the desktop bridge', async () => {
    const bridge = installBridge();
    localStorage.setItem('vibe:jamendo-client-id', 'test-client');
    const user = userEvent.setup();
    render(<App />);

    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    await user.click(await screen.findByRole('button', { name: 'Поиск' }));
    await user.type(screen.getByPlaceholderText('Трек, артист или настроение…'), 'api');

    expect(await screen.findByText('API Track', {}, { timeout: 2500 })).toBeInTheDocument();
    expect(screen.getByText('API Artist')).toBeInTheDocument();
    await waitFor(() => expect(bridge.requestJamendo).toHaveBeenCalledWith(expect.objectContaining({
      client_id: 'test-client',
      search: 'api',
      audioformat: 'mp32',
    })), { timeout: 2500 });
  });

  it('stores favorite tracks locally', async () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    fireEvent.click(await screen.findByRole('button', { name: 'В избранное' }));

    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('vibe:favorites') || '[]')).toHaveLength(1);
    });
  });
});