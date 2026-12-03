import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Segmented } from '@andeus/ui';
import {
  fetchNeteaseAuthStatusApi,
  generateNeteaseQrApi,
  logoutNeteaseApi,
  pollNeteaseQrApi,
} from '../../api/client';
import { Badge } from '../ui/Badge';
import { TactileButton } from '../ui/TactileButton';
import { useStudioStore } from '../../state/useStudioStore';
import type { NeteaseAuthStatus } from '../../types/studio';
import { buildQrSvgData } from '../../utils/qr';

const EMPTY_USER: NeteaseAuthStatus = {
  logged_in: false,
  nickname: '',
  user_id: 0,
  vip_type: 0,
  vip_label: '',
};

export function NeteaseAudioModal() {
  const {
    showNeteaseAudioModal,
    setShowNeteaseAudioModal,
    neteaseAudioCfg,
    savingNeteaseAudioCfg,
    saveNeteaseAudioCfg,
    refreshNeteaseAudioCfg,
    downloadNeteaseAudioBatch,
  } = useStudioStore();

  const [tab, setTab] = useState<'account' | 'lx'>('account');
  const [apiUrl, setApiUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [quality, setQuality] = useState('flac');
  const [priority, setPriority] = useState<'netease_first' | 'lx_first'>('netease_first');
  const [scriptText, setScriptText] = useState('');

  const [user, setUser] = useState<NeteaseAuthStatus>(EMPTY_USER);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrUrl, setQrUrl] = useState('');
  const [qrMessage, setQrMessage] = useState('请使用网易云音乐 App 扫码登录');
  const pollTimerRef = useRef<number | null>(null);
  const epochRef = useRef(0);

  const stopPoll = useCallback(() => {
    epochRef.current += 1;
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const startQrFlow = useCallback(async () => {
    stopPoll();
    const epoch = epochRef.current;
    setQrLoading(true);
    setQrUrl('');
    setQrMessage('正在生成网易云二维码...');
    try {
      const data = await generateNeteaseQrApi();
      if (epochRef.current !== epoch) return;
      setQrUrl(data.qr_url);
      setQrMessage('请使用网易云音乐 App 扫码');
      const checkLogin = async () => {
        pollTimerRef.current = null;
        if (epochRef.current !== epoch) return;
        try {
          const poll = await pollNeteaseQrApi(data.unikey);
          if (epochRef.current !== epoch) return;
          setQrMessage(poll.message);
          if (poll.status === 'success') {
            stopPoll();
            if (poll.user) setUser(poll.user);
            await refreshNeteaseAudioCfg();
            return;
          } else if (poll.status === 'expired' || poll.status === 'error') {
            stopPoll();
            return;
          }
        } catch (error) {
          if (epochRef.current !== epoch) return;
          setQrMessage(error instanceof Error ? error.message : '暂时无法查询网易云扫码状态，正在重试');
        }
        if (epochRef.current === epoch) pollTimerRef.current = window.setTimeout(checkLogin, 2000);
      };
      pollTimerRef.current = window.setTimeout(checkLogin, 2000);
    } catch (err) {
      if (epochRef.current === epoch) {
        setQrMessage(err instanceof Error ? err.message : '生成二维码失败');
      }
    } finally {
      if (epochRef.current === epoch) {
        setQrLoading(false);
      }
    }
  }, [refreshNeteaseAudioCfg, stopPoll]);

  useEffect(() => {
    if (!showNeteaseAudioModal) {
      setUser(EMPTY_USER);
      stopPoll();
      return;
    }
    setApiUrl(neteaseAudioCfg.api_url || '');
    setQuality(neteaseAudioCfg.default_quality || 'flac');
    setPriority(neteaseAudioCfg.source_priority === 'lx_first' ? 'lx_first' : 'netease_first');
    setApiKey('');
    setScriptText('');
  }, [
    neteaseAudioCfg.api_url,
    neteaseAudioCfg.default_quality,
    neteaseAudioCfg.source_priority,
    showNeteaseAudioModal,
    stopPoll,
  ]);

  useEffect(() => {
    if (!showNeteaseAudioModal || tab !== 'account') {
      stopPoll();
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const status = await fetchNeteaseAuthStatusApi();
        if (cancelled) return;
        setUser(status);
        if (!status.logged_in) {
          void startQrFlow();
        }
      } catch {
        if (!cancelled) {
          setUser(EMPTY_USER);
          void startQrFlow();
        }
      }
    })();
    return () => {
      cancelled = true;
      stopPoll();
    };
  }, [showNeteaseAudioModal, tab, startQrFlow, stopPoll]);

  const qrSvg = useMemo(
    () => (qrUrl ? buildQrSvgData(qrUrl, 1) : null),
    [qrUrl],
  );

  if (!showNeteaseAudioModal) return null;

  const qualityList =
    neteaseAudioCfg.qualities && neteaseAudioCfg.qualities.length > 0
      ? neteaseAudioCfg.qualities
      : ['master', 'atmos', 'hires', 'flac24bit', 'flac', '320k', '128k'];

  const handleLogout = async () => {
    try {
      await logoutNeteaseApi();
      setUser(EMPTY_USER);
      await refreshNeteaseAudioCfg();
      void startQrFlow();
    } catch {
    }
  };

  const handleFileImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const ok = await saveNeteaseAudioCfg({
      script_text: text,
      default_quality: quality,
      source_priority: priority,
    });
    if (ok) {
      setScriptText('');
    }
    e.target.value = '';
  };

  const handleSave = async () => {
    const ok = await saveNeteaseAudioCfg({
      api_url: apiUrl.trim() || undefined,
      api_key: apiKey.trim() || undefined,
      default_quality: quality,
      source_priority: priority,
      script_text: scriptText.trim() || undefined,
    });
    if (ok) {
      setApiKey('');
      setScriptText('');
    }
  };

  return (
    <div
      className="modal-mask"
      data-testid="modal-netease-audio"
      onClick={(e) => {
        if (e.target === e.currentTarget) setShowNeteaseAudioModal(false);
      }}
    >
      <div className="modal-box">
        <div className="modal-head">
          <div className="panel-head-group">
            <span className="modal-title">NETEASE AUDIO SOURCE</span>
            <Badge
              tone={user.logged_in ? 'green' : 'default'}
              led={user.logged_in ? 'green' : 'amber'}
              testId="netease-audio-source-status"
            >
              {user.logged_in ? '网易云已登录' : neteaseAudioCfg.lx_configured ? '仅配置 LX' : '网易云未登录'}
            </Badge>
          </div>
          <TactileButton
            variant="ghost"
            size="xs"
            data-testid="modal-close-btn"
            onClick={() => setShowNeteaseAudioModal(false)}
          >
            ESC
          </TactileButton>
        </div>

        <div className="modal-body">
          <div className="andeus-tabs">
            <Segmented
              size="s"
              value={tab}
              onChange={(v) => setTab(v as 'account' | 'lx')}
              options={[
                { value: 'account', label: <span data-testid="netease-tab-account">网易云扫码</span> },
                { value: 'lx', label: <span data-testid="netease-tab-lx">LX 自定义音源</span> },
              ]}
            />
          </div>

          {tab === 'account' ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, textAlign: 'center' }}>
              {user.logged_in ? (
                <>
                  <div className="te-badge green" data-testid="netease-auth-connected">
                    <span className="te-led green" />
                    <span>CONNECTED · {user.nickname}</span>
                  </div>
                  {user.vip_label ? (
                    <div className="mono">{user.vip_label}</div>
                  ) : (
                    <div className="mono">普通账号（VIP 曲目仅试听时将自动回退 LX 音源）</div>
                  )}
                  <TactileButton variant="danger" data-testid="netease-logout-btn" onClick={handleLogout}>
                    退出网易云账号
                  </TactileButton>
                </>
              ) : (
                <>
                  <div className="qr-frame" data-testid="netease-qr-frame">
                    {qrLoading ? (
                      <span className="mono">LOADING...</span>
                    ) : qrSvg ? (
                      <svg
                        viewBox={`0 0 ${qrSvg.viewBoxSize} ${qrSvg.viewBoxSize}`}
                        shapeRendering="crispEdges"
                        aria-label="NetEase Cloud Music Login QR Code"
                      >
                        <rect
                          width={qrSvg.viewBoxSize}
                          height={qrSvg.viewBoxSize}
                          fill="#ffffff"
                        />
                        <path d={qrSvg.pathD} fill="#141413" />
                      </svg>
                    ) : (
                      <span className="mono">NO QR</span>
                    )}
                  </div>
                  <div className="mono" data-testid="netease-qr-message">{qrMessage}</div>
                  <TactileButton data-testid="netease-qr-refresh" onClick={() => void startQrFlow()}>
                    刷新二维码
                  </TactileButton>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="field">
                <label className="field-label">IMPORT LX SCRIPT (.JS / .JSON)</label>
                <input
                  type="file"
                  accept=".js,.json,.txt"
                  className="te-file"
                  onChange={handleFileImport}
                />
              </div>

              <div className="field-grid-2">
                <div className="field">
                  <label className="field-label">API URL</label>
                  <input
                    type="text"
                    className="te-input mono"
                    value={apiUrl}
                    onChange={(e) => setApiUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
                <div className="field">
                  <label className="field-label">
                    API KEY {neteaseAudioCfg.api_key_masked ? `(${neteaseAudioCfg.api_key_masked})` : ''}
                  </label>
                  <input
                    type="password"
                    className="te-input mono"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="留空保持原密钥"
                  />
                </div>
              </div>

              <div className="field">
                <label className="field-label">PASTE LX SCRIPT TEXT (OPTIONAL)</label>
                <textarea
                  rows={3}
                  className="te-textarea mono"
                  value={scriptText}
                  onChange={(e) => setScriptText(e.target.value)}
                  placeholder="粘贴音源脚本内容..."
                />
              </div>
            </>
          )}

          <div className="field-grid-2">
            <div className="field">
              <label className="field-label">DEFAULT QUALITY</label>
              <select
                className="te-select mono"
                value={quality}
                onChange={(e) => setQuality(e.target.value)}
              >
                {qualityList.map((q) => (
                  <option key={q} value={q}>
                    {q.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field-label">SOURCE PRIORITY</label>
              <select
                className="te-select mono"
                data-testid="netease-source-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'netease_first' | 'lx_first')}
              >
                <option value="netease_first">优先网易云账号（失败回退 LX）</option>
                <option value="lx_first">优先 LX 音源（失败回退网易云）</option>
              </select>
            </div>
          </div>

          <div className="empty-card-actions">
            <TactileButton
              size="sm"
              disabled={!neteaseAudioCfg.configured}
              onClick={() => downloadNeteaseAudioBatch('audio', quality, true)}
            >
              补齐缺失无损音频
            </TactileButton>
            <TactileButton
              size="sm"
              disabled={!neteaseAudioCfg.configured}
              onClick={() => downloadNeteaseAudioBatch('video', quality, true)}
            >
              补齐缺失封面音频视频
            </TactileButton>
          </div>
        </div>

        <div className="modal-foot">
          <TactileButton
            variant="ghost"
            onClick={() => setShowNeteaseAudioModal(false)}
          >
            关闭
          </TactileButton>
          <TactileButton
            variant="accent"
            disabled={savingNeteaseAudioCfg}
            onClick={() => handleSave()}
          >
            {savingNeteaseAudioCfg ? '保存中...' : '保存音源配置'}
          </TactileButton>
        </div>
      </div>
    </div>
  );
}
