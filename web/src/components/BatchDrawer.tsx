import { IconKey } from './ui/IconKey';
import { TactileButton } from './ui/TactileButton';
import { WorkbenchDrawer } from './ui/WorkbenchDrawer';
import { useEffect, useRef, useState } from 'react';
import { fetchYoutubeCookiesApi, importYoutubeCookiesApi } from '../api/client';
import { useStudioStatus, useStudioStore } from '../state/useStudioStore';

export function BatchTools() {
  const { showTools, setShowTools, setShowLogs, biliUser, neteaseAudioCfg } = useStudioStore();
  const authReady = biliUser.logged_in && neteaseAudioCfg.netease_logged_in;

  return (
    <div className="tools-wrap workbench-batch">
      <IconKey
        icon="grid"
        className="task-key"
        label="批量导入与账号工具"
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
      <BatchDrawer />
    </div>
  );
}

function BatchDrawer() {
  const status = useStudioStatus();
  const {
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

  if (!showTools) return null;

  const busy = Boolean(status.is_downloading || status.is_rendering);

  return (
    <WorkbenchDrawer
      id="workbench-batch-tools"
      heading="BATCH & AUTH"
      ariaLabel="批量与账号工具"
      closeLabel="关闭批量与账号工具"
      className="tools-menu"
      testId="batch-menu-panel"
      onClose={() => setShowTools(false)}
    >
      <div className="batch-status-strip" aria-label="账号连接状态">
        <span className="batch-status-pill">
          <span className={biliUser.logged_in ? 'te-led green' : 'te-led amber'} aria-hidden="true" />
          <span>BILI</span>
        </span>
        <span className="batch-status-pill">
          <span className={neteaseAudioCfg.netease_logged_in ? 'te-led green' : 'te-led amber'} aria-hidden="true" />
          <span>NETEASE</span>
        </span>
        <span className="batch-status-pill">
          <span className={cookiesReady ? 'te-led green' : 'te-led off'} aria-hidden="true" />
          <span>YT</span>
        </span>
        <span className="batch-status-pill">
          <span className={agentCfg.configured ? 'te-led green' : 'te-led amber'} aria-hidden="true" />
          <span>AI</span>
        </span>
      </div>

      <div className="tools-columns">
        <div className="tools-col">
          <div className="tools-section-label">IMPORT &amp; AUTH</div>
          <TactileButton
            customLayout
            type="button"
            className="tools-item"
            onClick={() => {
              setShowTools(false);
              setShowNeteaseModal(true);
            }}
          >
            <span>导入网易云歌单</span>
            <span className="mono tools-tag">NETEASE</span>
          </TactileButton>
          <TactileButton
            customLayout
            type="button"
            className="tools-item"
            onClick={() => openBiliModal()}
          >
            <span>B站扫码登录</span>
            <span className={biliUser.logged_in ? 'te-led green' : 'te-led amber'} />
          </TactileButton>
          <TactileButton
            customLayout
            type="button"
            className="tools-item"
            onClick={() => openNeteaseAudioModal()}
          >
            <span>网易云音源设置</span>
            <span className={neteaseAudioCfg.netease_logged_in ? 'te-led green' : 'te-led amber'} />
          </TactileButton>
          <TactileButton
            customLayout
            type="button"
            className="tools-item"
            data-testid="batch-open-agent-btn"
            onClick={() => void openAgentModal()}
          >
            <span>AI 寻片引擎设置</span>
            <span className={agentCfg.configured ? 'te-led green' : 'te-led amber'} />
          </TactileButton>

          <TactileButton
            customLayout
            type="button"
            className="tools-item"
            disabled={busy || importingCookies}
            onClick={() => cookieInput.current?.click()}
          >
            <span>{importingCookies ? '正在导入 Cookies…' : '导入 YouTube Cookies'}</span>
            <span className={cookiesReady ? 'te-led green' : 'te-led off'} aria-label={cookiesReady ? '已导入' : '未导入'} />
          </TactileButton>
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

        <div className="tools-col">
          <div className="tools-section-label">BATCH PIPELINE</div>
          <TactileButton
            customLayout
            type="button"
            className="tools-item"
            data-testid="batch-ai-prepare-btn"
            title="自动寻片排雷 + 高清下载 + 歌词对齐 + 副歌高潮初剪"
            disabled={busy}
            onClick={() => void aiPrepareAll()}
          >
            <span>AI 一键智能备料</span>
            <span className="mono tools-tag">AI</span>
          </TactileButton>
          <TactileButton
            customLayout
            type="button"
            className="tools-item"
            disabled={busy}
            onClick={() => downloadAll()}
          >
            <span>批量下载全部曲目</span>
            <span className="mono tools-tag">MV</span>
          </TactileButton>
          <TactileButton
            customLayout
            type="button"
            className="tools-item"
            disabled={busy}
            onClick={() => runPreprocess()}
          >
            <span>音频响度预处理 (-14 LUFS)</span>
            <span className="mono tools-tag">NORM</span>
          </TactileButton>
          <TactileButton
            customLayout
            type="button"
            className="tools-item"
            disabled={busy}
            onClick={() => analyzeAllVisuals()}
          >
            <span>视觉分析与歌词拉取</span>
            <span className="mono tools-tag">LRC</span>
          </TactileButton>
        </div>
      </div>
    </WorkbenchDrawer>
  );
}
