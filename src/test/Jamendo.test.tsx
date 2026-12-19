import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JamendoResponse } from '../types';

vi.mock('../config', () => ({
  JAMENDO_PROXY_URL: 'https://music-proxy.test',
  JAMENDO_ENABLED: true,
}));

import App from '../App';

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

describe('Jamendo proxy', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    delete window.vibe;
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => response,
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('requests the newest Jamendo releases by default', async () => {
    render(<App />);

    await waitFor(() => {
      const requestUrl = new URL(fetchMock.mock.calls.at(-1)?.[0]);
      expect(requestUrl.searchParams.get('sort')).toBe('latest');
    });
  });

  it('uses the server proxy without asking listeners for API credentials', async () => {
    const user = userEvent.setup();
    render(<App />);

    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    expect(screen.queryByText(/client_id|client_secret/i)).not.toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Поиск' }));
    await user.type(screen.getByPlaceholderText('Трек, артист или настроение…'), 'api');

    expect(await screen.findByText('API Track', {}, { timeout: 2500 })).toBeInTheDocument();
    expect(screen.getByText('API Artist')).toBeInTheDocument();

    await waitFor(() => {
      const requestUrl = new URL(fetchMock.mock.calls.at(-1)?.[0]);
      expect(requestUrl.origin + requestUrl.pathname).toBe('https://music-proxy.test/v1/tracks');
      expect(requestUrl.searchParams.get('query')).toBe('api');
      expect(requestUrl.searchParams.has('client_id')).toBe(false);
    }, { timeout: 2500 });
  });
});