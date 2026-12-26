import { useEffect, useState } from 'react';
import { Segmented } from '@andeus/ui';
import { Badge } from '../ui/Badge';
import { TactileButton } from '../ui/TactileButton';
import { useStudioStatus, useStudioStore } from '../../state/useStudioStore';
import type { AgentCliTool, AgentProviderMode, AgentStylePreference } from '../../types/studio';

const PROVIDER_PRESETS: Array<{ label: string; baseUrl: string; model: string; freeKeyUrl?: string }> = [
  {
    label: 'Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    freeKeyUrl: 'https://aistudio.google.com/apikey',
  },
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: 'Qwen-VL', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-vl-max' },
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'llava' },
];

const CLI_CARDS: Array<{
  id: Exclude<AgentCliTool, 'auto'>;
  name: string;
  sub: string;
  installHint: string;
}> = [
  {
    id: 'gemini',
    name: 'Gemini CLI',
    sub: 'Google 账号免费 / Gemini 订阅',
    installHint: 'npm i -g @google/gemini-cli && gemini',
  },
  {
    id: 'codex',
    name: 'Codex CLI',
    sub: 'ChatGPT Plus / Pro 订阅',
    installHint: 'npm i -g @openai/codex && codex login',
  },
  {
    id: 'claude',
    name: 'Claude Code',
    sub: 'Claude Pro / Max 订阅',
    installHint: 'npm i -g @anthropic-ai/claude-code && claude',
  },
];

export function AgentConfigModal() {
  const status = useStudioStatus();
  const {
    showAgentModal,
    setShowAgentModal,
    agentCfg,
    savingAgentCfg,
    saveAgentCfg,
    aiPrepareAll,
  } = useStudioStore();

  const [providerMode, setProviderMode] = useState<AgentProviderMode>('api');
  const [cliTool, setCliTool] = useState<AgentCliTool>('auto');
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1');
  const [apiKey, setApiKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [model, setModel] = useState('gpt-4o-mini');
  const [visionEnabled, setVisionEnabled] = useState(true);
  const [stylePref, setStylePref] = useState<AgentStylePreference>('official_first');
  const [overwriteMv, setOverwriteMv] = useState(false);
  const [overwriteClips, setOverwriteClips] = useState(false);

  useEffect(() => {
    if (!showAgentModal) return;
    const detectedAny = Boolean(
      agentCfg.cli_detected?.gemini || agentCfg.cli_detected?.codex || agentCfg.cli_detected?.claude,
    );
    const initialMode: AgentProviderMode =
      agentCfg.provider_mode === 'cli' || (!agentCfg.configured && detectedAny) ? 'cli' : 'api';
    setProviderMode(initialMode);
    setCliTool(agentCfg.cli_tool || 'auto');
    setBaseUrl(agentCfg.base_url || 'https://api.openai.com/v1');
    setModel(agentCfg.model || 'gpt-4o-mini');
    setVisionEnabled(agentCfg.vision_enabled !== false);
    setStylePref(agentCfg.style_preference || 'official_first');
    setApiKey('');
    setClearKey(false);
  }, [
    agentCfg.base_url,
    agentCfg.cli_detected,
    agentCfg.cli_tool,
    agentCfg.configured,
    agentCfg.model,
    agentCfg.provider_mode,
    agentCfg.style_preference,
    agentCfg.vision_enabled,
    showAgentModal,
  ]);

  if (!showAgentModal) return null;

  const busy = Boolean(status.is_downloading || status.is_rendering);
  const detected = agentCfg.cli_detected || {};
  const isGeminiEndpoint = baseUrl.includes('generativelanguage.googleapis.com');

  const buildPayload = () => ({
    provider_mode: providerMode,
    cli_tool: cliTool,
    base_url: baseUrl.trim() || undefined,
    api_key: apiKey.trim() || undefined,
    clear_api_key: clearKey,
    model: model.trim() || undefined,
    vision_enabled: visionEnabled,
    style_preference: stylePref,
  });

  const handleSave = async () => {
    const ok = await saveAgentCfg(buildPayload());
    if (ok) {
      setApiKey('');
      setClearKey(false);
    }
  };

  const statusText = agentCfg.configured
    ? agentCfg.provider_mode === 'cli'
      ? `订阅 CLI 已就绪 (${(agentCfg.resolved_cli || 'CLI').toUpperCase()})`
      : agentCfg.vision_enabled
        ? 'VLM 视觉寻片已就绪'
        : 'LLM 文本寻片已就绪'
    : '本地快照 + 规则模式';

  return (
    <div
      className="modal-mask"
      data-testid="modal-agent-config"
      onClick={(e) => {
        if (e.target === e.currentTarget) setShowAgentModal(false);
      }}
    >
      <div className="modal-box">
        <div className="modal-head">
          <div className="panel-head-group">
            <span className="modal-title">MV SCOUT AGENT</span>
            <Badge
              tone={agentCfg.configured ? 'green' : 'default'}
              led={agentCfg.configured ? 'green' : 'amber'}
              testId="agent-config-status"
            >
              {statusText}
            </Badge>
          </div>
          <TactileButton
            variant="ghost"
            size="xs"
            data-testid="agent-modal-close-btn"
            onClick={() => setShowAgentModal(false)}
          >
            ESC
          </TactileButton>
        </div>

        <div className="modal-body">
          <div className="andeus-tabs">
            <Segmented
              size="s"
              value={providerMode}
              onChange={(v) => setProviderMode(v as AgentProviderMode)}
              options={[
                { value: 'cli', label: <span data-testid="agent-tab-cli">订阅 CLI 免密钥 (Codex / Gemini / Claude)</span> },
                { value: 'api', label: <span data-testid="agent-tab-api">API 接口 (BYOK / 本地 Ollama)</span> },
              ]}
            />
          </div>

          {providerMode === 'cli' ? (
            <>
              <div className="field">
                <label className="field-label">LOCAL SUBSCRIPTION CLI（复用本机已登录的个人订阅额度，无需充值 API）</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {CLI_CARDS.map((card) => {
                    const ready = Boolean(detected[card.id]);
                    const selected = cliTool === card.id;
                    return (
                      <div
                        key={card.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 6,
                          border: '1px solid var(--line, rgba(128,128,128,0.28))',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 600, fontSize: 12 }}>
                            <span className={ready ? 'te-led green' : 'te-led off'} />
                            <span>{card.name}</span>
                            <span className="mono" style={{ fontWeight: 400, opacity: 0.72, fontSize: 11 }}>
                              {card.sub}
                            </span>
                          </div>
                          <div className="mono" style={{ fontSize: 11, opacity: 0.72 }}>
                            {ready ? '本机已检测到可执行程序 ✓' : `终端首次安装登录: ${card.installHint}`}
                          </div>
                        </div>
                        <TactileButton
                          size="xs"
                          type="button"
                          active={selected}
                          onClick={() => setCliTool(selected ? 'auto' : card.id)}
                        >
                          {selected ? '已指定' : '选用'}
                        </TactileButton>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="field">
                <label className="field-label">CLI SELECTION STRATEGY</label>
                <select
                  className="te-select mono"
                  data-testid="agent-cli-select"
                  value={cliTool}
                  onChange={(e) => setCliTool(e.target.value as AgentCliTool)}
                >
                  <option value="auto">AUTO（自动选用本机已安装的 CLI：Gemini → Codex → Claude）</option>
                  <option value="gemini">固定使用 Gemini CLI (gemini -p)</option>
                  <option value="codex">固定使用 OpenAI Codex CLI (codex exec)</option>
                  <option value="claude">固定使用 Claude Code CLI (claude -p)</option>
                </select>
              </div>
            </>
          ) : (
            <>
              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <label className="field-label" style={{ marginBottom: 0 }}>PROVIDER PRESET（一键填充端点）</label>
                  {isGeminiEndpoint ? (
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mono"
                      style={{ fontSize: 11, color: 'var(--accent, #e05324)', textDecoration: 'underline' }}
                    >
                      免费领取 Google AI Studio Key ↗
                    </a>
                  ) : null}
                </div>
                <div className="empty-card-actions" style={{ justifyContent: 'flex-start', flexWrap: 'wrap', marginTop: 6 }}>
                  {PROVIDER_PRESETS.map((preset) => (
                    <TactileButton
                      key={preset.label}
                      size="xs"
                      type="button"
                      onClick={() => {
                        setBaseUrl(preset.baseUrl);
                        setModel(preset.model);
                      }}
                    >
                      {preset.label}
                    </TactileButton>
                  ))}
                </div>
              </div>

              <div className="field-grid-2">
                <div className="field">
                  <label className="field-label">BASE URL</label>
                  <input
                    type="text"
                    className="te-input mono"
                    data-testid="agent-base-url-input"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="https://api.openai.com/v1"
                  />
                </div>
                <div className="field">
                  <label className="field-label">MODEL</label>
                  <input
                    type="text"
                    className="te-input mono"
                    data-testid="agent-model-input"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="gemini-2.5-flash / gpt-4o-mini"
                  />
                </div>
              </div>

              <div className="field">
                <label className="field-label">
                  API KEY {agentCfg.api_key_masked ? `(${agentCfg.api_key_masked})` : '（本地 Ollama 可留空）'}
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="password"
                    className="te-input mono"
                    style={{ flex: 1 }}
                    data-testid="agent-api-key-input"
                    value={apiKey}
                    onChange={(e) => {
                      setApiKey(e.target.value);
                      if (e.target.value) setClearKey(false);
                    }}
                    placeholder={clearKey ? '保存后将清空已存密钥' : '留空保持当前密钥（仅保存在本机 config 目录）'}
                  />
                  {agentCfg.api_key_masked ? (
                    <TactileButton
                      size="xs"
                      type="button"
                      active={clearKey}
                      onClick={() => {
                        setClearKey((v) => !v);
                        setApiKey('');
                      }}
                    >
                      清空密钥
                    </TactileButton>
                  ) : null}
                </div>
              </div>
            </>
          )}

          <div className="field-grid-2">
            <div className="field">
              <label className="field-label">SCOUT PREFERENCE</label>
              <select
                className="te-select mono"
                data-testid="agent-style-pref"
                value={stylePref}
                onChange={(e) => setStylePref(e.target.value as AgentStylePreference)}
              >
                <option value="official_first">优先官方实拍 / 动画 MV</option>
                <option value="allow_live">允许官方高清现场 (Live)</option>
                <option value="allow_amv">允许高水准混剪 (AMV / MAD)</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label">DIRECTOR CONTACT SHEET</label>
              <select
                className="te-select mono"
                data-testid="agent-vision-select"
                value={visionEnabled ? 'on' : 'off'}
                onChange={(e) => setVisionEnabled(e.target.value === 'on')}
              >
                <option value="on">开启单图多候选三帧快照视觉总览</option>
                <option value="off">仅使用元数据文本与本地快照动态度</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label className="field-label">AUTO-PREP BATCH OPTIONS（一键智能备料策略）</label>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={overwriteMv}
                  onChange={(e) => setOverwriteMv(e.target.checked)}
                />
                <span>重新寻片并覆盖已绑定的 MV</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={overwriteClips}
                  onChange={(e) => setOverwriteClips(e.target.checked)}
                />
                <span>覆盖已手动调整过的片段入出点</span>
              </label>
            </div>
          </div>
        </div>

        <div className="modal-foot">
          <TactileButton
            variant="ghost"
            onClick={() => setShowAgentModal(false)}
          >
            关闭
          </TactileButton>
          <TactileButton
            disabled={busy || savingAgentCfg}
            onClick={async () => {
              const ok = await saveAgentCfg(buildPayload());
              if (ok) {
                void aiPrepareAll('1080', overwriteMv, overwriteClips);
              }
            }}
          >
            保存并启动全单备料
          </TactileButton>
          <TactileButton
            variant="accent"
            data-testid="agent-save-btn"
            disabled={savingAgentCfg}
            onClick={() => void handleSave()}
          >
            {savingAgentCfg ? '保存中...' : '保存配置'}
          </TactileButton>
        </div>
      </div>
    </div>
  );
}
