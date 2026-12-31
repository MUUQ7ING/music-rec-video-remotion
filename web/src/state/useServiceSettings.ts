import { useCallback, useEffect, useState, useRef } from 'react';
import {
  aiPrepareAllApi,
  aiPrepareSingleApi,
  downloadNeteaseAudioBatchApi,
  downloadNeteaseAudioSingleApi,
  fetchAgentConfigApi,
  fetchBiliStatusApi,
  fetchNeteaseAudioConfigApi,
  generateBiliQrApi,
  logoutBiliApi,
  pollBiliQrApi,
  saveAgentConfigApi,
  saveNeteaseAudioConfigApi,
} from '../api/client';
import {
  type AgentConfig,
  type NeteaseAudioConfig,
  type BiliStatus,
  type AgentCliTool,
  type AgentProviderMode,
  type AgentStylePreference,
} from '../types/studio';

import { getSongToken, findSongIndexByToken } from './editorIdentity';
import type { StudioActions } from './studioActions';

type Dependencies = Pick<
  StudioActions,
  | 'notify'
  | 'setShowTools'
  | 'notifyError'
  | 'playlistRef'
  | 'mediaSyncEpochRef'
  | 'committedMediaSyncEpochRef'
  | 'savePlaylist'
  | 'activeIdxRef'
>;

export function useServiceSettings({
  notify,
  setShowTools,
  notifyError,
  playlistRef,
  mediaSyncEpochRef,
  committedMediaSyncEpochRef,
  savePlaylist,
  activeIdxRef,
}: Dependencies) {
  const [biliUser, setBiliUser] = useState<BiliStatus>({
    logged_in: false,
    uname: '',
    is_vip: false,
    vip_label: '',
  });
  const [showBiliModal, setShowBiliModal] = useState(false);
  const [biliQrLoading, setBiliQrLoading] = useState(false);
  const [biliQrUrl, setBiliQrUrl] = useState('');
  const [biliQrMessage, setBiliQrMessage] = useState('请使用手机 B 站 App 扫码登录');

  const [showNeteaseAudioModal, setShowNeteaseAudioModal] = useState(false);
  const [neteaseAudioCfg, setNeteaseAudioCfg] = useState<NeteaseAudioConfig>({
    configured: false,
    api_url: '',
    api_key_masked: '',
    default_quality: 'flac',
    qualities: [],
  });
  const [savingNeteaseAudioCfg, setSavingNeteaseAudioCfg] = useState(false);

  const [showAgentModal, setShowAgentModal] = useState(false);
  const [agentCfg, setAgentCfg] = useState<AgentConfig>({
    configured: false,
    base_url: 'https://api.openai.com/v1',
    api_key_masked: '',
    model: 'gpt-4o-mini',
    vision_enabled: true,
    style_preference: 'official_first',
  });
  const [savingAgentCfg, setSavingAgentCfg] = useState(false);

  const biliPollTimerRef = useRef<number | null>(null);
  const biliQrEpochRef = useRef(0);
  const biliModalOpenRef = useRef(false);
  const neteaseAudioEpochRef = useRef(0);
  const agentEpochRef = useRef(0);

  const stopBiliPoll = useCallback(() => {
    biliQrEpochRef.current += 1;
    if (biliPollTimerRef.current !== null) {
      window.clearInterval(biliPollTimerRef.current);
      biliPollTimerRef.current = null;
    }
  }, []);

  const fetchBiliStatus = useCallback(async () => {
    try {
      const data = await fetchBiliStatusApi();
      setBiliUser(data);
      return data;
    } catch {
      return null;
    }
  }, []);

  const generateBiliQr = useCallback(async () => {
    stopBiliPoll();
    const epoch = biliQrEpochRef.current;
    if (!biliModalOpenRef.current) return;
    setBiliQrLoading(true);
    setBiliQrUrl('');
    setBiliQrMessage('正在生成二维码...');
    try {
      const data = await generateBiliQrApi();
      if (biliQrEpochRef.current !== epoch || !biliModalOpenRef.current) return;
      setBiliQrUrl(data.url);
      setBiliQrMessage('请使用手机 B 站 App 扫码');
      const qrKey = data.qrcode_key;
      biliPollTimerRef.current = window.setInterval(async () => {
        if (biliQrEpochRef.current !== epoch || !biliModalOpenRef.current) {
          stopBiliPoll();
          return;
        }
        try {
          const pData = await pollBiliQrApi(qrKey);
          if (biliQrEpochRef.current !== epoch || !biliModalOpenRef.current) return;
          if (pData.status === 'scanned') {
            setBiliQrMessage('已扫码，请在手机端确认');
          } else if (pData.status === 'success') {
            stopBiliPoll();
            setBiliQrMessage('登录成功');
            await fetchBiliStatus();
            notify('B站登录成功');
          } else if (pData.status === 'expired') {
            stopBiliPoll();
            setBiliQrMessage('二维码已过期，请刷新');
          }
        } catch {}
      }, 2000);
    } catch (err) {
      if (biliQrEpochRef.current !== epoch || !biliModalOpenRef.current) return;
      setBiliQrMessage(err instanceof Error ? err.message : '生成失败');
    } finally {
      if (biliQrEpochRef.current === epoch) {
        setBiliQrLoading(false);
      }
    }
  }, [fetchBiliStatus, notify, stopBiliPoll]);

  const openBiliModal = useCallback(async () => {
    setShowTools(false);
    biliModalOpenRef.current = true;
    setShowBiliModal(true);
    const st = await fetchBiliStatus();
    if (!biliModalOpenRef.current) return;
    if (!st?.logged_in) {
      generateBiliQr();
    }
  }, [fetchBiliStatus, generateBiliQr]);

  const closeBiliModal = useCallback(() => {
    biliModalOpenRef.current = false;
    stopBiliPoll();
    setBiliQrLoading(false);
    setShowBiliModal(false);
  }, [stopBiliPoll]);

  const logoutBili = useCallback(async () => {
    try {
      await logoutBiliApi();
      await fetchBiliStatus();
      generateBiliQr();
      notify('已退出 B 站登录');
    } catch {}
  }, [fetchBiliStatus, generateBiliQr, notify]);

  const fetchNeteaseAudioCfg = useCallback(async () => {
    try {
      const data = await fetchNeteaseAudioConfigApi();
      setNeteaseAudioCfg(data);
    } catch {}
  }, []);

  const updateShowNeteaseAudioModal = useCallback((v: boolean) => {
    if (!v) {
      neteaseAudioEpochRef.current += 1;
    }
    setShowNeteaseAudioModal(v);
  }, []);

  const openNeteaseAudioModal = useCallback(async () => {
    setShowTools(false);
    const epoch = (neteaseAudioEpochRef.current += 1);
    await fetchNeteaseAudioCfg();
    if (neteaseAudioEpochRef.current !== epoch) return;
    setShowNeteaseAudioModal(true);
  }, [fetchNeteaseAudioCfg]);

  const saveNeteaseAudioCfg = useCallback(
    async (payload: {
      api_url?: string;
      api_key?: string;
      default_quality?: string;
      source_priority?: string;
      script_text?: string;
    }): Promise<boolean> => {
      setSavingNeteaseAudioCfg(true);
      try {
        const data = await saveNeteaseAudioConfigApi(payload);
        setNeteaseAudioCfg(data);
        notify('网易云音源配置已保存');
        return true;
      } catch (err) {
        notifyError(err instanceof Error ? err.message : '保存失败');
        return false;
      } finally {
        setSavingNeteaseAudioCfg(false);
      }
    },
    [notify, notifyError],
  );

  const downloadNeteaseAudioSingle = useCallback(
    async (idx: number, mode: 'video' | 'audio', quality: string) => {
      const targetSong = (playlistRef.current.songs || [])[idx];
      if (idx < 0 || !targetSong) return;
      const songToken = getSongToken(targetSong);
      if (mediaSyncEpochRef.current > committedMediaSyncEpochRef.current) {
        const ok = await savePlaylist({ silent: true });
        if (!ok) return;
      }
      const currentIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
      if (currentIdx < 0) return;
      try {
        const data = await downloadNeteaseAudioSingleApi(currentIdx, mode, quality, mode === 'video');
        notify(data.message || '已加入队列');
      } catch (err) {
        notifyError(err instanceof Error ? err.message : '启动失败');
      }
    },
    [notify, notifyError, savePlaylist],
  );

  const downloadNeteaseAudioBatch = useCallback(
    async (mode: 'video' | 'audio', quality: string, missingOnly: boolean) => {
      if (mediaSyncEpochRef.current > committedMediaSyncEpochRef.current) {
        const ok = await savePlaylist({ silent: true });
        if (!ok) return;
      }
      try {
        await downloadNeteaseAudioBatchApi(mode, quality, !missingOnly, missingOnly);
        setShowNeteaseAudioModal(false);
        notify('已启动网易云批量任务');
      } catch (err) {
        notifyError(err instanceof Error ? err.message : '已有任务在进行中');
      }
    },
    [notify, notifyError, savePlaylist],
  );

  const fetchAgentCfg = useCallback(async () => {
    try {
      const data = await fetchAgentConfigApi();
      setAgentCfg(data);
    } catch {
      return;
    }
  }, []);

  const updateShowAgentModal = useCallback((v: boolean) => {
    if (!v) {
      agentEpochRef.current += 1;
    }
    setShowAgentModal(v);
  }, []);

  const openAgentModal = useCallback(async () => {
    setShowTools(false);
    const epoch = (agentEpochRef.current += 1);
    await fetchAgentCfg();
    if (agentEpochRef.current !== epoch) return;
    setShowAgentModal(true);
  }, [fetchAgentCfg]);

  const saveAgentCfg = useCallback(
    async (payload: {
      provider_mode?: AgentProviderMode;
      cli_tool?: AgentCliTool;
      base_url?: string;
      api_key?: string;
      clear_api_key?: boolean;
      model?: string;
      vision_enabled?: boolean;
      style_preference?: AgentStylePreference;
    }): Promise<boolean> => {
      setSavingAgentCfg(true);
      try {
        const data = await saveAgentConfigApi(payload);
        setAgentCfg(data);
        notify('AI 寻片引擎配置已保存', 'success');
        return true;
      } catch (err) {
        notifyError(err instanceof Error ? err.message : '保存失败');
        return false;
      } finally {
        setSavingAgentCfg(false);
      }
    },
    [notify, notifyError],
  );

  const aiPrepareSingle = useCallback(
    async (idx = activeIdxRef.current, quality = '1080', overwriteMv = false, overwriteClips = false) => {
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
        const data = await aiPrepareSingleApi(currentIdx, quality, overwriteMv, overwriteClips);
        notify(data.message || '已加入 AI 备料队列');
        return true;
      } catch (err) {
        notifyError(err instanceof Error ? err.message : '启动 AI 备料失败');
        return false;
      }
    },
    [notify, notifyError, savePlaylist],
  );

  const aiPrepareAll = useCallback(
    async (quality = '1080', overwriteMv = false, overwriteClips = false) => {
      setShowTools(false);
      setShowAgentModal(false);
      const ok = await savePlaylist({ silent: true });
      if (!ok) return;
      try {
        await aiPrepareAllApi(quality, overwriteMv, overwriteClips);
        notify('已启动全歌单 AI 一键智能备料');
      } catch (err) {
        notifyError(err instanceof Error ? err.message : '已有任务在进行中');
      }
    },
    [notify, notifyError, savePlaylist],
  );

  useEffect(() => {
    void fetchBiliStatus();
    void fetchNeteaseAudioCfg();
    void fetchAgentCfg();
    return () => {
      biliModalOpenRef.current = false;
      neteaseAudioEpochRef.current += 1;
      agentEpochRef.current += 1;
      stopBiliPoll();
    };
  }, [fetchAgentCfg, fetchBiliStatus, fetchNeteaseAudioCfg, stopBiliPoll]);

  return {
    biliUser,
    showBiliModal,
    biliQrLoading,
    biliQrUrl,
    biliQrMessage,
    showNeteaseAudioModal,
    neteaseAudioCfg,
    savingNeteaseAudioCfg,
    showAgentModal,
    agentCfg,
    savingAgentCfg,
    fetchNeteaseAudioCfg,
    closeBiliModal,
    openBiliModal,
    generateBiliQr,
    logoutBili,
    updateShowNeteaseAudioModal,
    openNeteaseAudioModal,
    saveNeteaseAudioCfg,
    downloadNeteaseAudioSingle,
    downloadNeteaseAudioBatch,
    updateShowAgentModal,
    openAgentModal,
    saveAgentCfg,
    aiPrepareSingle,
    aiPrepareAll,
  };
}
