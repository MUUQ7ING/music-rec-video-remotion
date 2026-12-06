import { IconKey } from './ui/IconKey';
import { TactileButton } from './ui/TactileButton';
import { useEffect, useRef, useState } from 'react';
import { fetchYoutubeCookiesApi, importYoutubeCookiesApi } from '../api/client';
import { useStudioStatus, useStudioStore } from '../state/useStudioStore';

export function BatchTools() {
  const { showTools, setShowTools, biliUser, neteaseAudioCfg } = useStudioStore();
  const authReady = biliUser.logged_in && neteaseAudioCfg.netease_logged_in;

  return (
    <div className="tools-wrap workbench-batch">
      <IconKey
        icon="grid"
        className="task-key"
        label="Batch tools"
        active={showTools}
        aria-expanded={showTools}
        aria-controls="workbench-batch-tools"
        led={authReady ? 'green' : 'amber'}
        data-testid="batch-menu-btn"
        onClick={() => setShowTools(prev => !prev)}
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
    setShowNeteaseModal,
    openBiliModal,
    openNeteaseAudioModal,
    downloadAll,
    runPreprocess,
    analyzeAllVisuals,
  } = useStudioStore();

  const panel = useRef<HTMLDivElement>(null);
  const cookieInput = useRef<HTMLInputElement>(null);
  const [cookiesReady, setCookiesReady] = useState(false);
  const [importingCookies, setImportingCookies] = useState(false);
  const [cookieMessage, setCookieMessage] = useState('');

  useEffect(() => {
    if (!showTools) return;
    const menu = panel.current;
    if (menu && !menu.matches(':popover-open')) menu.showPopover();
    let active = true;
    fetchYoutubeCookiesApi().then(data => {
      if (active) setCookiesReady(data.configured);
    }).catch(() => {});
    return () => { active = false; };
  }, [showTools]);

  if (!showTools) return null;

  const busy = Boolean(status.is_downloading || status.is_rendering);

  return (
    <div ref={panel} id="workbench-batch-tools" className="tools-menu" popover="manual" data-testid="batch-menu-panel" role="region" aria-label="Batch tools">
      <div className="tools-section-label">IMPORT &amp; AUTH</div>
      <TactileButton customLayout
        type="button"
        className="tools-item"
        onClick={() => {
          setShowTools(false);
          setShowNeteaseModal(true);
        }}
      >
        <span>导入网易云歌单</span>
        <span className="mono">NETEASE</span>
      </TactileButton>
      <TactileButton customLayout
        type="button"
        className="tools-item"
        onClick={() => openBiliModal()}
      >
        <span>B站扫码登录</span>
        <span className={biliUser.logged_in ? 'te-led green' : 'te-led amber'} />
      </TactileButton>
      <TactileButton customLayout
        type="button"
        className="tools-item"
        onClick={() => openNeteaseAudioModal()}
      >
        <span>网易云音源设置</span>
        <span className={neteaseAudioCfg.netease_logged_in ? 'te-led green' : 'te-led amber'} />
      </TactileButton>

      <TactileButton customLayout type="button" className="tools-item" disabled={busy || importingCookies} onClick={() => cookieInput.current?.click()}>
        <span>{importingCookies ? 'Importing…' : 'YouTube Cookies'}</span>
        <span className={cookiesReady ? 'te-led green' : 'te-led off'} aria-label={cookiesReady ? 'Imported' : 'Not imported'} />
      </TactileButton>
      <input hidden ref={cookieInput} type="file" accept=".txt,text/plain" aria-label="YouTube cookies.txt" onChange={async event => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        setImportingCookies(true);
        setCookieMessage('');
        try {
          const result = await importYoutubeCookiesApi(file);
          setCookiesReady(result.configured);
          setCookieMessage('Cookies imported');
        } catch (error) {
          setCookieMessage(error instanceof Error ? error.message : 'Import failed');
        } finally {
          setImportingCookies(false);
        }
      }} />
      {cookieMessage && <div className="tools-section-label" role="status">{cookieMessage}</div>}

      <div className="tools-sep" />
      <div className="tools-section-label">BATCH PIPELINE</div>
      <TactileButton customLayout
        type="button"
        className="tools-item"
        disabled={busy}
        onClick={() => downloadAll()}
      >
        <span>Download All Tracks</span>
        <span className="mono">MV</span>
      </TactileButton>
      <TactileButton customLayout
        type="button"
        className="tools-item"
        disabled={busy}
        onClick={() => runPreprocess()}
      >
        <span>Preprocess (-14 LUFS)</span>
        <span className="mono">NORM</span>
      </TactileButton>
      <TactileButton customLayout
        type="button"
        className="tools-item"
        disabled={busy}
        onClick={() => analyzeAllVisuals()}
      >
        <span>Analyze &amp; Lyrics</span>
        <span className="mono">LRC</span>
      </TactileButton>

    </div>
  );
}
