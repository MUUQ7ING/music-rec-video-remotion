import { useCallback } from 'react';
import { type ReasonMode, type SongClip } from '../types/studio';
import {
  newEditorId,
  applyClipsToSong,
  fmtSec,
  getEffectiveClips,
  parseSec,
  splitReasonParagraphs,
  syncTimingsArray,
  transferClipToken,
} from '../utils/time';

import type { StudioActions } from './studioActions';

type Dependencies = Pick<
  StudioActions,
  | 'videoRef'
  | 'trimTotalSec'
  | 'setTrimCurrentSec'
  | 'getPlaybackTime'
  | 'clampedClipIdx'
  | 'setActiveClipIdx'
  | 'activeClips'
  | 'activeIdxRef'
  | 'playlistRef'
  | 'activeClipIdx'
  | 'updateSongAt'
  | 'updateActiveClip'
  | 'seekTo'
>;

export function useTrimEditor({
  videoRef,
  trimTotalSec,
  setTrimCurrentSec,
  getPlaybackTime,
  clampedClipIdx,
  setActiveClipIdx,
  activeClips,
  activeIdxRef,
  playlistRef,
  activeClipIdx,
  updateSongAt,
  updateActiveClip,
  seekTo,
}: Dependencies) {
  const switchTrimClip = useCallback(
    (cIdx: number) => {
      if (cIdx === clampedClipIdx) return;
      setActiveClipIdx(cIdx);
      const nextClip = activeClips[cIdx];
      if (nextClip && videoRef.current && trimTotalSec > 0) {
        const startSec = parseSec(nextClip.start);
        videoRef.current.currentTime = Math.min(trimTotalSec, startSec);
        setTrimCurrentSec(videoRef.current.currentTime);
      }
    },
    [activeClips, clampedClipIdx, trimTotalSec],
  );

  const addTrimClip = useCallback(() => {
    const idx = activeIdxRef.current;
    const song = playlistRef.current.songs[idx];
    if (!song) return;
    const clips = getEffectiveClips(song);
    const cur = clips[Math.max(0, Math.min(activeClipIdx, clips.length - 1))];
    const prevEnd = parseSec(cur?.end);
    const newStart = Math.min(trimTotalSec || prevEnd + 10, prevEnd + 5);
    const newEnd = Math.min(trimTotalSec || newStart + 20, newStart + 20);
    const nextClips: SongClip[] = [
      ...clips,
      {
        clip_id: newEditorId(),
        start: fmtSec(newStart),
        end: fmtSec(Math.max(newStart + 3, newEnd)),
        reason: '',
        reason_mode: 'auto',
        reason_timings: [],
      },
    ];
    updateSongAt(idx, (s) => applyClipsToSong(s, nextClips));
    setActiveClipIdx(nextClips.length - 1);
  }, [activeClipIdx, trimTotalSec, updateSongAt]);

  const removeTrimClip = useCallback(
    (cIdx: number) => {
      const idx = activeIdxRef.current;
      const song = playlistRef.current.songs[idx];
      if (!song) return;
      const clips = getEffectiveClips(song);
      if (clips.length <= 1) return;
      const nextClips = clips.filter((_, i) => i !== cIdx);
      updateSongAt(idx, (s) => applyClipsToSong(s, nextClips));
      setActiveClipIdx(Math.max(0, Math.min(cIdx, nextClips.length - 1)));
    },
    [updateSongAt],
  );

  const setTrimPoint = useCallback(
    (which: 'in' | 'out', seconds?: number) => {
      const durRaw =
        videoRef.current && Number.isFinite(videoRef.current.duration)
          ? videoRef.current.duration
          : trimTotalSec;
      const hasDur = Number.isFinite(durRaw) && durRaw > 0;
      const maxDur = hasDur ? Math.max(0.1, Math.round(durRaw * 10) / 10) : Infinity;
      const cur = seconds ?? (videoRef.current ? videoRef.current.currentTime : getPlaybackTime());
      const rawRounded = Math.max(0, Math.round((Number.isFinite(cur) ? cur : 0) * 10) / 10);
      const rounded = hasDur ? Math.min(maxDur, rawRounded) : rawRounded;
      updateActiveClip((clip) => {
        let start = Math.max(0, parseSec(clip.start));
        let end = Math.max(0, parseSec(clip.end));
        if (which === 'in') {
          const maxStart = hasDur ? Math.max(0, Math.round((maxDur - 0.5) * 10) / 10) : Infinity;
          start = Math.min(rounded, maxStart);
          if (hasDur) {
            end = Math.min(maxDur, end);
          }
          if (end <= start) {
            const nextEnd = Math.round((start + 0.5) * 10) / 10;
            end = hasDur ? Math.min(maxDur, nextEnd) : nextEnd;
          }
        } else {
          if (rounded <= start) {
            const fallbackEnd = Math.round(Math.max(0.5, start + 0.5) * 10) / 10;
            end = hasDur ? Math.min(maxDur, fallbackEnd) : fallbackEnd;
            if (end <= start) {
              start = Math.max(0, Math.round((end - 0.5) * 10) / 10);
            }
          } else {
            end = hasDur ? Math.min(maxDur, rounded) : rounded;
          }
        }
        return { ...clip, start: fmtSec(start), end: fmtSec(end) };
      });
    },
    [getPlaybackTime, trimTotalSec, updateActiveClip],
  );

  const nudgeTrim = useCallback(
    (which: 'in' | 'out', delta: number) => {
      let targetSeek = 0;
      updateActiveClip((clip) => {
        let start = parseSec(clip.start);
        let end = parseSec(clip.end);
        if (which === 'in') {
          const maxStart = Math.max(0, Math.round((end - 0.1) * 10) / 10);
          start = Math.min(maxStart, Math.max(0, Math.round((start + delta) * 10) / 10));
          if (end <= start) {
            end = Math.round((start + 0.1) * 10) / 10;
          }
          targetSeek = start;
        } else {
          const minEnd = Math.round((start + 0.1) * 10) / 10;
          end = Math.max(minEnd, Math.round((end + delta) * 10) / 10);
          targetSeek = end;
        }
        return { ...clip, start: fmtSec(start), end: fmtSec(end) };
      });
      seekTo(targetSeek);
    },
    [seekTo, updateActiveClip],
  );

  const formatClipSec = useCallback((sec: number): string => {
    if (!Number.isFinite(sec)) return '0:00.0';
    const clamped = Math.max(0, sec);
    if (Math.abs(clamped * 10 - Math.round(clamped * 10)) <= 1e-3) {
      return fmtSec(clamped);
    }
    const ms = Math.round(clamped * 1000);
    const m = Math.floor(ms / 60000);
    const rem = ((ms % 60000) / 1000).toFixed(3).replace(/0+$/, '');
    const padded = parseFloat(rem) < 10 ? `0${rem}` : rem;
    return `${m}:${padded}`;
  }, []);

  const setSequenceClipPoint = useCallback(
    (songIndex: number, clipIndex: number, edge: 'in' | 'out', seconds: number) => {
      const song = playlistRef.current.songs[songIndex];
      if (!song || !Number.isFinite(seconds) || seconds < 0) return;
      const clips = getEffectiveClips(song);
      const clip = clips[clipIndex];
      const field = edge === 'in' ? 'start' : 'end';
      if (!clip || Math.abs(parseSec(clip[field]) - seconds) < 0.0005) return;
      if (edge === 'in' ? seconds >= parseSec(clip.end) : seconds <= parseSec(clip.start)) return;
      const updated = clips.map((item, index) =>
        index === clipIndex ? transferClipToken(item, { ...item, [field]: formatClipSec(seconds) }) : item,
      );
      updateSongAt(songIndex, (current) => applyClipsToSong(current, updated));
    },
    [formatClipSec, updateSongAt],
  );

  const setSongAudioOverlap = useCallback(
    (songIndex: number, overlapSec: number | null, clipIndex?: number) => {
      const song = playlistRef.current.songs[songIndex];
      if (!song) return;
      const normalized =
        overlapSec !== null && Number.isFinite(overlapSec) && overlapSec > 0.005
          ? Math.round(Math.min(30, overlapSec) * 100) / 100
          : null;
      if (clipIndex !== undefined && clipIndex > 0) {
        const clips = getEffectiveClips(song);
        if (clipIndex >= clips.length) return;
        const prevClip =
          typeof clips[clipIndex].audio_overlap === 'number' && clips[clipIndex].audio_overlap > 0.005
            ? Math.round(clips[clipIndex].audio_overlap * 100) / 100
            : null;
        if (prevClip === normalized) return;
        const updated = clips.map((item, i) =>
          i === clipIndex ? { ...item, audio_overlap: normalized } : item,
        );
        updateSongAt(songIndex, (current) => applyClipsToSong(current, updated));
        return;
      }
      const prev =
        typeof song.audio_overlap === 'number' && song.audio_overlap > 0.005
          ? Math.round(song.audio_overlap * 100) / 100
          : null;
      if (prev === normalized) return;
      updateSongAt(songIndex, (current) => ({ ...current, audio_overlap: normalized }));
    },
    [updateSongAt],
  );

  const setSongAudioFade = useCallback(
    (songIndex: number, edge: 'in' | 'out', seconds: number | null, clipIndex?: number) => {
      const song = playlistRef.current.songs[songIndex];
      if (!song) return;
      const field = edge === 'in' ? 'audio_fade_in' : 'audio_fade_out';
      const normalized =
        seconds !== null && Number.isFinite(seconds)
          ? Math.round(Math.max(0, Math.min(15, seconds)) * 100) / 100
          : null;
      const clips = getEffectiveClips(song);
      if (clipIndex !== undefined && clips.length > 1 && clipIndex < clips.length) {
        const prevClip =
          typeof clips[clipIndex][field] === 'number'
            ? Math.round((clips[clipIndex][field] as number) * 100) / 100
            : null;
        if (prevClip === normalized) return;
        const updated = clips.map((item, i) => (i === clipIndex ? { ...item, [field]: normalized } : item));
        updateSongAt(songIndex, (current) => applyClipsToSong(current, updated));
        return;
      }
      const prev = typeof song[field] === 'number' ? Math.round(song[field] * 100) / 100 : null;
      if (prev === normalized) return;
      updateSongAt(songIndex, (current) => ({ ...current, [field]: normalized }));
    },
    [updateSongAt],
  );

  const setScrubPoint = useCallback(
    (which: 'in' | 'out', sec: number) => {
      let targetSeek = sec;
      updateActiveClip((clip) => {
        let start = parseSec(clip.start);
        let end = parseSec(clip.end);
        if (which === 'in') {
          start = Math.min(sec, Math.max(0, end - 0.5));
          targetSeek = start;
        } else {
          end = Math.max(sec, start + 0.5);
          targetSeek = end;
        }
        return { ...clip, start: formatClipSec(start), end: formatClipSec(end) };
      });
      seekTo(targetSeek);
    },
    [formatClipSec, seekTo, updateActiveClip],
  );

  const setClipReason = useCallback(
    (text: string) => {
      updateActiveClip((clip) => {
        const count = splitReasonParagraphs(text).length;
        const dur = Math.max(4, parseSec(clip.end) - parseSec(clip.start));
        const nextTimings =
          clip.reason_mode === 'manual'
            ? syncTimingsArray(clip.reason_timings, count, dur)
            : clip.reason_timings;
        return { ...clip, reason: text, reason_timings: nextTimings };
      });
    },
    [updateActiveClip],
  );

  const setClipReasonMode = useCallback(
    (mode: ReasonMode) => {
      updateActiveClip((clip) => {
        const count = splitReasonParagraphs(clip.reason).length;
        const dur = Math.max(4, parseSec(clip.end) - parseSec(clip.start));
        const nextTimings =
          mode === 'manual' ? syncTimingsArray(clip.reason_timings, count, dur) : clip.reason_timings;
        return { ...clip, reason_mode: mode, reason_timings: nextTimings };
      });
    },
    [updateActiveClip],
  );

  const setClipReasonTiming = useCallback(
    (pIdx: number, val: number) => {
      updateActiveClip((clip) => {
        const count = splitReasonParagraphs(clip.reason).length;
        const dur = Math.max(4, parseSec(clip.end) - parseSec(clip.start));
        const nextTimings = syncTimingsArray(clip.reason_timings, count, dur);
        nextTimings[pIdx] = Number.isFinite(val) ? val : 0;
        return { ...clip, reason_timings: nextTimings };
      });
    },
    [updateActiveClip],
  );

  const stampClipReasonTiming = useCallback(
    (pIdx: number) => {
      updateActiveClip((clip) => {
        const count = splitReasonParagraphs(clip.reason).length;
        const dur = Math.max(4, parseSec(clip.end) - parseSec(clip.start));
        const nextTimings = syncTimingsArray(clip.reason_timings, count, dur);
        const rel = Math.max(0, Math.round((getPlaybackTime() - parseSec(clip.start)) * 10) / 10);
        nextTimings[pIdx] = rel;
        return { ...clip, reason_timings: nextTimings };
      });
    },
    [getPlaybackTime, updateActiveClip],
  );

  return {
    formatClipSec,
    switchTrimClip,
    addTrimClip,
    removeTrimClip,
    setTrimPoint,
    nudgeTrim,
    setScrubPoint,
    setSequenceClipPoint,
    setSongAudioOverlap,
    setSongAudioFade,
    setClipReason,
    setClipReasonMode,
    setClipReasonTiming,
    stampClipReasonTiming,
  };
}
