import { useCallback, useState } from 'react';
import { importLocalLyricsApi, refetchLyricsApi, syncLyricsToMvApi } from '../api/client';
import { type LyricLine } from '../types/studio';

import { getSongToken, findSongIndexByToken } from './editorIdentity';
import type { StudioActions } from './studioActions';

type Dependencies = Pick<
  StudioActions,
  | 'updateSongAt'
  | 'activeIdxRef'
  | 'videoRef'
  | 'getPlaybackTime'
  | 'notify'
  | 'playlistRef'
  | 'notifyError'
  | 'lyricsEpochRef'
  | 'setLoadingLyrics'
  | 'mediaSyncEpochRef'
  | 'committedMediaSyncEpochRef'
  | 'executeSave'
  | 'savedPlaylistRef'
  | 'setLyricsLines'
  | 'saveChainRef'
  | 'activeViewRef'
>;

export function useLyricsEditor({
  updateSongAt,
  activeIdxRef,
  videoRef,
  getPlaybackTime,
  notify,
  playlistRef,
  notifyError,
  lyricsEpochRef,
  setLoadingLyrics,
  mediaSyncEpochRef,
  committedMediaSyncEpochRef,
  executeSave,
  savedPlaylistRef,
  setLyricsLines,
  saveChainRef,
  activeViewRef,
}: Dependencies) {
  const [syncingLyricsMv, setSyncingLyricsMv] = useState(false);
  const nudgeLyricsOffset = useCallback(
    (delta: number) => {
      updateSongAt(activeIdxRef.current, (song) => ({
        ...song,
        lyrics_offset: Math.round(((Number(song.lyrics_offset) || 0) + delta) * 10) / 10,
      }));
    },
    [updateSongAt],
  );

  const resetLyricsOffset = useCallback(() => {
    updateSongAt(activeIdxRef.current, (song) => ({
      ...song,
      lyrics_offset: 0,
    }));
  }, [updateSongAt]);

  const alignLyricToCurrent = useCallback(
    (ln: LyricLine) => {
      const video = videoRef.current;
      const cur = video && !video.closest('[hidden]') ? video.currentTime : getPlaybackTime();
      const offset = Math.round((cur - (ln.time || 0)) * 10) / 10;
      updateSongAt(activeIdxRef.current, (song) => ({
        ...song,
        lyrics_offset: offset,
      }));
      notify(`歌词偏移已对齐: ${offset >= 0 ? '+' : ''}${offset.toFixed(1)}s`);
    },
    [getPlaybackTime, notify, updateSongAt],
  );

  const syncLyrics = useCallback(
    async (file?: File) => {
      const idx = activeIdxRef.current;
      const targetSong = (playlistRef.current.songs || [])[idx];
      if (idx < 0 || !targetSong) return;
      const projectId = String(playlistRef.current.project_id ?? 'default');
      if (file && !targetSong.song_id) {
        notifyError('请先保存曲目，再导入歌词');
        return;
      }
      const songToken = getSongToken(targetSong);
      const epoch = (lyricsEpochRef.current += 1);
      setLoadingLyrics(true);
      const runFetch = async () => {
        try {
          if (
            mediaSyncEpochRef.current > committedMediaSyncEpochRef.current &&
            !(await executeSave({ silent: true }))
          )
            return;
          const syncedIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
          const boundSong = playlistRef.current.songs[syncedIdx];
          if (
            !boundSong ||
            String(playlistRef.current.project_id ?? 'default') !== projectId ||
            (!file &&
              (boundSong.netease_id !== targetSong.netease_id ||
                boundSong.qq_music_id !== targetSong.qq_music_id))
          )
            return;
          const data = file
            ? await importLocalLyricsApi(projectId, targetSong.song_id!, file)
            : await refetchLyricsApi(syncedIdx);
          const currentIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
          const currentSong = playlistRef.current.songs[currentIdx];
          if (
            !currentSong ||
            String(playlistRef.current.project_id ?? 'default') !== projectId ||
            (!file &&
              (currentSong.netease_id !== boundSong.netease_id ||
                currentSong.qq_music_id !== boundSong.qq_music_id))
          )
            return;
          if (!data.lines?.length) {
            notify('未获取到逐词歌词或带时间戳的普通 LRC');
            return;
          }
          const { lyrics_path } = data;
          if (lyrics_path) {
            const saved = savedPlaylistRef.current;
            if (file && saved && String(saved.project_id ?? 'default') === projectId) {
              savedPlaylistRef.current = {
                ...saved,
                songs: saved.songs.map((song) =>
                  song.song_id === targetSong.song_id ? { ...song, lyrics_path } : song,
                ),
              };
            }
            updateSongAt(
              currentIdx,
              (song) => ({
                ...song,
                lyrics_path,
                has_lyrics: true,
                netease_id: song.netease_id || data.netease_id || '',
              }),
              false,
            );
          }
          if (activeIdxRef.current === currentIdx) {
            lyricsEpochRef.current += 1;
            setLyricsLines(data.lines);
            setLoadingLyrics(false);
          }
          const timing = data.has_word_timing ? '逐词歌词' : '普通 LRC 歌词';
          notify(`已${file ? '导入' : '下载'} ${data.lines.length} 句${timing}`, 'success');
        } catch (err) {
          notifyError(file ? (err instanceof Error ? err.message : '本地歌词导入失败') : '歌词拉取失败');
        } finally {
          if (lyricsEpochRef.current === epoch) {
            setLoadingLyrics(false);
          }
        }
      };
      const queued = saveChainRef.current.then(runFetch, runFetch);
      saveChainRef.current = queued;
      await queued;
    },
    [executeSave, notify, notifyError, updateSongAt],
  );

  const refetchLyrics = useCallback(() => syncLyrics(), [syncLyrics]);

  const syncLyricsToMv = useCallback(async () => {
    const idx = activeIdxRef.current;
    if (idx < 0 || activeViewRef.current !== 'song') return;
    const target = playlistRef.current.songs[idx];
    if (!target) return;
    const token = getSongToken(target);
    const project = playlistRef.current.project_id;
    const runSync = async () => {
      const saved = await executeSave();
      if (!saved || playlistRef.current.project_id !== project) return;
      const savedIndex = savedPlaylistRef.current?.songs.findIndex((song) => song.song_id === target.song_id);
      if (savedIndex === undefined || savedIndex < 0) return;
      setSyncingLyricsMv(true);
      try {
        const res = await syncLyricsToMvApi(savedIndex);
        const currentIdx = findSongIndexByToken(playlistRef.current.songs, token);
        const current = playlistRef.current.songs[currentIdx];
        if (
          !current ||
          playlistRef.current.project_id !== project ||
          current.lyrics_offset !== target.lyrics_offset ||
          current.file_path !== target.file_path ||
          current.lyrics_path !== target.lyrics_path
        )
          return;
        const saved = savedPlaylistRef.current;
        if (saved)
          savedPlaylistRef.current = {
            ...saved,
            songs: saved.songs.map((song) =>
              song.song_id === target.song_id
                ? { ...song, lyrics_offset: res.lyrics_offset, audio_path: res.audio_path || song.audio_path }
                : song,
            ),
          };
        updateSongAt(
          currentIdx,
          (song) => ({
            ...song,
            lyrics_offset: res.lyrics_offset,
            ...(res.audio_path ? { audio_path: res.audio_path, has_audio: true } : {}),
          }),
          false,
        );
        if (activeIdxRef.current === currentIdx && Array.isArray(res.lines)) {
          lyricsEpochRef.current += 1;
          setLyricsLines(res.lines);
        }
        if (res.mode === 'warp') {
          notify(`MV 歌词已逐句 DTW 重对齐（非线性剪辑，std ${res.std.toFixed(2)}s）`, 'success');
        } else {
          const sign = res.lyrics_offset >= 0 ? '+' : '';
          notify(`MV 歌词已自动校准偏移 ${sign}${res.lyrics_offset.toFixed(2)}s`, 'success');
        }
      } catch (err) {
        notifyError(err instanceof Error ? err.message : 'MV 歌词自动对齐失败');
      } finally {
        setSyncingLyricsMv(false);
      }
    };
    const queued = saveChainRef.current.then(runSync, runSync);
    saveChainRef.current = queued;
    await queued;
  }, [executeSave, notify, notifyError, updateSongAt]);

  return {
    nudgeLyricsOffset,
    resetLyricsOffset,
    alignLyricToCurrent,
    refetchLyrics,
    syncLyrics,
    syncLyricsToMv,
    syncingLyricsMv,
  };
}
