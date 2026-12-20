export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover: string;
  audio: string;
  shareUrl: string;
  license: string;
  tags: string[];
  accent: string;
  source?: 'demo' | 'youtube';
  youtubeId?: string;
  streamExpiresAt?: number;
}

export type View = 'discover' | 'search' | 'queue' | 'favorites';
export type RepeatMode = 'off' | 'all' | 'one';

export interface VibeBridge {
  setExpanded: (value: boolean) => Promise<boolean>;
  startWindowDrag: () => Promise<boolean>;
  moveWindowDrag: () => Promise<boolean>;
  endWindowDrag: () => Promise<void>;
  hide: () => Promise<void>;
  quit: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  searchTrack: (query: string) => Promise<SearchTrackResult>;
  searchTracks: (query: string) => Promise<MusicSearchResult[]>;
  resolveTrack: (videoId: string) => Promise<SearchTrackResult>;
  onExpanded: (callback: (value: boolean) => void) => () => void;
}

export interface MusicSearchResult {
  id: string;
  title: string;
  author: string;
  duration: number;
  cover: string;
  streamUrl?: string;
}

export interface SearchTrackResult extends MusicSearchResult {
  streamUrl: string;
}

declare global {
  interface Window {
    vibe?: VibeBridge;
  }
}
