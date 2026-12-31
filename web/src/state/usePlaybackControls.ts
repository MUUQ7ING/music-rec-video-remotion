import { createExternalStore } from './externalStore';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { MonitorCandidatePreview } from './studioContract';
import type { StudioActions } from './studioActions';
import { parseSec } from '../utils/time';

type Dependencies = Pick<StudioActions, 'activeIdx' | 'activeSong' | 'activeClip'>;
export function usePlaybackControls({ activeIdx, activeSong, activeClip }: Dependencies) {
  const [mediaVersion, setMediaVersion] = useState(() => Date.now());
  const [mediaSyncPending, setMediaSyncPending] = useState(false);

  const [playback] = useState(() => createExternalStore(0));
  const { getSnapshot: getPlaybackTime, set: setTrimCurrentSec } = playback;
  const [trimTotalSec, setTrimTotalSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [trimLoopPlaying, setTrimLoopPlaying] = useState(false);

  const videoRef = useRef<HTMLMediaElement | null>(null);
  const mediaSyncEpochRef = useRef(0);
  const committedMediaSyncEpochRef = useRef(0);
  const [candidatePreview, setCandidatePreviewState] = useState<MonitorCandidatePreview | null>(null);
  const clearCandidatePreview = useCallback(() => setCandidatePreviewState(null), []);
  const setCandidatePreview = useCallback((preview: MonitorCandidatePreview | null) => {
    if (preview) {
      const media = videoRef.current;
      if (media && !media.paused) media.pause();
    }
    setCandidatePreviewState(preview);
  }, []);
  const activeMediaUrl = useMemo(() => {
    if (mediaSyncPending || !activeSong || (!activeSong.has_file && !activeSong.has_normalized)) {
      return '';
    }
    return `/api/media/${activeIdx}?v=${mediaVersion}`;
  }, [mediaSyncPending, activeSong, activeIdx, mediaVersion]);

  const activeAudioUrl = useMemo(() => {
    if (mediaSyncPending || !activeSong || !activeSong.has_audio) {
      return '';
    }
    return `/api/audio/${activeIdx}?v=${mediaVersion}`;
  }, [mediaSyncPending, activeSong, activeIdx, mediaVersion]);

  const activePlaybackUrl = activeMediaUrl || activeAudioUrl;

  const seekTo = useCallback(
    (sec: number) => {
      const v = videoRef.current;
      const maxDur = trimTotalSec > 0 ? trimTotalSec : 99999;
      const target = Math.max(0, Math.min(maxDur, sec));
      setTrimCurrentSec(target);
      if (v) v.currentTime = target;
    },
    [trimTotalSec],
  );

  const seekBy = useCallback(
    (delta: number) => {
      const cur = videoRef.current ? videoRef.current.currentTime : getPlaybackTime();
      seekTo(cur + delta);
    },
    [getPlaybackTime, seekTo],
  );

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, []);

  const onVideoLoaded = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    const dur = Number.isFinite(v.duration) ? v.duration : 0;
    setTrimTotalSec(dur);
    if (v.closest('[hidden]')) return;
    const clipStart = activeClip ? parseSec(activeClip.start) : 0;
    if (dur > 0 && clipStart < dur) {
      v.currentTime = clipStart;
      setTrimCurrentSec(clipStart);
    } else {
      setTrimCurrentSec(v.currentTime || 0);
    }
  }, [activeClip]);

  const setFallbackDuration = useCallback((sec: number) => {
    if (!Number.isFinite(sec) || sec <= 0) return;
    setTrimTotalSec((prev) => (prev > 0 ? prev : sec));
  }, []);

  const onVideoTimeUpdate = useCallback(() => {
    const v = videoRef.current;
    if (!v || v.closest('[hidden]')) return;
    setTrimCurrentSec(v.currentTime);
    if (trimLoopPlaying && activeClip) {
      const startSec = parseSec(activeClip.start);
      const endSec = parseSec(activeClip.end);
      if (endSec > startSec && v.currentTime >= endSec) {
        v.currentTime = startSec;
      }
    }
  }, [activeClip, trimLoopPlaying]);

  const onVideoPlayState = useCallback((playing: boolean) => {
    setIsPlaying(playing);
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      onVideoTimeUpdate();
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, onVideoTimeUpdate]);

  const resetPlayback = useCallback(() => {
    setIsPlaying(false);
    setTrimCurrentSec(0);
    setTrimTotalSec(0);
  }, [setTrimCurrentSec]);

  return {
    mediaVersion,
    setMediaVersion,
    mediaSyncPending,
    setMediaSyncPending,
    playback,
    getPlaybackTime,
    setTrimCurrentSec,
    trimTotalSec,
    setTrimTotalSec,
    isPlaying,
    setIsPlaying,
    trimLoopPlaying,
    setTrimLoopPlaying,
    videoRef,
    mediaSyncEpochRef,
    committedMediaSyncEpochRef,
    candidatePreview,
    clearCandidatePreview,
    setCandidatePreview,
    setCandidatePreviewState,
    activeMediaUrl,
    activeAudioUrl,
    activePlaybackUrl,
    onVideoLoaded,
    setFallbackDuration,
    onVideoTimeUpdate,
    onVideoPlayState,
    togglePlay,
    seekTo,
    seekBy,
    resetPlayback,
  };
}
