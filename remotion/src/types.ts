import type {
  HudStyleParams,
  IntroConfig,
  PlaylistConfig,
  ResolutionConfig,
  SongClip,
  SongItem as GeneratedSongItem,
  TransitionConfig,
} from './types/generated';

export type { HudStyleParams, IntroConfig, PlaylistConfig, ResolutionConfig, SongClip, TransitionConfig };

export interface DetectedBright {
  index?: boolean;
  reason?: boolean;
  bottom?: boolean;
}

export type SongItem = GeneratedSongItem & { detected_bright: DetectedBright };

export interface LyricWord {
  start: number;
  end: number;
  text: string;
}

export interface LyricLine {
  time: number;
  end?: number;
  orig: string;
  trans?: string;
  words?: LyricWord[];
}

export interface LyricsFile {
  netease_id?: string;
  title?: string;
  artist?: string;
  has_translation?: boolean;
  has_word_timing?: boolean;
  lines: LyricLine[];
}

export interface BeatFile {
  times?: number[];
  energies?: number[];
  [key: string]: unknown;
}

export type PlaylistVideoProps = {
  meterMix?: boolean;
  playlist: PlaylistConfig;
  mediaBaseUrl?: string;
  [key: string]: unknown;
};
