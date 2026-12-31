import { ArrowUpDown, AudioWaveform, Download, ListMusic, Radar, Sparkles, Subtitles } from 'lucide-react';
import { IconKey } from './ui/IconKey';
import { TactileButton } from './ui/TactileButton';
import { WorkbenchDrawer } from './ui/WorkbenchDrawer';
import { PlaylistOrderModal } from './modals/PlaylistOrderModal';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchYoutubeCookiesApi, importYoutubeCookiesApi } from '../api/client';
import { useStudioStatus, useStudioStore } from '../state/useStudioStore';

export function BatchTools() {
  const { showTools, setShowTools, setShowLogs, biliUser, neteaseAudioCfg } = useStudioStore();
  const authReady = biliUser.logged_in && neteaseAudioCfg.netease_logged_in;
  const [showOrderModal, setShowOrderModal] = useState(false);

  return (
    <div className="tools-wrap workbench-batch">
      <IconKey
        icon="grid"
        className="task-key"
        label="批量导入与账号工具"
        title={showTools ? '' : '批量导入与账号工具'}
        active={showTools}
        aria-expanded={showTools}
        aria-controls="workbench-batch-tools"
        led={authReady ? 'green' : 'amber'}
        data-testid="batch-menu-btn"
        onClick={() => {
          setShowLogs(false);
          setShowTools(prev => !prev);
        }}
      />
      <BatchDrawer onOpenOrderModal={() => setShowOrderModal(true)} />
      <PlaylistOrderModal open={showOrderModal} onClose={() => setShowOrderModal(false)} />
    </div>
  );
}

function BatchDrawer({ onOpenOrderModal }: { onOpenOrderModal: () => void }) {
  const status = useStudioStatus();
  const {
    playlist,
    showTools,
    setShowTools,
    biliUser,
    neteaseAudioCfg,
    agentCfg,
    setShowNeteaseModal,
    openBiliModal,
    openNeteaseAudioModal,
    openAgentModal,
    aiPrepareAll,
    scoutAllCandidates,
    downloadAll,
    runPreprocess,
    analyzeAllVisuals,
  } = useStudioStore();

  const cookieInput = useRef<HTMLInputElement>(null);
  const [cookiesReady, setCookiesReady] = useState(false);
  const [importingCookies, setImportingCookies] = useState(false);
  const [cookieMessage, setCookieMessage] = useState('');

  useEffect(() => {
    if (!showTools) return;
    let active = true;
    fetchYoutubeCookiesApi().then(data => {
      if (active) setCookiesReady(data.configured);
    }).catch(() => {});
    return () => { active = false; };
  }, [showTools]);

  const counts = useMemo(() => {
    const parseSec = (val?: string | null): number | null => {
      if (!val) return null;
      const parts = String(val).trim().split(':').map(Number);
      if (parts.some(n => Number.isNaN(n))) return null;
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      if (parts.length === 1) return parts[0];
      return null;
    };
    const isDefaultUntrimmed = (s: (typeof playlist.songs)[number]): boolean => {
      const clips = s.clips || [];
      if (clips.length > 1) return false;
      const rawStart = clips.length === 1 ? clips[0].start : s.start;
      const rawEnd = clips.length === 1 ? clips[0].end : s.end;
      const sVal = parseSec(rawStart) ?? 0;
      const eVal = parseSec(rawEnd) ?? 30;
      return (
        (sVal <= 0.05 && Math.abs(eVal - 30) <= 0.2)
        || (sVal <= 0.05 && Math.abs(eVal - 15) <= 0.2)
        || (sVal <= 0.05 && Math.abs(eVal - 45) <= 0.2)
        || (Math.abs(sVal - 45) <= 0.2 && Math.abs(eVal - 90) <= 0.2)
      );
    };
    const songs = playlist.songs || [];
    let missingSourceUrl = 0;
    let missingMedia = 0;
    let missingNorm = 0;
    let missingAnalysis = 0;
    let needsPrepare = 0;
    for (const s of songs) {
      const hasMedia = Boolean(s.file_path || s.audio_path || s.normalized_path);
      const mode = s.media_source || 'auto';
      if (mode !== 'local' && mode !== 'netease_cover' && !hasMedia && !(s.youtube_url || '').trim()) {
        missingSourceUrl += 1;
      }
      if (!hasMedia) missingMedia += 1;
      if (hasMedia && !s.normalized_path) missingNorm += 1;
      if (!s.lyrics_path || !s.beat_path) missingAnalysis += 1;
      if (!hasMedia || !s.lyrics_path || !s.beat_path || isDefaultUntrimmed(s)) needsPrepare += 1;
    }
    return {
      total: songs.length,
      missingSourceUrl,
      missingMedia,
      missingNorm,
      missingAnalysis,
      needsPrepare,
    };
  }, [playlist.songs]);

  if (!showTools) return null;

  const busy = Boolean(status.is_downloading || status.is_rendering);

  const stepMeta = (missing: number, emptyLabel: string) => {
    if (counts.total === 0) return { text: emptyLabel, ready: false };
    if (missing > 0) return { text: `缺 ${missing} 首`, ready: false };
    return { text: '已就绪', ready: true };
  };

  const scoutStep = stepMeta(counts.missingSourceUrl, 'SCOUT');
  const mediaStep = stepMeta(counts.missingMedia, 'MV');
  const normStep = stepMeta(counts.missingNorm, '-14 LUFS');
  const analysisStep = stepMeta(counts.missingAnalysis, 'LRC · BEAT');

  return (
    <WorkbenchDrawer
      id="workbench-batch-tools"
      heading="BATCH & CONNECTIONS"
      ariaLabel="批量与账号工具"
      closeLabel="关闭批量与账号工具"
      className="tools-menu"
      testId="batch-menu-panel"
      onClose={() => setShowTools(false)}
    >
      <div className="batch-section">
        <div className="tools-section-label">WORKFLOW</div>
        <div className="batch-hero-grid">
          <TactileButton
            customLayout
            type="button"
            className="batch-hero-card"
            onClick={() => {
              setShowTools(false);
              setShowNeteaseModal(true);
            }}
          >
            <span className="batch-hero-head">
              <span className="batch-hero-title">
                <ListMusic size={14} strokeWidth={2} aria-hidden="true" />
                <span>导入网易云歌单</span>
              </span>
              <span className="mono tools-tag">NETEASE</span>
            </span>
            <span className="batch-hero-desc">拉取曲目 · 新建或追加项目</span>
          </TactileButton>

          <TactileButton
            customLayout
            type="button"
            className="batch-hero-card is-accent"
            data-testid="batch-ai-prepare-btn"
            title="自动寻片排雷 + 高清下载 + 歌词对齐 + 副歌高潮初剪"
            disabled={busy}
            onClick={() => void aiPrepareAll()}
          >
            <span className="batch-hero-head">
              <span className="batch-hero-title">
                <Sparkles size={14} strokeWidth={2} aria-hidden="true" />
                <span>AI 一键智能备料</span>
              </span>
              <span className={`mono tools-tag${counts.total > 0 && counts.needsPrepare === 0 ? ' is-ready' : counts.needsPrepare > 0 ? ' is-pending' : ''}`}>
                {counts.total === 0 ? 'AI' : counts.needsPrepare > 0 ? `待 ${counts.needsPrepare}` : '就绪'}
              </span>
            </span>
            <span className="batch-hero-desc">寻片 · 下载 · 歌词 · 高潮初剪</span>
          </TactileButton>
        </div>
      </div>

      <div className="batch-section">
        <div className="tools-section-label">PIPELINE</div>
        <div className="batch-steps-grid">
          <TactileButton
            customLayout
            type="button"
            className="batch-step-card"
            data-testid="batch-scout-all-btn"
            title="全单增量寻找 MV 链接（只选片不下载，可在中间监视器逐首预览确认后再下载）"
            disabled={busy || counts.total === 0}
            onClick={() => void scoutAllCandidates(false)}
          >
            <span className="batch-step-top">
              <span className="mono batch-step-num">01</span>
              <Radar size={12} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="batch-step-name">寻找素材</span>
            <span className={`mono batch-step-meta${scoutStep.ready ? ' is-ready' : counts.missingSourceUrl > 0 ? ' is-pending' : ''}`}>
              {scoutStep.text}
            </span>
          </TactileButton>

          <TactileButton
            customLayout
            type="button"
            className="batch-step-card"
            title="批量下载歌单中所有待下载曲目的视频/音频素材"
            disabled={busy}
            onClick={() => downloadAll()}
          >
            <span className="batch-step-top">
              <span className="mono batch-step-num">02</span>
              <Download size={12} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="batch-step-name">下载素材</span>
            <span className={`mono batch-step-meta${mediaStep.ready ? ' is-ready' : counts.missingMedia > 0 ? ' is-pending' : ''}`}>
              {mediaStep.text}
            </span>
          </TactileButton>

          <TactileButton
            customLayout
            type="button"
            className="batch-step-card"
            title="对已下载素材统一执行 -14 LUFS 音频响度归一化"
            disabled={busy}
            onClick={() => runPreprocess()}
          >
            <span className="batch-step-top">
              <span className="mono batch-step-num">03</span>
              <AudioWaveform size={12} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="batch-step-name">响度预处理</span>
            <span className={`mono batch-step-meta${normStep.ready ? ' is-ready' : counts.missingNorm > 0 ? ' is-pending' : ''}`}>
              {normStep.text}
            </span>
          </TactileButton>

          <TactileButton
            customLayout
            type="button"
            className="batch-step-card"
            title="批量拉取双语歌词、分析节拍与封面视觉配色"
            disabled={busy}
            onClick={() => analyzeAllVisuals()}
          >
            <span className="batch-step-top">
              <span className="mono batch-step-num">04</span>
              <Subtitles size={12} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="batch-step-name">歌词与分析</span>
            <span className={`mono batch-step-meta${analysisStep.ready ? ' is-ready' : counts.missingAnalysis > 0 ? ' is-pending' : ''}`}>
              {analysisStep.text}
            </span>
          </TactileButton>

          <TactileButton
            customLayout
            type="button"
            className="batch-step-card"
            title="综合 BPM、Camelot 调性与曲风情绪曲线生成整单排歌建议"
            disabled={busy || counts.total < 2}
            data-testid="batch-ai-order-btn"
            onClick={() => {
              setShowTools(false);
              onOpenOrderModal();
            }}
          >
            <span className="batch-step-top">
              <span className="mono batch-step-num">05</span>
              <ArrowUpDown size={12} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="batch-step-name">智能排歌</span>
            <span className="mono batch-step-meta">
              {counts.total >= 2 ? `${counts.total} 首` : '需 ≥2 首'}
            </span>
          </TactileButton>
        </div>
      </div>

      <div className="batch-section">
        <div className="tools-section-label">CONNECTIONS</div>
        <div className="batch-conn-grid" role="group" aria-label="账号与服务连接">
          <TactileButton
            customLayout
            type="button"
            className="batch-conn-key"
            aria-label="B站扫码登录"
            title={biliUser.logged_in ? 'B站已登录：点击管理或重新扫码' : 'B站未登录：点击扫码登录以获取高清 MV'}
            onClick={() => openBiliModal()}
          >
            <span className={biliUser.logged_in ? 'te-led green' : 'te-led amber'} aria-hidden="true" />
            <span className="mono">BILI</span>
          </TactileButton>

          <TactileButton
            customLayout
            type="button"
            className="batch-conn-key"
            aria-label="网易云音源设置"
            title={neteaseAudioCfg.netease_logged_in ? '网易云已连接：点击管理音源与登录态' : '网易云未配置：点击设置音源与账号'}
            onClick={() => openNeteaseAudioModal()}
          >
            <span className={neteaseAudioCfg.netease_logged_in ? 'te-led green' : 'te-led amber'} aria-hidden="true" />
            <span className="mono">NETEASE</span>
          </TactileButton>

          <TactileButton
            customLayout
            type="button"
            className="batch-conn-key"
            aria-label="导入 YouTube Cookies"
            title={cookiesReady ? 'YouTube Cookies 已导入：点击重新导入' : '未导入 YouTube Cookies：点击选择 cookies.txt'}
            disabled={busy || importingCookies}
            onClick={() => cookieInput.current?.click()}
          >
            <span className={cookiesReady ? 'te-led green' : 'te-led off'} aria-hidden="true" />
            <span className="mono">{importingCookies ? 'YT…' : 'YT'}</span>
          </TactileButton>

          <TactileButton
            customLayout
            type="button"
            className="batch-conn-key"
            data-testid="batch-open-agent-btn"
            aria-label="AI 寻片引擎设置"
            title={agentCfg.configured ? 'AI 寻片引擎已就绪：点击切换或调整配置' : 'AI 寻片引擎未配置：点击配置 CLI 或 API'}
            onClick={() => void openAgentModal()}
          >
            <span className={agentCfg.configured ? 'te-led green' : 'te-led amber'} aria-hidden="true" />
            <span className="mono">AI</span>
          </TactileButton>
        </div>

        <input
          hidden
          ref={cookieInput}
          type="file"
          accept=".txt,text/plain"
          aria-label="YouTube cookies.txt"
          onChange={async event => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            input.value = '';
            if (!file) return;
            setImportingCookies(true);
            setCookieMessage('');
            try {
              const result = await importYoutubeCookiesApi(file);
              setCookiesReady(result.configured);
              setCookieMessage('YouTube Cookies 已导入');
            } catch (error) {
              setCookieMessage(error instanceof Error ? error.message : '导入失败');
            } finally {
              setImportingCookies(false);
            }
          }}
        />
        {cookieMessage && <div className="tools-status-msg" role="status">{cookieMessage}</div>}
      </div>
    </WorkbenchDrawer>
  );
}
