import { PresetEncoder } from '../components/ui/PresetEncoder';
import { FxMenuReadout } from '../components/ui/FxMenuReadout';
import type { StagePresetDraft } from '../state/useStagePresetDraft';
import { stageSelection, type FxPreset } from '../state/fxPreset';
import { TrackDeleteKey, TrackDetailsFields } from '../components/TrackDetailsFields';
import { PanelLegend } from '../components/ui/PanelLegend';
import { IconKey } from '../components/ui/IconKey';
import { lazy, Suspense, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { useWheelSteps } from '../components/ui/useWheelSteps';
import { editingRatio } from '../components/workstation3d/coordinates';
import { Bay } from '../components/ui/Bay';
import { Segmented } from '../components/ui/Segmented';
import { Switch } from '../components/ui/Switch';
import { TactileButton } from '../components/ui/TactileButton';
import { useStudioStore } from '../state/useStudioStore';
import {
  TRANSITION_OPTIONS,
  VISUAL_EFFECT_OPTIONS,
  VISUAL_MODIFIER_OPTIONS,
  type ShadowBoostMode,
  type VisualModifierId,
} from '../types/studio';

const TrackCompositionPreview = lazy(() => import('../components/TrackCompositionPreview'));
const modifierWindowSize = 4;
const lastModifierStart = VISUAL_MODIFIER_OPTIONS.length - modifierWindowSize;

export function StageFxView({ embedded = false, compact = false, children, draft, onDraftChange, onPointerApply, onModifierApply, fxDraft, onFxDraftChange }: {
  embedded?: boolean; compact?: boolean; children?: ReactNode;
  draft: StagePresetDraft | null; onDraftChange: (draft: StagePresetDraft | null) => void;
  onPointerApply?: () => void;
  onModifierApply?: () => void;
  fxDraft?: FxPreset | null;
  onFxDraftChange?: (preset: FxPreset) => void;
}) {
  const {
    activeSong,
    activeClip,
    activeClipIdx,
    activeClips,
    setClipVisualEffect,
    isSaving,
    updateActiveSongField,
    toggleVisualModifier,
    saveMeta,
  } = useStudioStore();

  const modifierRail = useRef<HTMLDivElement>(null);
  const faderTrack = useRef<HTMLDivElement>(null);
  const [modifierStart, setModifierStart] = useState(0);
  const moveModifierFader = (event: PointerEvent<HTMLInputElement>) => {
    const track = faderTrack.current;
    if (track) setModifierStart(Math.round(editingRatio(track, event, 'x') * lastModifierStart));
  };
  const moveModifiers = (step: number) => {
    setModifierStart(current => Math.max(0, Math.min(lastModifierStart, current + step)));
  };
  const modifierRange = `${String(modifierStart + 1).padStart(2, '0')}–${String(modifierStart + modifierWindowSize).padStart(2, '0')} / ${VISUAL_MODIFIER_OPTIONS.length}`;
  useWheelSteps(modifierRail, Boolean(activeSong), moveModifiers, activeSong?.title);

  if (!activeSong) return null;

  const clipScoped = activeClips.length > 1;
  const storedEffect = clipScoped ? activeClip?.visual_effect ?? 'inherit' : activeSong.visual_effect;
  const selection = fxDraft ?? stageSelection(storedEffect === 'inherit' ? activeSong.visual_effect : storedEffect,
    (clipScoped ? activeClip?.visual_modifiers : undefined) ?? activeSong.visual_modifiers);
  const effect = !fxDraft && storedEffect === 'inherit' ? 'inherit' : selection.visual_effect;
  const mods = selection.visual_modifiers;
  const selectModifier = (id: VisualModifierId, source: 'pointer' | 'keyboard') => {
    if (fxDraft && onFxDraftChange) {
      onFxDraftChange({
        ...fxDraft,
        visual_modifiers: mods.includes(id) ? mods.filter(mod => mod !== id) : [...mods, id],
      });
    } else void toggleVisualModifier(id);
    onModifierApply?.();
    if (source === 'pointer') onPointerApply?.();
  };
  const readyAssetCount = [
    activeSong.has_file,
    activeSong.has_normalized,
    activeSong.has_cover,
    activeSong.has_audio,
    activeSong.has_lyrics,
  ].filter(Boolean).length;
  const transitionStyle = activeSong.transition_style || 'inherit';
  const txActive = transitionStyle !== 'inherit';
  const visualActive = effect !== 'mv' && effect !== 'inherit';
  const modsActive = mods.length > 0;
  const hudActive =
    activeSong.lyrics_enabled === false || (activeSong.shadow_boost || 'auto') !== 'auto';


  return (
    <div className="deck-body">
      <div className="meta-grid stage-layout">
        {!embedded && <div className="meta-col">
          <Suspense fallback={<p>正在加载效果预览…</p>}><TrackCompositionPreview /></Suspense>
        </div>}
        <div className="meta-col panel-stack">
          {compact && (
            <div className="track-details">
              <details className="panel-box track-details-drawer" open>
                <summary className="panel-head"><PanelLegend label="曲目资料" legend="Track Details" /></summary>
                <div className="panel-content"><TrackDetailsFields /></div>
              </details>
              <div className="track-details-actions"><TrackDeleteKey /></div>
            </div>
          )}
          <Bay
            title={<PanelLegend label="画面与特效" legend="Stage & FX" />}
            flush
            right={
              <IconKey
                icon="save"
                label="保存修改"
                size="xs"
                disabled={isSaving}
                data-testid="meta-save-btn"
                onClick={() => saveMeta()}
              />
            }
          >
            <div className="fx-bank">
              <div className="fx-block fx-selectors">
                <PresetEncoder
                  label="TRANSITION"
                  tone="blue"
                  status={txActive ? 'CUSTOM' : 'INHERIT'}
                  options={[{ value: 'inherit', label: '跟随全局' }, ...TRANSITION_OPTIONS]}
                  value={transitionStyle}
                  preview={draft?.kind === 'transition' ? draft.value : undefined}
                  testId="fx-transition-select"
                  onBrowse={value => onDraftChange(value === transitionStyle ? null : { kind: 'transition', value })}
                  onConfirm={(value, source) => {
                    updateActiveSongField('transition_style', value);
                    onDraftChange(null);
                    if (source === 'pointer') onPointerApply?.();
                  }}
                  onCancel={() => onDraftChange(null)}
                />
                <PresetEncoder
                  label={clipScoped ? `CLIP ${activeClipIdx + 1} FX` : 'VISUAL STAGE'}
                  tone="orange"
                  status={effect === 'inherit' ? 'INHERIT' : visualActive ? 'CUSTOM' : 'AUTO'}
                  options={clipScoped ? [{ value: 'inherit', label: '跟随曲目' }, ...VISUAL_EFFECT_OPTIONS] : VISUAL_EFFECT_OPTIONS}
                  value={effect}
                  preview={draft?.kind === 'visual' ? draft.value : undefined}
                  testId="fx-visual-select"
                  onBrowse={value => onDraftChange(value === effect ? null : { kind: 'visual', value })}
                  onConfirm={(value, source) => {
                    if (fxDraft && onFxDraftChange) {
                      onFxDraftChange({ ...fxDraft, visual_effect: value === 'inherit' ? stageSelection(activeSong.visual_effect).visual_effect : value });
                    } else setClipVisualEffect(value);
                    onDraftChange(null);
                    if (source === 'pointer') onPointerApply?.();
                  }}
                  onCancel={() => onDraftChange(null)}
                />
              </div>

              <div className={modsActive ? 'fx-block active' : 'fx-block'}>
                <div className="fx-block-head">
                  <div className="fx-block-title">
                    <span>MODIFIERS</span>
                  </div>
                  <span className="te-tag">{mods.length} ACTIVE</span>
                </div>
                <div className="fx-modifier-navigator">
                  <div className="fx-modifier-fader" style={{
                    '--fader-position': `${modifierStart / lastModifierStart * 100}%`,
                    '--fader-steps': lastModifierStart,
                  } as CSSProperties}>
                    <div className="fx-fader-track" ref={faderTrack} aria-hidden="true">
                      <span className="fx-fader-cap" />
                    </div>
                    <input type="range" min={0} max={lastModifierStart} step={1}
                      value={modifierStart} aria-label="浏览修饰器" aria-valuetext={modifierRange}
                      data-testid="fx-modifiers-fader" onChange={event => setModifierStart(event.currentTarget.valueAsNumber)}
                      onPointerDown={event => {
                        if (event.button !== 0) return;
                        event.preventDefault();
                        event.currentTarget.focus({ preventScroll: true });
                        event.currentTarget.setPointerCapture(event.pointerId);
                        moveModifierFader(event);
                      }}
                      onPointerMove={event => {
                        if (event.currentTarget.hasPointerCapture(event.pointerId)) moveModifierFader(event);
                      }}
                      onPointerUp={event => {
                        if (event.currentTarget.hasPointerCapture(event.pointerId)) moveModifierFader(event);
                      }} />
                  </div>
                  <FxMenuReadout
                    label="MODIFIERS"
                    readout={VISUAL_MODIFIER_OPTIONS[modifierStart].label}
                    index={modifierRange}
                    current={VISUAL_MODIFIER_OPTIONS[modifierStart].id}
                    testId="fx-modifiers-display"
                    displayClassName="fx-modifier-display"
                    multiple
                    options={VISUAL_MODIFIER_OPTIONS.map(mod => ({ value: mod.id, label: mod.label, checked: mods.includes(mod.id) }))}
                    onSelect={(id, source) => {
                      const index = VISUAL_MODIFIER_OPTIONS.findIndex(mod => mod.id === id);
                      setModifierStart(start => Math.min(index, Math.max(start, index - modifierWindowSize + 1)));
                      selectModifier(id, source);
                    }}
                  />
                </div>
                <div ref={modifierRail} className="mod-grid" data-testid="fx-modifiers-rail"
                  role="group" aria-label="修饰器 · 滚动浏览" tabIndex={0}
                  onKeyDown={event => {
                    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault();
                    if (event.target !== event.currentTarget) event.currentTarget.focus();
                    if (event.key === 'Home' || event.key === 'End') {
                      setModifierStart(event.key === 'Home' ? 0 : lastModifierStart);
                    } else moveModifiers(event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1);
                  }}>
                  {VISUAL_MODIFIER_OPTIONS.slice(modifierStart, modifierStart + modifierWindowSize).map((mod) => {
                    const on = mods.includes(mod.id);
                    return (
                      <TactileButton customLayout
                        key={mod.id}
                        type="button"
                        data-testid={`fx-mod-${mod.id}`}
                        title={`${on ? '关闭' : '开启'} ${mod.label} (${mod.code})`}
                        aria-pressed={on}
                        className={on ? 'mod-key on' : 'mod-key'}
                        onClick={event => selectModifier(mod.id, event.detail > 0 ? 'pointer' : 'keyboard')}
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
                  <span className="fx-control-label">BILINGUAL LYRICS</span>
                  <Switch
                    checked={activeSong.lyrics_enabled !== false}
                    onChange={(next) => updateActiveSongField('lyrics_enabled', next)}
                    label="Bilingual lyrics"
                    testId="fx-lyrics-switch"
                  />
                </div>

                <div className="switch-row">
                  <span className="fx-control-label">TEXT SHADOW</span>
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
          {!compact && <Bay title={<PanelLegend label="曲目资料" legend="Track Details" />} right=<TrackDeleteKey />><TrackDetailsFields /></Bay>}
          {children}

          <details className="panel-box asset-diagnostics">
            <summary className="panel-head">
              <PanelLegend label="素材检查" legend="Asset Check" />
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
