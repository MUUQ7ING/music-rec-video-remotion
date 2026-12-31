import { diffPlaylist, equalPlaylistValue, rebasePlaylist } from './playlistChanges';
import { useCallback } from 'react';
import { fetchPlaylistApi, sanitizePlaylistForSave } from '../api/client';

import { restoredClipIndex, transferMatchedTokens } from './editorIdentity';
import type { StudioActions } from './studioActions';

type Dependencies = Pick<
  StudioActions,
  | 'savedPlaylistRef'
  | 'playlistRef'
  | 'activeIdxRef'
  | 'remapCandidateCaches'
  | 'commitPlaylist'
  | 'setActiveIdx'
  | 'setActiveClipIdx'
  | 'setTrimCurrentSec'
  | 'setTrimTotalSec'
  | 'setSourceGalleryOpen'
  | 'setMediaVersion'
  | 'setIsPlaying'
  | 'loadLyrics'
  | 'lyricsEpochRef'
  | 'setLyricsLines'
  | 'setLoadingLyrics'
  | 'saveChainRef'
>;

export function usePlaylistSync({
  savedPlaylistRef,
  playlistRef,
  activeIdxRef,
  remapCandidateCaches,
  commitPlaylist,
  setActiveIdx,
  setActiveClipIdx,
  setTrimCurrentSec,
  setTrimTotalSec,
  setSourceGalleryOpen,
  setMediaVersion,
  setIsPlaying,
  loadLyrics,
  lyricsEpochRef,
  setLyricsLines,
  setLoadingLyrics,
  saveChainRef,
}: Dependencies) {
  const syncPlaylist = useCallback(
    async (taskFinished = false) => {
      const refresh = async () => {
        const saved = savedPlaylistRef.current;
        if (!saved) return;
        try {
          const remote = await fetchPlaylistApi();
          if (
            savedPlaylistRef.current !== saved ||
            (remote.project_id ?? 'default') !== (saved.project_id ?? 'default')
          )
            return;
          const local = playlistRef.current;
          const changes = diffPlaylist(saved, sanitizePlaylistForSave(local));
          const next = rebasePlaylist(changes, local, remote);
          if (!next) return;
          savedPlaylistRef.current = sanitizePlaylistForSave(remote);
          const prevIdx = activeIdxRef.current;
          const prevSong = local.songs[prevIdx];
          const indexMap = transferMatchedTokens(local.songs, next.songs);
          const nextIdx = indexMap.get(prevIdx) ?? Math.min(Math.max(prevIdx, 0), next.songs.length - 1);
          const nextSong = next.songs[nextIdx];
          const sameSong = indexMap.get(prevIdx) === nextIdx && Boolean(prevSong && nextSong);
          if (
            next.songs.some((song, idx) => song.song_id !== local.songs[idx]?.song_id) ||
            next.songs.length !== local.songs.length
          )
            remapCandidateCaches(indexMap);
          if (!equalPlaylistValue(local, next)) commitPlaylist(next, false);
          activeIdxRef.current = nextIdx;
          setActiveIdx(nextIdx);
          if (sameSong) {
            setActiveClipIdx(cur => restoredClipIndex(prevSong, nextSong, cur));
          } else {
            setActiveClipIdx(0);
            setTrimCurrentSec(0);
            setTrimTotalSec(0);
            setSourceGalleryOpen(false);
          }
          if (
            taskFinished ||
            !sameSong ||
            prevIdx !== nextIdx ||
            prevSong?.file_path !== nextSong?.file_path ||
            prevSong?.normalized_path !== nextSong?.normalized_path
          ) {
            setMediaVersion(Date.now());
            setIsPlaying(false);
          }
          if (nextIdx >= 0) {
            if (
              taskFinished ||
              !sameSong ||
              prevIdx !== nextIdx ||
              prevSong?.lyrics_path !== nextSong?.lyrics_path
            ) {
              void loadLyrics(nextIdx);
            }
          } else if (prevIdx >= 0) {
            lyricsEpochRef.current += 1;
            setLyricsLines([]);
            setLoadingLyrics(false);
          }
        } catch {}
      };
      const queued = saveChainRef.current.then(refresh, refresh);
      saveChainRef.current = queued;
      await queued;
    },
    [commitPlaylist, loadLyrics, remapCandidateCaches],
  );

  return {
    syncPlaylist,
  };
}
