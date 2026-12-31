import { createExternalStore } from './externalStore';
import { isPublicDemo } from '../api/publicDemo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelRemotionApi, clearLogsApi, openRemotionStudioApi, renderRemotionApi } from '../api/client';
import { type StatusState } from '../types/studio';

import type { StudioActions } from './studioActions';

const EMPTY_STATUS: StatusState = {
  is_downloading: false,
  is_rendering: false,
  queue_count: 0,
  current_song: '',
  logs: [],
  progress_percent: 0,
};

type Dependencies = Pick<
  StudioActions,
  | 'syncPlaylist'
  | 'fetchPlaylist'
  | 'dismissToast'
  | 'notify'
  | 'notifyError'
  | 'playlistRef'
  | 'savePlaylist'
  | 'setShowLogs'
>;
export function useStudioTasks({
  syncPlaylist,
  fetchPlaylist,
  dismissToast,
  notify,
  notifyError,
  playlistRef,
  savePlaylist,
  setShowLogs,
}: Dependencies) {
  const [statusStore] = useState(() => createExternalStore<StatusState>(EMPTY_STATUS));
  const [openingStudio, setOpeningStudio] = useState(false);
  const wasBusyRef = useRef(false);
  const applyStatus = useCallback(
    (data: StatusState) => {
      statusStore.set(data);
      const isBusy = Boolean(data.is_downloading || data.is_rendering);
      const finished = wasBusyRef.current && !isBusy;
      wasBusyRef.current = isBusy;
      if (finished) void syncPlaylist(true);
    },
    [statusStore, syncPlaylist],
  );

  const openRemotionStudio = useCallback(async () => {
    dismissToast();
    const ok = await savePlaylist({ silent: true });
    if (!ok) return;
    setOpeningStudio(true);
    try {
      const data = await openRemotionStudioApi();
      if (!data.url) throw new Error('Remotion Studio 未返回访问地址');
      notify('Remotion Studio 已就绪');
      return data.url;
    } catch (err) {
      notifyError(err instanceof Error ? err.message : '启动 Studio 失败');
    } finally {
      setOpeningStudio(false);
    }
  }, [dismissToast, notify, notifyError, savePlaylist]);

  const renderRemotionVideo = useCallback(async () => {
    dismissToast();
    const ok = await savePlaylist({ silent: true });
    if (!ok) return;
    try {
      await renderRemotionApi(playlistRef.current.output_sequence_name || null);
      setShowLogs(true);
      notify('已启动 Remotion 1080p60 渲染');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : '已有任务在进行中');
    }
  }, [dismissToast, notify, notifyError, savePlaylist]);

  const cancelRemotionRender = useCallback(async () => {
    dismissToast();
    try {
      const data = await cancelRemotionApi();
      notify(data.message || '已发送停止信号');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : '停止失败');
    }
  }, [dismissToast, notify, notifyError]);

  const clearLogs = useCallback(async () => {
    try {
      await clearLogsApi();
      statusStore.set({ ...statusStore.getSnapshot(), logs: [] });
    } catch {}
  }, [statusStore]);

  useEffect(() => {
    fetchPlaylist('restore').catch(() => {});
    const events = isPublicDemo ? null : new EventSource('/api/events');
    if (events) {
      events.onopen = () => {
        void syncPlaylist();
      };
      events.onmessage = (event) => applyStatus(JSON.parse(event.data));
      events.addEventListener('playlist-changed', () => {
        void syncPlaylist();
      });
    }
    return () => {
      events?.close();
    };
  }, [applyStatus, fetchPlaylist, syncPlaylist]);

  return {
    statusStore,
    openingStudio,
    openRemotionStudio,
    renderRemotionVideo,
    cancelRemotionRender,
    clearLogs,
  };
}
