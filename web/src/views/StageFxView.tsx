import { PanelLegend } from '../components/ui/PanelLegend';
import { IconKey } from '../components/ui/IconKey';
import { lazy, Suspense, type ReactNode } from 'react';
import { Bay } from '../components/ui/Bay';
import { SafeImage } from '../components/ui/SafeImage';
import { Segmented } from '../components/ui/Segmented';
import { Switch } from '../components/ui/Switch';
import { TactileButton } from '../components/ui/TactileButton';
import { useStudioStore } from '../state/useStudioStore';
import {
  TRANSITION_OPTIONS,
  VISUAL_EFFECT_OPTIONS,
  VISUAL_MODIFIER_OPTIONS,
  type ShadowBoostMode,
} from '../types/studio';
import { coverSrc } from '../utils/time';

const TrackCompositionPreview = lazy(() => import('../components/TrackCompositionPreview'));

export function StageFxView({ embedded = false, compact = false, children }: { embedded?: boolean; compact?: boolean; children?: ReactNode }) {
  const {
    activeIdx,
    activeSong,
    activeClip,
    activeClipIdx,
    activeClips,
    setClipVisualEffect,
    isSaving,
    updateActiveSongField,
    toggleVisualModifier,
    saveMeta,
    deleteSong,
  } = useStudioStore();

  if (!activeSong) return null;

  const clipScoped = activeClips.length > 1;
  const effect = clipScoped ? activeClip?.visual_effect ?? 'inherit' : activeSong.visual_effect || 'auto';
  const mods = (clipScoped ? activeClip?.visual_modifiers : undefined) ?? activeSong.visual_modifiers ?? [];
  const readyAssetCount = [
    activeSong.has_file,
    activeSong.has_normalized,
    activeSong.has_cover,
    activeSong.has_audio,
    activeSong.has_lyrics,
  ].filter(Boolean).length;
  const transitionStyle = activeSong.transition_style || 'inherit';
  const txActive = transitionStyle !== 'inherit';
  const visualActive = effect !== 'auto' && effect !== 'inherit';
  const transitionLabel = TRANSITION_OPTIONS.find(option => option.value === transitionStyle)?.label;
  const visualLabel = VISUAL_EFFECT_OPTIONS.find(option => option.value === effect)?.label;
  const modsActive = mods.length > 0;
  const hudActive =
    activeSong.lyrics_enabled === false || (activeSong.shadow_boost || 'auto') !== 'auto';

  const deleteTrack = (
    <IconKey
      icon="trash"
      label="删除此曲"
      variant="danger"
      size="xs"
      data-testid="meta-delete-btn"
      onClick={() => deleteSong(activeIdx)}
    />
  );
  const albumField = (
    <label className="field">
      <span className="field-label">ALBUM</span>
      <input
        type="text"
        className="te-input"
        data-testid="meta-album-input"
        value={activeSong.album || ''}
        onChange={(e) => updateActiveSongField('album', e.target.value)}
      />
    </label>
  );
  const metadata = (
    <div className="track-metadata">
      <div className="cover-row">
        <div className="cover-box">
          <SafeImage
            src={coverSrc(activeSong)}
            alt={activeSong.title}
            fallback={<span>1:1 COVER</span>}
          />
        </div>
        <div className="track-meta-primary">
          {(['title', 'artist'] as const).map(field => (
            <label className="field" key={field}>
              <span className="field-label">{field}</span>
              <input
                type="text"
                className="te-input"
                data-testid={`meta-${field}-input`}
                value={activeSong[field] || ''}
                onChange={(e) => updateActiveSongField(field, e.target.value)}
              />
            </label>
          ))}
          {compact && albumField}
        </div>
      </div>
      {!compact && albumField}

      <div className="field-grid-3">
        {(['start', 'end'] as const).map(field => (
          <label className="field" key={field}>
            <span className="field-label">{field}</span>
            <input
              type="text"
              className="te-input mono"
              data-testid={`meta-${field}-input`}
              value={activeSong[field] || (field === 'start' ? '0:00' : '0:30')}
              onChange={(e) => updateActiveSongField(field, e.target.value)}
            />
          </label>
        ))}
        <label className="field">
          <span className="field-label">INDEX</span>
          <input
            type="number"
            className="te-input mono"
            value={activeSong.display_index ?? ''}
            onChange={(e) => {
              const raw = e.target.value.trim();
              updateActiveSongField('display_index', raw ? Number(raw) : null);
            }}
            placeholder="AUTO"
          />
        </label>
      </div>
      <div className="track-netease-status">
        <span className="field-label">网易云 ID</span>
        <output data-testid="track-netease-status" aria-label="网易云绑定状态">
          {activeSong.netease_id ? `已绑定 · ${activeSong.netease_id}` : '未绑定'}
        </output>
      </div>
    </div>
  );

  return (
    <div className="deck-body">
      <div className="meta-grid stage-layout">
        {!embedded && <div className="meta-col">
          <Suspense fallback={<p>正在加载效果预览…</p>}><TrackCompositionPreview /></Suspense>
        </div>}
        <div className="meta-col">
          {compact && (
            <div className="track-details">
              <details className="panel-box track-details-drawer" open>
                <summary className="panel-head"><PanelLegend label="曲目资料" legend="Track Details" /></summary>
                <div className="panel-content">{metadata}</div>
              </details>
              <div className="track-details-actions">{deleteTrack}</div>
            </div>
          )}
          <Bay
            title={<PanelLegend label="画面与特效" legend="Stage & FX" />}
            flush
            right={
              <IconKey
                icon="save"
                label="保存修改"
                variant="accent"
                size="xs"
                disabled={isSaving}
                data-testid="meta-save-btn"
                onClick={() => saveMeta()}
              />
            }
          >
            <div className="fx-bank">
              <div className="fx-block fx-selectors">
                <label className={txActive ? 'fx-select-field active' : 'fx-select-field'}>
                  <span className="fx-block-head">
                    <span className="fx-block-title">TRANSITION</span>
                    <span className="te-tag">{txActive ? 'CUSTOM' : 'INHERIT'}</span>
                  </span>
                  <select
                    className="te-select"
                    data-testid="fx-transition-select"
                    aria-label="转场"
                    title={transitionLabel ?? '跟随全局默认转场'}
                    value={transitionStyle}
                    onChange={(e) => updateActiveSongField('transition_style', e.target.value)}
                  >
                    <option value="inherit">跟随全局</option>
                    {TRANSITION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </label>

                <label className={visualActive ? 'fx-select-field active' : 'fx-select-field'}>
                  <span className="fx-block-head">
                    <span className="fx-block-title">{clipScoped ? `CLIP ${activeClipIdx + 1} FX` : 'VISUAL STAGE'}</span>
                    <span className="te-tag">{effect === 'inherit' ? 'INHERIT' : visualActive ? 'CUSTOM' : 'AUTO'}</span>
                  </span>
                  <select
                    className="te-select"
                    data-testid="fx-visual-select"
                    aria-label="舞台效果"
                    title={visualLabel ?? '跟随曲目效果'}
                    value={effect}
                    onChange={(e) => setClipVisualEffect(e.target.value)}
                  >
                    {clipScoped && <option value="inherit">跟随曲目</option>}
                    {VISUAL_EFFECT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.value === 'auto' ? '自动' : opt.label}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className={modsActive ? 'fx-block active' : 'fx-block'}>
                <div className="fx-block-head">
                  <div className="fx-block-title">
                    <span>MODIFIERS</span>
                  </div>
                  <span className="te-tag">{mods.length} ACTIVE</span>
                </div>
                <div className="mod-grid">
                  {VISUAL_MODIFIER_OPTIONS.map((mod) => {
                    const on = mods.includes(mod.id);
                    return (
                      <TactileButton customLayout
                        key={mod.id}
                        type="button"
                        data-testid={`fx-mod-${mod.id}`}
                        title={`${on ? '关闭' : '开启'} ${mod.label} (${mod.code})`}
                        aria-pressed={on}
                        className={on ? 'mod-key on' : 'mod-key'}
                        onClick={() => toggleVisualModifier(mod.id)}
                      >
                        <span className="mod-key-lead">
                          <span className={on ? 'te-led accent' : 'te-led off'} aria-hidden="true" />
                          <span>{mod.label}</span>
                        </span>
                        <span className="mod-key-code">{mod.code}</span>
                      </TactileButton>
                    );
                  })}
                </div>
              </div>

              <div className={hudActive ? 'fx-block active' : 'fx-block'}>
                <div className="fx-block-head">
                  <div className="fx-block-title">
                    <span>SUBTITLES &amp; CONTRAST</span>
                  </div>
                  <span className="te-tag">STAGE HUD</span>
                </div>

                <div className="switch-row">
                  <span>显示双语歌词</span>
                  <Switch
                    checked={activeSong.lyrics_enabled !== false}
                    onChange={(next) => updateActiveSongField('lyrics_enabled', next)}
                    label="显示双语歌词"
                    testId="fx-lyrics-switch"
                  />
                </div>

                <div className="switch-row">
                  <span>文字底部压暗</span>
                  <Segmented<ShadowBoostMode>
                    value={activeSong.shadow_boost || 'auto'}
                    onChange={(v) => updateActiveSongField('shadow_boost', v)}
                    options={[
                      { value: 'auto', label: 'AUTO', testId: 'fx-shadow-auto' },
                      { value: 'normal', label: 'NORMAL', testId: 'fx-shadow-normal' },
                      { value: 'strong', label: 'STRONG', testId: 'fx-shadow-strong' },
                    ]}
                  />
                </div>
              </div>
            </div>
          </Bay>
          {!compact && <Bay title="TRACK DETAILS" right={deleteTrack}>{metadata}</Bay>}
          {children}

          <details className="panel-box asset-diagnostics">
            <summary className="panel-head">
              <span>素材检查</span>
              <span className="mono">{readyAssetCount}/5 READY</span>
            </summary>
            <div className="telemetry-list">
              <div className="telemetry-row">
                <span className={activeSong.has_file ? 'te-led green' : 'te-led off'} />
                <span>RAW MV</span>
                <span className="telemetry-path">{activeSong.file_path || 'MISSING'}</span>
              </div>
              <div className="telemetry-row">
                <span className={activeSong.has_normalized ? 'te-led green' : 'te-led off'} />
                <span>-14 LUFS</span>
                <span className="telemetry-path">{activeSong.normalized_path || 'PENDING'}</span>
              </div>
              <div className="telemetry-row">
                <span className={activeSong.has_cover ? 'te-led green' : 'te-led off'} />
                <span>1:1 COVER</span>
                <span className="telemetry-path">{activeSong.cover_path || 'MISSING'}</span>
              </div>
              <div className="telemetry-row">
                <span className={activeSong.has_audio ? 'te-led green' : 'te-led off'} />
                <span>AUDIO</span>
                <span className="telemetry-path">{activeSong.audio_path || 'NONE'}</span>
              </div>
              <div className="telemetry-row">
                <span className={activeSong.has_lyrics ? 'te-led green' : 'te-led off'} />
                <span>LYRICS</span>
                <span className="telemetry-path">{activeSong.lyrics_path || 'NONE'}</span>
              </div>
            </div>
          </details>
        </div>


      </div>
    </div>
  );
}
