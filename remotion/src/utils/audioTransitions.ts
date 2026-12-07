import type { PlaylistConfig, SongItem } from '../types';
import { audioTransitionFrames, isValidBpm } from './beatAlign';
import { parseTime } from './time';

export type AudioTransitionMode =
  | 'equal_power'
  | 'echo_out'
  | 'filter_sweep'
  | 'bass_swap'
  | 'beat_cut';

export type AudioTransitionStyle = 'inherit' | 'auto' | AudioTransitionMode;

export interface AudioTransitionManifestEntry {
  path: string;
  mode: AudioTransitionMode;
  kind: 'tail' | 'bridge';
  duration_sec: number;
  window_sec: number;
  reveal_ratio: number;
}

export interface AudioTransitionManifest {
  version: number;
  entries: Record<string, AudioTransitionManifestEntry>;
}

const VALID_STYLES = new Set<string>([
  'auto',
  'equal_power',
  'echo_out',
  'filter_sweep',
  'bass_swap',
  'beat_cut',
]);

export function parseCamelot(code?: string | null): [number, 'A' | 'B'] | null {
  if (!code) return null;
  const text = code.trim().toUpperCase();
  if (text.length < 2) return null;
  const letter = text[text.length - 1];
  if (letter !== 'A' && letter !== 'B') return null;
  const num = Number.parseInt(text.slice(0, -1), 10);
  if (!Number.isFinite(num) || num < 1 || num > 12) return null;
  return [num, letter];
}

export function areKeysCompatible(keyA?: string | null, keyB?: string | null): boolean {
  const a = parseCamelot(keyA);
  const b = parseCamelot(keyB);
  if (!a || !b) return false;
  if (a[0] === b[0]) return true;
  if (a[1] === b[1]) {
    const diff = ((a[0] - b[0]) % 12 + 12) % 12;
    return diff === 1 || diff === 11;
  }
  return false;
}

export function bpmDistanceRatio(bpmA?: number | null, bpmB?: number | null): number | null {
  if (!isValidBpm(bpmA) || !isValidBpm(bpmB)) return null;
  let best = 1;
  for (const mult of [0.5, 1, 2]) {
    const scaled = bpmB * mult;
    const ratio = Math.abs(bpmA - scaled) / Math.max(bpmA, scaled);
    if (ratio < best) best = ratio;
  }
  return best;
}

export function resolveAudioTransitionMode(
  requestedStyle?: string | null,
  globalStyle?: string | null,
  opts?: {
    outBpm?: number | null;
    inBpm?: number | null;
    outKey?: string | null;
    inKey?: string | null;
    legacyBassSwap?: boolean;
  },
): AudioTransitionMode {
  const req = (requestedStyle || 'inherit').trim();
  const glob = (globalStyle || 'equal_power').trim();
  let effective = req && req !== 'inherit' ? req : glob;
  if (!VALID_STYLES.has(effective)) effective = 'equal_power';
  if (effective === 'equal_power' && opts?.legacyBassSwap) return 'bass_swap';
  if (effective !== 'auto') return effective as AudioTransitionMode;

  const dist = bpmDistanceRatio(opts?.outBpm, opts?.inBpm);
  const harmonic = areKeysCompatible(opts?.outKey, opts?.inKey);
  if (dist !== null && dist <= 0.06 && harmonic) return 'bass_swap';
  if (dist !== null && dist <= 0.14) return 'filter_sweep';
  return 'echo_out';
}

export function stemIdForSong(song: SongItem): string {
  if (song.song_id && song.song_id.trim()) return song.song_id.trim();
  if (song.beat_path && song.beat_path.trim()) {
    const base = song.beat_path.split('/').pop() ?? '';
    const stem = base.replace(/\.json$/i, '');
    if (stem) return stem;
  }
  return '';
}

export function junctionCacheKey(
  outSongId: string,
  inSongId: string,
  outEndSec: number,
  inStartSec: number,
  mode: AudioTransitionMode,
  windowSec: number,
): string {
  return `${outSongId}__${inSongId}__${Math.round(outEndSec * 1000)}__${Math.round(inStartSec * 1000)}__${mode}__${Math.round(windowSec * 1000)}`;
}

export function getAudioTransitionWindowSec(playlist: PlaylistConfig, outSong: SongItem, fps: number): number {
  const frames = audioTransitionFrames(playlist, outSong, fps);
  return Math.max(0.25, Math.min(6, frames / Math.max(1, fps)));
}

export function getSongJunctionEndSec(song: SongItem): number {
  const clips = song.clips && song.clips.length > 0 ? song.clips : [{ start: song.start, end: song.end }];
  return parseTime(clips[clips.length - 1].end);
}

export function getSongJunctionStartSec(song: SongItem): number {
  const clips = song.clips && song.clips.length > 0 ? song.clips : [{ start: song.start, end: song.end }];
  return parseTime(clips[0].start);
}

export interface SegmentAudioTransitionCue {
  /** Mode for incoming boundary (start of this segment). */
  inMode?: AudioTransitionMode;
  /** Local frame where incoming track starts playing dry (e.g. revealFrame or bridge end). */
  inDryStartFrame?: number | null;
  /** Mode for outgoing boundary (end of this segment). */
  outMode?: AudioTransitionMode;
  /** Local frame where outgoing track stops playing dry (e.g. revealFrame or bridge start). */
  outDryEndFrame?: number | null;
  /** Whether a pre-rendered DSP bridge/tail asset is active at the incoming boundary. */
  inHasAsset?: boolean;
  /** Whether a pre-rendered DSP bridge/tail asset is active at the outgoing boundary. */
  outHasAsset?: boolean;
}

/**
 * Deterministic volume envelope supporting:
 * - equal_power (sin/cos crossfade)
 * - beat_cut (crisp downbeat breath dip + clean attack)
 * - echo_out (clean dry cut at revealFrame while DSP tail rings out)
 * - filter_sweep / bass_swap (clean dry handoff to/from pre-rendered DSP bridge)
 */
export function computeTransitionAwareVolume(
  frame: number,
  durationInFrames: number,
  audioInFrames: number,
  audioOutFrames: number,
  fps: number,
  cue?: SegmentAudioTransitionCue,
): number {
  const safeFps = Math.max(1, fps);
  const microFade = Math.max(1, Math.round(0.02 * safeFps)); // 20ms anti-click
  let gain = 1;

  // --- Incoming boundary ---
  const inMode = cue?.inMode;
  const inDryStart = cue?.inDryStartFrame;
  if (inMode === 'beat_cut' && typeof inDryStart === 'number') {
    if (frame < inDryStart) {
      gain *= 0;
    } else if (frame < inDryStart + microFade) {
      const t = (frame - inDryStart) / microFade;
      gain *= Math.sin((t * Math.PI) / 2);
    }
  } else if (inMode === 'echo_out' && cue?.inHasAsset && typeof inDryStart === 'number') {
    if (frame < inDryStart) {
      gain *= 0;
    } else if (frame < inDryStart + microFade) {
      const t = (frame - inDryStart) / microFade;
      gain *= Math.sin((t * Math.PI) / 2);
    }
  } else if (
    (inMode === 'filter_sweep' || inMode === 'bass_swap') &&
    cue?.inHasAsset &&
    typeof inDryStart === 'number'
  ) {
    if (frame < inDryStart) {
      gain *= 0;
    } else if (frame < inDryStart + microFade) {
      const t = (frame - inDryStart) / microFade;
      gain *= Math.sin((t * Math.PI) / 2);
    }
  } else if (audioInFrames > 0 && frame < audioInFrames) {
    const t = Math.max(0, Math.min(1, frame / audioInFrames));
    gain *= Math.sin((t * Math.PI) / 2);
  }

  // --- Outgoing boundary ---
  const outMode = cue?.outMode;
  const outDryEnd = cue?.outDryEndFrame;
  if (outMode === 'beat_cut' && typeof outDryEnd === 'number') {
    const dipFrames = Math.max(microFade, Math.round(0.12 * safeFps)); // crisp 120ms breath dip
    const dipStart = outDryEnd - dipFrames;
    if (frame >= outDryEnd) {
      gain *= 0;
    } else if (frame > dipStart) {
      const t = Math.max(0, Math.min(1, (outDryEnd - frame) / dipFrames));
      gain *= Math.sin((t * Math.PI) / 2);
    }
  } else if (outMode === 'echo_out' && cue?.outHasAsset && typeof outDryEnd === 'number') {
    const cutStart = outDryEnd - microFade;
    if (frame >= outDryEnd) {
      gain *= 0;
    } else if (frame > cutStart) {
      const t = Math.max(0, Math.min(1, (outDryEnd - frame) / microFade));
      gain *= Math.sin((t * Math.PI) / 2);
    }
  } else if (
    (outMode === 'filter_sweep' || outMode === 'bass_swap') &&
    cue?.outHasAsset &&
    typeof outDryEnd === 'number'
  ) {
    const cutStart = outDryEnd - microFade;
    if (frame >= outDryEnd) {
      gain *= 0;
    } else if (frame > cutStart) {
      const t = Math.max(0, Math.min(1, (outDryEnd - frame) / microFade));
      gain *= Math.sin((t * Math.PI) / 2);
    }
  } else {
    const remaining = durationInFrames - 1 - frame;
    if (audioOutFrames > 0 && remaining < audioOutFrames) {
      const t = Math.max(0, Math.min(1, remaining / audioOutFrames));
      gain *= Math.sin((t * Math.PI) / 2);
    }
  }

  return gain;
}
