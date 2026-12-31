import { equalPlaylistValue } from './playlistChanges';
import { useCallback } from 'react';
import { sanitizePlaylistForSave } from '../api/client';
import { type PlaylistConfig } from '../types/studio';

import { restoredClipIndex, transferMatchedTokens } from './editorIdentity';
import type { StudioActions } from './studioActions';

type Dependencies = Pick<
  StudioActions,
  | 'playlistRef'
  | 'remapCandidateCaches'
  | 'mediaSyncEpochRef'
  | 'setMediaSyncPending'
  | 'setPlaylist'
  | 'savedPlaylistRef'
  | 'committedMediaSyncEpochRef'
  | 'dirtyRef'
  | 'setDirty'
  | 'setSaveState'
  | 'setSaveError'
  | 'saveEpochRef'
  | 'activeIdxRef'
  | 'setActiveIdx'
  | 'setActiveClipIdx'
  | 'setIsPlaying'
  | 'setTrimCurrentSec'
  | 'setTrimTotalSec'
  | 'setSourceGalleryOpen'
  | 'lyricsEpochRef'
  | 'setLyricsLines'
  | 'setLoadingLyrics'
  | 'pendingLyricsReloadRef'
  | 'loadLyrics'
  | 'historyStore'
>;

export function useStudioHistory({
  playlistRef,
  remapCandidateCaches,
  mediaSyncEpochRef,
  setMediaSyncPending,
  setPlaylist,
  savedPlaylistRef,
  committedMediaSyncEpochRef,
  dirtyRef,
  setDirty,
  setSaveState,
  setSaveError,
  saveEpochRef,
  activeIdxRef,
  setActiveIdx,
  setActiveClipIdx,
  setIsPlaying,
  setTrimCurrentSec,
  setTrimTotalSec,
  setSourceGalleryOpen,
  lyricsEpochRef,
  setLyricsLines,
  setLoadingLyrics,
  pendingLyricsReloadRef,
  loadLyrics,
  historyStore,
}: Dependencies) {
  const applyHistorySnapshot = useCallback(
    (restored: PlaylistConfig | null) => {
      if (!restored) return;
      const prev = playlistRef.current;
      const prevSongs = prev.songs || [];
      const nextSongs = restored.songs || [];
      const indexMap = transferMatchedTokens(prevSongs, nextSongs);
      const songsChanged =
        nextSongs.length !== prevSongs.length ||
        nextSongs.some((song, idx) => song.song_id !== prevSongs[idx]?.song_id);
      if (songsChanged) {
        remapCandidateCaches(indexMap);
        mediaSyncEpochRef.current += 1;
        setMediaSyncPending(true);
      }
      playlistRef.current = restored;
      setPlaylist(restored);
      const saved = savedPlaylistRef.current;
      const matchesSaved =
        Boolean(saved) &&
        mediaSyncEpochRef.current === committedMediaSyncEpochRef.current &&
        equalPlaylistValue(saved, sanitizePlaylistForSave(restored));
      if (matchesSaved) {
        dirtyRef.current = false;
        setDirty(false);
        setSaveState('saved');
        setSaveError(null);
      } else {
        saveEpochRef.current += 1;
        dirtyRef.current = true;
        setDirty(true);
        setSaveState('dirty');
        setSaveError(null);
      }
      const prevIdx = activeIdxRef.current;
      let nextIdx = prevIdx;
      if (nextSongs.length === 0) {
        nextIdx = -1;
      } else if (songsChanged) {
        const mapped = indexMap.get(prevIdx);
        if (mapped !== undefined && mapped >= 0 && mapped < nextSongs.length) {
          nextIdx = mapped;
        } else {
          nextIdx = Math.max(0, Math.min(prevIdx, nextSongs.length - 1));
        }
      } else if (nextIdx >= nextSongs.length) {
        nextIdx = nextSongs.length - 1;
      }
      const sameSong = nextIdx >= 0 && indexMap.get(prevIdx) === nextIdx;
      setActiveClipIdx(cur => sameSong ? restoredClipIndex(prevSongs[prevIdx], nextSongs[nextIdx], cur) : 0);
      if (!sameSong || nextIdx !== prevIdx) {
        activeIdxRef.current = nextIdx;
        setActiveIdx(nextIdx);
        setIsPlaying(false);
        setTrimCurrentSec(0);
        setTrimTotalSec(0);
        setSourceGalleryOpen(false);
        if (nextIdx >= 0) {
          if (songsChanged) {
            lyricsEpochRef.current += 1;
            setLyricsLines([]);
            setLoadingLyrics(false);
            pendingLyricsReloadRef.current = true;
          } else {
            void loadLyrics(nextIdx);
          }
        } else {
          lyricsEpochRef.current += 1;
          setLyricsLines([]);
          setLoadingLyrics(false);
        }
      }
    },
    [loadLyrics, remapCandidateCaches, setTrimCurrentSec],
  );

  const undo = useCallback(() => {
    applyHistorySnapshot(historyStore.undo());
  }, [applyHistorySnapshot, historyStore]);

  const redo = useCallback(() => {
    applyHistorySnapshot(historyStore.redo());
  }, [applyHistorySnapshot, historyStore]);

  const beginHistoryTransaction = useCallback(() => {
    historyStore.beginTransaction();
  }, [historyStore]);

  const commitHistoryTransaction = useCallback(() => {
    historyStore.commitTransaction();
  }, [historyStore]);

  return {
    beginHistoryTransaction,
    commitHistoryTransaction,
    undo,
    redo,
  };
}
