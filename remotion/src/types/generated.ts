// Generated from backend/schema.py by scripts/export_types.py. Do not edit.

export interface ResolutionConfig {
  width: number;
  height: number;
  [key: string]: unknown;
}

export interface IntroConfig {
  enabled: boolean;
  text: string;
  auto_duration: boolean;
  duration: number;
  bg_mode: 'black' | 'blur_first_song' | 'image';
  bg_image: string;
  [key: string]: unknown;
}

export interface TransitionConfig {
  video_style: string;
  video_duration: number;
  audio_duration: number;
  [key: string]: unknown;
}

export interface SongClip {
  start: string;
  end: string;
  reason: string;
  reason_mode: 'auto' | 'manual';
  reason_timings: number[];
  visual_effect?: string | null;
  visual_modifiers?: string[] | null;
  [key: string]: unknown;
}

export interface SourceMedia {
  file_path: string;
  normalized_path: string;
  source_url?: string | null;
}

export interface SongItem {
  title: string;
  artist: string;
  album: string;
  netease_id: string;
  qq_music_id?: string | null;
  youtube_url: string;
  media_source: 'auto' | 'video_url' | 'netease_cover' | 'local';
  start: string;
  end: string;
  clips: SongClip[];
  file_path: string;
  media_by_source?: Record<string, SourceMedia> | null;
  audio_path: string;
  normalized_path: string;
  cover_url: string;
  cover_path: string;
  reason: string;
  reason_mode: 'auto' | 'manual';
  reason_timings: number[];
  transition_style: string;
  visual_effect: string;
  visual_modifiers: string[];
  display_index?: number | null;
  lyrics_path: string;
  lyrics_offset: number;
  lyrics_enabled: boolean;
  shadow_boost: 'auto' | 'normal' | 'strong';
  detected_bright: Record<string, unknown>;
  [key: string]: unknown;
}

export interface PlaylistConfig {
  output_sequence_name: string;
  resolution: ResolutionConfig;
  fps: number;
  intro: IntroConfig;
  transition: TransitionConfig;
  songs: SongItem[];
  [key: string]: unknown;
}
