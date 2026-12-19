import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../App';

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
    expect(screen.getByText('Демо-режим')).toBeInTheDocument();
    expect(screen.queryByLabelText('Настройки')).not.toBeInTheDocument();
    expect(screen.queryByText(/client_id/i)).not.toBeInTheDocument();

    fireEvent.contextMenu(screen.getByTitle('ПКМ — свернуть VibePlayer'));
    expect(await screen.findByTitle('ПКМ — открыть VibePlayer')).toBeInTheDocument();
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