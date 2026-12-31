import { useCallback, useState } from 'react';
import {
  analyzeVisualsApi,
  downloadAllApi,
  downloadSingleApi,
  runPreprocessApi,
  scoutAllCandidatesApi,
  uploadMediaApi,
} from '../api/client';
import { type CandidateItem, type MediaSourceMode } from '../types/studio';

import { getSongToken, findSongIndexByToken } from './editorIdentity';
import type { StudioActions } from './studioActions';

type Dependencies = Pick<
  StudioActions,
  | 'setSourceGalleryOpen'
  | 'setIsPlaying'
  | 'mediaSyncEpochRef'
  | 'setMediaSyncPending'
  | 'updateSongAt'
  | 'activeIdxRef'
  | 'setMediaVersion'
  | 'savePlaylist'
  | 'playlistRef'
  | 'notify'
  | 'notifyError'
  | 'setShowTools'
  | 'setShowLogs'
  | 'setIsSaving'
  | 'dirtyRef'
  | 'setSaveState'
  | 'committedMediaSyncEpochRef'
  | 'executeSave'
  | 'fetchPlaylist'
  | 'setSaveError'
  | 'saveChainRef'
>;

export function useMediaTasks({
  setSourceGalleryOpen,
  setIsPlaying,
  mediaSyncEpochRef,
  setMediaSyncPending,
  updateSongAt,
  activeIdxRef,
  setMediaVersion,
  savePlaylist,
  playlistRef,
  notify,
  notifyError,
  setShowTools,
  setShowLogs,
  setIsSaving,
  dirtyRef,
  setSaveState,
  committedMediaSyncEpochRef,
  executeSave,
  fetchPlaylist,
  setSaveError,
  saveChainRef,
}: Dependencies) {
  const [uploadingLocal, setUploadingLocal] = useState(false);
  const setSourceMode = useCallback(
    async (mode: MediaSourceMode) => {
      if (mode !== 'video_url') setSourceGalleryOpen(false);
      setIsPlaying(false);
      mediaSyncEpochRef.current += 1;
      setMediaSyncPending(true);
      const next = updateSongAt(activeIdxRef.current, (song) => {
        const asset = song.media_by_source?.[mode];
        return {
          ...song,
          media_source: mode,
          file_path: asset?.file_path || '',
          normalized_path: asset?.normalized_path || '',
          has_file: Boolean(asset?.file_path),
          has_normalized: Boolean(asset?.normalized_path),
        };
      });
      setMediaVersion(Date.now());
      if (next) {
        await savePlaylist({ silent: true });
      }
    },
    [savePlaylist, updateSongAt],
  );

  const downloadSingle = useCallback(
    async (idx = activeIdxRef.current, candidateUrl?: string, quality = '1080') => {
      if (idx < 0) return false;
      const playlistAtRequest = playlistRef.current;
      const song = playlistAtRequest.songs[idx];
      if (!song) return false;
      const token = getSongToken(song);
      const ok = await savePlaylist({ silent: true });
      if (!ok) return false;
      const current = playlistRef.current;
      const currentIdx = findSongIndexByToken(current.songs, token);
      if (currentIdx < 0 || current.project_id !== playlistAtRequest.project_id) return false;

      try {
        const data = await downloadSingleApi(currentIdx, true, quality, candidateUrl);
        notify(data.message || '已加入下载队列');
        return true;
      } catch (err) {
        notifyError(err instanceof Error ? err.message : '启动失败');
        return false;
      }
    },
    [notify, notifyError, savePlaylist],
  );

  const scoutAllCandidates = useCallback(
    async (overwrite = false) => {
      setShowTools(false);
      setShowLogs(true);
      try {
        const data = await scoutAllCandidatesApi(overwrite);
        notify(data.message || '已启动全单寻找素材', 'info');
      } catch (e: unknown) {
        notifyError(e instanceof Error ? e.message : '启动寻找素材失败');
      }
    },
    [notify, notifyError],
  );

  const downloadAll = useCallback(async () => {
    setShowTools(false);
    const ok = await savePlaylist({ silent: true });
    if (!ok) return;
    try {
      await downloadAllApi(false, '1080');
      notify('已启动全量分流下载');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : '已有任务在进行中');
    }
  }, [notify, notifyError, savePlaylist]);

  const adoptCandidate = useCallback(
    async (cand: Pick<CandidateItem, 'url'>, autoDownload = false, quality = '1080') => {
      const idx = activeIdxRef.current;
      const prevSong = playlistRef.current.songs[idx];
      if (!prevSong) return;
      setSourceGalleryOpen(false);
      const next = updateSongAt(idx, (song) => ({
        ...song,
        youtube_url: cand.url,
        media_source: 'video_url',
      }));
      if (!next) return;
      const ok = await savePlaylist({ silent: true });
      if (!ok) return;
      if (autoDownload) {
        const target = findSongIndexByToken(playlistRef.current.songs, getSongToken(prevSong));
        if (target >= 0 && playlistRef.current.songs[target].youtube_url === cand.url) {
          await downloadSingle(target, undefined, quality);
        }
      } else {
        notify('已保存视频链接');
      }
    },
    [downloadSingle, notify, savePlaylist, updateSongAt],
  );

  const uploadLocalFile = useCallback(
    async (file: File) => {
      const idx = activeIdxRef.current;
      const targetSong = (playlistRef.current.songs || [])[idx];
      if (!file || idx < 0 || !targetSong) return;
      const songToken = getSongToken(targetSong);
      setUploadingLocal(true);
      setIsSaving(true);
      if (dirtyRef.current) {
        setSaveState('dirty');
      }
      const runUpload = async () => {
        try {
          while (mediaSyncEpochRef.current > committedMediaSyncEpochRef.current) {
            const synced = await executeSave({ silent: true });
            if (!synced) return;
            setIsSaving(true);
          }
          const currentIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
          if (currentIdx < 0) return;
          const res = await uploadMediaApi(currentIdx, file);
          setMediaVersion(Date.now());
          if (!dirtyRef.current) {
            await fetchPlaylist();
            notify(`已导入本地视频: ${file.name}`);
          } else {
            const postUploadIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
            if (postUploadIdx < 0) return;
            const next = updateSongAt(
              postUploadIdx,
              (song) => ({
                ...song,
                media_by_source: {
                  ...song.media_by_source,
                  local: { file_path: res.file_path, normalized_path: '' },
                },
                file_path: res.file_path,
                normalized_path: '',
                media_source: 'local',
                has_file: true,
                has_normalized: false,
              }),
              true,
            );
            if (next) {
              const ok = await executeSave({ silent: true });
              if (ok) {
                notify(`已导入本地视频: ${file.name}`);
              }
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : '本地视频导入失败';
          if (dirtyRef.current) {
            setSaveState('error');
            setSaveError(msg);
            notifyError(msg, { persistent: true, showRetry: true });
          } else {
            setSaveState('saved');
            notifyError(msg);
          }
        } finally {
          setUploadingLocal(false);
          setIsSaving(false);
        }
      };
      const queued = saveChainRef.current.then(runUpload, runUpload);
      saveChainRef.current = queued;
      await queued;
    },
    [executeSave, fetchPlaylist, notify, notifyError, updateSongAt],
  );

  const runPreprocess = useCallback(async () => {
    setShowTools(false);
    if (mediaSyncEpochRef.current > committedMediaSyncEpochRef.current) {
      const ok = await savePlaylist({ silent: true });
      if (!ok) return;
    }
    try {
      await runPreprocessApi(false);
      notify('已启动素材预处理');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : '已有任务在进行中');
    }
  }, [notify, notifyError, savePlaylist]);

  const analyzeAllVisuals = useCallback(async () => {
    setShowTools(false);
    if (mediaSyncEpochRef.current > committedMediaSyncEpochRef.current) {
      const ok = await savePlaylist({ silent: true });
      if (!ok) return;
    }
    try {
      await analyzeVisualsApi();
      notify('已启动视觉分析与双语歌词');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : '已有任务在进行中');
    }
  }, [notify, notifyError, savePlaylist]);

  return {
    setSourceMode,
    adoptCandidate,
    uploadLocalFile,
    downloadSingle,
    scoutAllCandidates,
    downloadAll,
    runPreprocess,
    analyzeAllVisuals,
    uploadingLocal,
  };
}
