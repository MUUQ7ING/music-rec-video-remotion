import { useCallback, useState } from 'react';
import { fetchPlaylistApi, importNeteaseApi, sanitizePlaylistForSave } from '../api/client';
import { type SongItem } from '../types/studio';
import { newEditorId } from '../utils/time';
import { UNKNOWN_ARTIST, UNTITLED_SONG } from '../utils/songSearch';

import { getSongToken, transferMatchedTokens, remapIndexRecordOnDelete } from './editorIdentity';
import type { StudioActions } from './studioActions';

function createEmptySong(): SongItem {
  return {
    song_id: newEditorId(),
    title: UNTITLED_SONG,
    artist: UNKNOWN_ARTIST,
    album: '',
    netease_id: '',
    youtube_url: '',
    media_source: 'auto',
    start: '0:00',
    end: '0:30',
    clips: [],
    file_path: '',
    audio_path: '',
    normalized_path: '',
    cover_url: '',
    cover_path: '',
    reason: '',
    reason_mode: 'auto',
    reason_timings: [],
    transition_style: 'inherit',
    audio_transition: 'inherit',
    visual_effect: 'auto',
    visual_modifiers: [],
    display_index: null,
    lyrics_path: '',
    lyrics_offset: 0,
    lyrics_enabled: true,
    beat_path: '',
    bpm: null,
    beat_shift: 0,
    palette: null,
    shadow_boost: 'auto',
    detected_bright: {},
  };
}

type Dependencies = Pick<
  StudioActions,
  | 'savedPlaylistRef'
  | 'playlistRef'
  | 'activeIdxRef'
  | 'remapCandidateCaches'
  | 'setPlaylist'
  | 'historyStore'
  | 'dirtyRef'
  | 'setDirty'
  | 'setSaveState'
  | 'setSaveError'
  | 'committedMediaSyncEpochRef'
  | 'mediaSyncEpochRef'
  | 'setMediaSyncPending'
  | 'pendingLyricsReloadRef'
  | 'setMediaVersion'
  | 'candidateStore'
  | 'autoSearchedTokensRef'
  | 'searchEpochByTokenRef'
  | 'restoreWorkspace'
  | 'setActiveIdx'
  | 'setActiveClipIdx'
  | 'resetPlayback'
  | 'setSourceGalleryOpen'
  | 'loadLyrics'
  | 'lyricsEpochRef'
  | 'setLyricsLines'
  | 'setLoadingLyrics'
  | 'setHydrated'
  | 'commitPlaylist'
  | 'setRackFilter'
  | 'setActiveView'
  | 'activeViewRef'
  | 'setActiveTab'
  | 'savePlaylist'
  | 'notify'
  | 'setShowNeteaseModal'
  | 'notifyError'
>;
export function useProjectManager({
  savedPlaylistRef,
  playlistRef,
  activeIdxRef,
  remapCandidateCaches,
  setPlaylist,
  historyStore,
  dirtyRef,
  setDirty,
  setSaveState,
  setSaveError,
  committedMediaSyncEpochRef,
  mediaSyncEpochRef,
  setMediaSyncPending,
  pendingLyricsReloadRef,
  setMediaVersion,
  candidateStore,
  autoSearchedTokensRef,
  searchEpochByTokenRef,
  restoreWorkspace,
  setActiveIdx,
  setActiveClipIdx,
  resetPlayback,
  setSourceGalleryOpen,
  loadLyrics,
  lyricsEpochRef,
  setLyricsLines,
  setLoadingLyrics,
  setHydrated,
  commitPlaylist,
  setRackFilter,
  setActiveView,
  activeViewRef,
  setActiveTab,
  savePlaylist,
  notify,
  setShowNeteaseModal,
  notifyError,
}: Dependencies) {
  const [importingNetease, setImportingNetease] = useState(false);
  const fetchPlaylist = useCallback(
    async (mode: 'preserve' | 'reset' | 'restore' = 'preserve') => {
      const preserveIndex = mode === 'preserve';
      try {
        const data = await fetchPlaylistApi();
        savedPlaylistRef.current = sanitizePlaylistForSave(data);
        const prevIdx = activeIdxRef.current;
        let indexMap: Map<number, number> | null = null;
        if (preserveIndex) {
          indexMap = transferMatchedTokens(playlistRef.current.songs || [], data.songs || []);
          remapCandidateCaches(indexMap);
        }
        const prevProjectId = playlistRef.current.project_id ?? 'default';
        const nextProjectId = data.project_id ?? 'default';
        const projectChanged = prevProjectId !== nextProjectId;
        playlistRef.current = data;
        setPlaylist(data);
        if (!preserveIndex || projectChanged) {
          historyStore.clear();
          historyStore.pushSnapshot(data);
        } else {
          historyStore.replacePresent(data);
        }
        dirtyRef.current = false;
        setDirty(false);
        setSaveState('saved');
        setSaveError(null);
        committedMediaSyncEpochRef.current = mediaSyncEpochRef.current;
        setMediaSyncPending(false);
        if (!preserveIndex) {
          pendingLyricsReloadRef.current = false;
          setMediaVersion(Date.now());
          candidateStore.clear();
          autoSearchedTokensRef.current.clear();
          searchEpochByTokenRef.current.clear();
        }

        const len = data.songs.length;
        let nextIdx = len ? 0 : -1;
        if (mode === 'restore') {
          nextIdx = restoreWorkspace(data);
        } else if (preserveIndex && len) {
          nextIdx = indexMap?.get(prevIdx) ?? Math.max(0, Math.min(prevIdx, len - 1));
        }
        activeIdxRef.current = nextIdx;
        setActiveIdx(nextIdx);
        setActiveClipIdx(0);
        resetPlayback();
        setSourceGalleryOpen(false);

        pendingLyricsReloadRef.current = false;
        if (nextIdx >= 0) {
          loadLyrics(nextIdx);
        } else {
          lyricsEpochRef.current += 1;
          setLyricsLines([]);
          setLoadingLyrics(false);
        }
      } finally {
        setHydrated(true);
      }
    },
    [historyStore, loadLyrics, remapCandidateCaches, resetPlayback, restoreWorkspace],
  );

  const addEmptySong = useCallback(async () => {
    mediaSyncEpochRef.current += 1;
    const nextSongs = [...(playlistRef.current.songs || []), createEmptySong()];
    const nextPl = { ...playlistRef.current, songs: nextSongs };
    commitPlaylist(nextPl, true);
    setRackFilter('all');
    const newIdx = nextSongs.length - 1;
    setActiveView('song');
    activeViewRef.current = 'song';
    setActiveIdx(newIdx);
    activeIdxRef.current = newIdx;
    setActiveClipIdx(0);
    setActiveTab('stage');

    resetPlayback();
    setSourceGalleryOpen(false);

    lyricsEpochRef.current += 1;
    setLyricsLines([]);
    setLoadingLyrics(false);
    pendingLyricsReloadRef.current = false;
    const ok = await savePlaylist({ silent: true });
    if (ok) {
      notify('已新增曲目');
    }
  }, [commitPlaylist, notify, resetPlayback, savePlaylist]);

  const deleteSong = useCallback(
    async (idx: number) => {
      const songs = playlistRef.current.songs || [];
      const target = songs[idx];
      if (!target) return;
      const deletedTitle = target.title || `Track ${idx + 1}`;
      const deletedToken = getSongToken(target);
      if (deletedToken) {
        autoSearchedTokensRef.current.delete(deletedToken);
        searchEpochByTokenRef.current.delete(deletedToken);
      }
      mediaSyncEpochRef.current += 1;
      setMediaSyncPending(true);
      const prevActive = activeIdxRef.current;
      const nextSongs = songs.filter((_, i) => i !== idx);
      const nextPl = { ...playlistRef.current, songs: nextSongs };
      commitPlaylist(nextPl, true);
      candidateStore.remap((record) => remapIndexRecordOnDelete(record, idx));
      let nextIdx = -1;
      if (nextSongs.length > 0) {
        if (idx < prevActive) nextIdx = prevActive - 1;
        else if (prevActive >= nextSongs.length) nextIdx = nextSongs.length - 1;
        else nextIdx = prevActive;
      }
      setActiveIdx(nextIdx);
      activeIdxRef.current = nextIdx;
      setActiveClipIdx(0);
      resetPlayback();
      setSourceGalleryOpen(false);

      if (idx <= prevActive || nextIdx < 0) {
        lyricsEpochRef.current += 1;
        setLyricsLines([]);
        setLoadingLyrics(false);
        pendingLyricsReloadRef.current = nextIdx >= 0;
      }
      notify(`已移除「${deletedTitle}」`, 'info', { showUndo: true });
      const ok = await savePlaylist({
        silent: true,
        cleanupRemoved: false,
      });
      if (ok) {
        if (
          nextIdx >= 0 &&
          pendingLyricsReloadRef.current &&
          mediaSyncEpochRef.current === committedMediaSyncEpochRef.current
        ) {
          pendingLyricsReloadRef.current = false;
          loadLyrics(nextIdx);
        }
      }
    },
    [commitPlaylist, loadLyrics, notify, resetPlayback, savePlaylist],
  );

  const importNetease = useCallback(
    async (url: string, limit: number, append: boolean): Promise<boolean> => {
      const trimmed = url.trim();
      if (!trimmed) return false;
      setImportingNetease(true);
      try {
        const data = await importNeteaseApi(trimmed, limit, append);
        setShowNeteaseModal(false);
        await fetchPlaylist('reset');
        if ((playlistRef.current.songs || []).length > 0) {
          setActiveView('song');
          activeViewRef.current = 'song';
        }
        notify(`已导入 ${data.count} 首歌曲`);
        return true;
      } catch (err) {
        notifyError(err instanceof Error ? err.message : '导入失败');
        return false;
      } finally {
        setImportingNetease(false);
      }
    },
    [fetchPlaylist, notify, notifyError],
  );

  return { fetchPlaylist, addEmptySong, deleteSong, importingNetease, importNetease };
}
