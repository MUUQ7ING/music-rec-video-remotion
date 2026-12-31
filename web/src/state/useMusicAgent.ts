import type { PlaylistOrderSuggestion } from '../api/client';
import { equalPlaylistValue } from './playlistChanges';
import { useCallback, useState } from 'react';
import { analyzeSongMusicProfileApi } from '../api/client';

import type { StudioActions } from './studioActions';

type Dependencies = Pick<
  StudioActions,
  | 'playlistRef'
  | 'activeIdxRef'
  | 'mediaSyncEpochRef'
  | 'setMediaSyncPending'
  | 'setIsPlaying'
  | 'commitPlaylist'
  | 'remapCandidateCaches'
  | 'setCandidatePreviewState'
  | 'setActiveIdx'
  | 'savePlaylist'
  | 'notify'
  | 'notifyError'
  | 'syncPlaylist'
  | 'beginHistoryTransaction'
  | 'updateSongAt'
  | 'commitHistoryTransaction'
>;

export function useMusicAgent({
  playlistRef,
  activeIdxRef,
  mediaSyncEpochRef,
  setMediaSyncPending,
  setIsPlaying,
  commitPlaylist,
  remapCandidateCaches,
  setCandidatePreviewState,
  setActiveIdx,
  savePlaylist,
  notify,
  notifyError,
  syncPlaylist,
  beginHistoryTransaction,
  updateSongAt,
  commitHistoryTransaction,
}: Dependencies) {
  const [analyzingMusicProfile, setAnalyzingMusicProfile] = useState(false);
  const commitOrder = useCallback(
    async (order: number[], message: string) => {
      const current = playlistRef.current;
      if (
        order.length !== current.songs.length ||
        new Set(order).size !== order.length ||
        order.some((i) => !Number.isInteger(i) || !current.songs[i])
      )
        return false;
      const indexMap = new Map(order.map((old, next) => [old, next]));
      const nextActive = indexMap.get(activeIdxRef.current) ?? activeIdxRef.current;
      mediaSyncEpochRef.current += 1;
      setMediaSyncPending(true);
      setIsPlaying(false);
      commitPlaylist({ ...current, songs: order.map((i) => current.songs[i]) }, true);
      remapCandidateCaches(indexMap);
      setCandidatePreviewState(null);
      setActiveIdx(nextActive);
      activeIdxRef.current = nextActive;
      const ok = await savePlaylist({ silent: true });
      if (ok) notify(message, 'success');
      return ok;
    },
    [commitPlaylist, notify, remapCandidateCaches, savePlaylist],
  );

  const reorderSongs = useCallback(
    async (from: number, to: number) => {
      const order = playlistRef.current.songs.map((_, i) => i);
      if (from === to || order[from] === undefined || order[to] === undefined) return;
      order.splice(to, 0, order.splice(from, 1)[0]);
      await commitOrder(order, '曲目顺序已更新');
    },
    [commitOrder],
  );

  const applyPlaylistOrder = useCallback(
    async (suggestion: PlaylistOrderSuggestion) => {
      const current = playlistRef.current;
      const ids = current.songs.map((song) => song.song_id);
      if (
        suggestion.project_id !== (current.project_id ?? 'default') ||
        !equalPlaylistValue(ids, suggestion.base_order)
      ) {
        notifyError('歌单已经变化，请重新生成排歌建议');
        return false;
      }
      const positions = new Map(ids.map((id, i) => [id, i]));
      return commitOrder(
        suggestion.ordered_ids.map((id) => positions.get(id) ?? -1),
        '已应用推荐歌单排序（可按 ⌘/Ctrl + Z 撤销）',
      );
    },
    [commitOrder, notifyError],
  );

  const analyzeActiveSongMusicProfile = useCallback(async () => {
    const idx = activeIdxRef.current;
    const song = playlistRef.current.songs[idx];
    const projectId = String(playlistRef.current.project_id ?? 'default');
    if (!song || analyzingMusicProfile) return null;
    setAnalyzingMusicProfile(true);
    try {
      if (!song.song_id || !(await savePlaylist({ silent: true }))) return null;
      const res = await analyzeSongMusicProfileApi(idx, projectId, song.song_id);
      const playlist = playlistRef.current;
      if ((playlist.project_id ?? 'default') !== res.project_id) return null;
      const target = playlist.songs.findIndex((item) => item.song_id === res.song_id);
      const profile = res.music_profile;
      if (
        target < 0 ||
        [
          'title',
          'artist',
          'album',
          'youtube_url',
          'media_source',
          'file_path',
          'audio_path',
          'beat_path',
          'lyrics_path',
          'bpm',
          'netease_id',
          'qq_music_id',
        ].some((key) => playlist.songs[target][key] !== song[key])
      ) {
        notifyError('曲目已变化，请重新分析');
        return null;
      }
      // Analysis is already persisted. Refresh through the normal merge queue.
      await syncPlaylist();
      notify(`已完成曲风分析：${profile.genre || '已更新'}`, 'success');
      return profile;
    } catch (err) {
      notifyError(err instanceof Error ? err.message : '曲风分析失败');
      return null;
    } finally {
      setAnalyzingMusicProfile(false);
    }
  }, [analyzingMusicProfile, notify, notifyError, savePlaylist, syncPlaylist]);

  const applyRecommendedStageAndFx = useCallback(() => {
    const idx = activeIdxRef.current;
    const song = playlistRef.current.songs[idx];
    const profile = song?.music_profile;
    if (!song || !profile) return;
    beginHistoryTransaction();
    try {
      updateSongAt(idx, (current) => ({
        ...current,
        ...(profile.recommended_stage ? { visual_effect: profile.recommended_stage } : {}),
        ...(Array.isArray(profile.recommended_modifiers)
          ? { visual_modifiers: [...profile.recommended_modifiers] }
          : {}),
      }));
      notify('已应用 AI 推荐的视觉舞台与修饰器', 'success');
    } finally {
      commitHistoryTransaction();
    }
  }, [beginHistoryTransaction, commitHistoryTransaction, notify, updateSongAt]);

  return {
    reorderSongs,
    applyPlaylistOrder,
    analyzeActiveSongMusicProfile,
    applyRecommendedStageAndFx,
    analyzingMusicProfile,
  };
}
