import { useCallback, useRef, useState } from 'react';
import { fetchLyricsApi } from '../api/client';
import { type LyricLine } from '../types/studio';

import { getSongToken, findSongIndexByToken } from './editorIdentity';
import type { StudioStoreContextValue } from './studioContract';
import type { StudioActions } from './studioActions';

type Dependencies = Pick<
  StudioActions,
  | 'playlistRef'
  | 'activeIdxRef'
  | 'activeViewRef'
  | 'setActiveView'
  | 'setActiveIdx'
  | 'setActiveClipIdx'
  | 'resetPlayback'
  | 'setIsPlaying'
  | 'setSourceGalleryOpen'
  | 'mediaSyncEpochRef'
  | 'committedMediaSyncEpochRef'
> & { filteredSongs: StudioStoreContextValue['filteredSongs'] };
export function useTrackNavigation({
  playlistRef,
  activeIdxRef,
  activeViewRef,
  setActiveView,
  setActiveIdx,
  setActiveClipIdx,
  resetPlayback,
  setIsPlaying,
  setSourceGalleryOpen,
  mediaSyncEpochRef,
  committedMediaSyncEpochRef,
  filteredSongs,
}: Dependencies) {
  const [lyricsLines, setLyricsLines] = useState<LyricLine[]>([]);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const lyricsEpochRef = useRef(0);
  const pendingLyricsReloadRef = useRef(false);
  const loadLyrics = useCallback(async (idx: number) => {
    const epoch = (lyricsEpochRef.current += 1);
    const targetSong = (playlistRef.current.songs || [])[idx];
    if (idx < 0 || !targetSong) {
      setLyricsLines([]);
      setLoadingLyrics(false);
      return;
    }
    const songToken = getSongToken(targetSong);
    setLoadingLyrics(true);
    try {
      const data = await fetchLyricsApi(idx);
      const currentIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
      if (lyricsEpochRef.current === epoch && currentIdx >= 0 && activeIdxRef.current === currentIdx) {
        setLyricsLines(data.lines || []);
      }
    } catch {
      const currentIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
      if (lyricsEpochRef.current === epoch && currentIdx >= 0 && activeIdxRef.current === currentIdx) {
        setLyricsLines([]);
      }
    } finally {
      if (lyricsEpochRef.current === epoch) {
        setLoadingLyrics(false);
      }
    }
  }, []);

  const selectSong = useCallback(
    (idx: number, clipIdx?: number) => {
      if (activeViewRef.current === 'song' && activeIdxRef.current === idx) {
        if (clipIdx !== undefined) setActiveClipIdx(clipIdx);
        return;
      }
      setActiveView('song');
      activeViewRef.current = 'song';
      setActiveIdx(idx);
      activeIdxRef.current = idx;
      setActiveClipIdx(clipIdx ?? 0);
      resetPlayback();
      setSourceGalleryOpen(false);

      if (mediaSyncEpochRef.current > committedMediaSyncEpochRef.current) {
        lyricsEpochRef.current += 1;
        setLyricsLines([]);
        setLoadingLyrics(false);
        pendingLyricsReloadRef.current = true;
      } else {
        pendingLyricsReloadRef.current = false;
        loadLyrics(idx);
      }
    },
    [loadLyrics, resetPlayback],
  );

  const selectIntro = useCallback(() => {
    pendingLyricsReloadRef.current = false;
    setActiveView('intro');
    activeViewRef.current = 'intro';
    setIsPlaying(false);
  }, []);

  const stepTrack = useCallback(
    (delta: number) => {
      if (!filteredSongs.length) return;
      if (activeViewRef.current !== 'song') {
        selectSong(filteredSongs[0].idx);
        return;
      }
      const pos = filteredSongs.findIndex((item) => item.idx === activeIdxRef.current);
      const nextPos = Math.max(0, Math.min(filteredSongs.length - 1, (pos < 0 ? 0 : pos) + delta));
      selectSong(filteredSongs[nextPos].idx);
    },
    [filteredSongs, selectSong],
  );

  return {
    lyricsLines,
    setLyricsLines,
    loadingLyrics,
    setLoadingLyrics,
    lyricsEpochRef,
    pendingLyricsReloadRef,
    loadLyrics,
    selectSong,
    selectIntro,
    stepTrack,
  };
}
