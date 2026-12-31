import { diffPlaylist } from './playlistChanges';
import { isPublicDemo } from '../api/publicDemo';
import { useCallback } from 'react';
import { savePlaylistApi, sanitizePlaylistForSave } from '../api/client';
import { type PlaylistConfig } from '../types/studio';

import type { StudioActions } from './studioActions';

type Dependencies = Pick<
  StudioActions,
  | 'saveEpochRef'
  | 'mediaSyncEpochRef'
  | 'playlistRef'
  | 'setIsSaving'
  | 'savedPlaylistRef'
  | 'committedMediaSyncEpochRef'
  | 'setMediaVersion'
  | 'setMediaSyncPending'
  | 'pendingLyricsReloadRef'
  | 'activeIdxRef'
  | 'loadLyrics'
  | 'dirtyRef'
  | 'setDirty'
  | 'setSaveState'
  | 'setSaveError'
  | 'notify'
  | 'setToast'
  | 'notifyError'
  | 'saveChainRef'
>;

export function usePlaylistPersistence({
  saveEpochRef,
  mediaSyncEpochRef,
  playlistRef,
  setIsSaving,
  savedPlaylistRef,
  committedMediaSyncEpochRef,
  setMediaVersion,
  setMediaSyncPending,
  pendingLyricsReloadRef,
  activeIdxRef,
  loadLyrics,
  dirtyRef,
  setDirty,
  setSaveState,
  setSaveError,
  notify,
  setToast,
  notifyError,
  saveChainRef,
}: Dependencies) {
  const executeSave = useCallback(
    async (opts?: {
      silent?: boolean;
      successMessage?: string;
      overridePlaylist?: PlaylistConfig;
      cleanupRemoved?: boolean;
      reportError?: boolean;
    }): Promise<boolean> => {
      const epoch = saveEpochRef.current;
      const syncEpochAtStart = mediaSyncEpochRef.current;
      const snapshot = opts?.overridePlaylist ?? playlistRef.current;
      setIsSaving(true);
      try {
        const saved = savedPlaylistRef.current;
        if (!saved) throw new Error('歌单仍在加载，请稍后重试');
        const cleaned = sanitizePlaylistForSave(snapshot);
        const res = await savePlaylistApi(snapshot, {
          cleanupRemoved: opts?.cleanupRemoved,
          changes: isPublicDemo ? undefined : diffPlaylist(saved, cleaned),
        });
        savedPlaylistRef.current = cleaned;
        const deletedCount = Array.isArray(res?.deleted_files) ? res.deleted_files.length : 0;
        if (syncEpochAtStart > committedMediaSyncEpochRef.current) {
          committedMediaSyncEpochRef.current = syncEpochAtStart;
          setMediaVersion(Date.now());
        }
        if (mediaSyncEpochRef.current === committedMediaSyncEpochRef.current) {
          setMediaSyncPending(false);
          if (pendingLyricsReloadRef.current) {
            pendingLyricsReloadRef.current = false;
            if (activeIdxRef.current >= 0) {
              void loadLyrics(activeIdxRef.current);
            }
          }
        }
        if (saveEpochRef.current === epoch) {
          dirtyRef.current = false;
          setDirty(false);
          setSaveState('saved');
          setSaveError(null);
          if (!opts?.silent) {
            const baseMsg = opts?.successMessage || '配置已保存';
            notify(deletedCount > 0 ? `${baseMsg}（已清理 ${deletedCount} 个本地文件）` : baseMsg, 'success');
          } else {
            setToast((prev) => (prev?.showRetry ? null : prev));
          }
        } else {
          dirtyRef.current = true;
          setDirty(true);
          setSaveState('dirty');
        }
        return true;
      } catch (err) {
        if (opts?.reportError === false) return false;
        const msg = err instanceof Error ? err.message : '保存失败，请检查服务或磁盘状态';
        dirtyRef.current = true;
        setDirty(true);
        setSaveState('error');
        setSaveError(msg);
        notifyError(`保存失败: ${msg}`, { persistent: true, showRetry: true });
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [loadLyrics, notify, notifyError],
  );

  const savePlaylist = useCallback(
    async (opts?: {
      silent?: boolean;
      successMessage?: string;
      cleanupRemoved?: boolean;
    }): Promise<boolean> => {
      const nextPromise = saveChainRef.current.then(
        () => executeSave(opts),
        () => executeSave(opts),
      );
      saveChainRef.current = nextPromise;
      return nextPromise;
    },
    [executeSave],
  );

  const retrySave = useCallback(async () => {
    const hadPendingMediaSync = mediaSyncEpochRef.current > committedMediaSyncEpochRef.current;
    const hadPendingLyricsReload = pendingLyricsReloadRef.current;
    const ok = await savePlaylist({ silent: false, successMessage: '重试保存成功' });
    if (
      ok &&
      hadPendingMediaSync &&
      !hadPendingLyricsReload &&
      mediaSyncEpochRef.current === committedMediaSyncEpochRef.current &&
      activeIdxRef.current >= 0
    ) {
      loadLyrics(activeIdxRef.current);
    }
    return ok;
  }, [loadLyrics, savePlaylist]);

  return {
    executeSave,
    savePlaylist,
    retrySave,
  };
}
