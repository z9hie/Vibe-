import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JamendoBridge, JamendoResponse } from '../types';

vi.mock('../config', () => ({
  JAMENDO_CLIENT_ID: 'test-client',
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

describe('Jamendo application key', () => {
  beforeEach(() => {
    localStorage.clear();
    delete window.vibe;
  });

  afterEach(() => cleanup());

  it('uses the embedded application key without asking the listener to configure it', async () => {
    const bridge = installBridge();
    const user = userEvent.setup();
    render(<App />);

    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    expect(screen.queryByText(/client_id/i)).not.toBeInTheDocument();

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
});
