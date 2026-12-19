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
}

export type View = 'discover' | 'search' | 'queue' | 'favorites';
export type RepeatMode = 'off' | 'all' | 'one';

export interface JamendoBridge {
  setExpanded: (value: boolean) => Promise<boolean>;
  hide: () => Promise<void>;
  quit: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  requestJamendo: (params: Record<string, string | number>) => Promise<JamendoResponse>;
  onExpanded: (callback: (value: boolean) => void) => () => void;
}

export interface JamendoTrack {
  id: string;
  name: string;
  duration: number;
  artist_name: string;
  album_name: string;
  album_image: string;
  image: string;
  audio: string;
  shareurl: string;
  license_ccurl: string;
  musicinfo?: {
    tags?: {
      genres?: string[];
      instruments?: string[];
      vartags?: string[];
    };
  };
}

export interface JamendoResponse {
  headers: {
    status: string;
    code: number;
    error_message: string;
    results_count: number;
  };
  results: JamendoTrack[];
}

declare global {
  interface Window {
    vibe?: JamendoBridge;
  }
}