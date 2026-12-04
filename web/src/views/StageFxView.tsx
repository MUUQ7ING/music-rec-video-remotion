import { useEditorSave } from '../state/editorSave';
import { PresetEncoder } from '../components/ui/PresetEncoder';
import { FxMenuReadout } from '../components/ui/FxMenuReadout';
import type { StagePresetController, StagePresetDraft } from '../state/useStagePresetDraft';
import { expandPlaylistSegments } from '../../../remotion/src/utils/segments';
import { stageSelection, type FxPreset } from '../state/fxPreset';
import { TrackDeleteKey, TrackDetailsFields } from '../components/TrackDetailsFields';
import { EntryCueControls } from '../components/OverlayControls';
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

export function StageFxView({ embedded = false, compact = false, children, draft, onDraftChange, onPointerApply, onModifierApply, fxDraft, onFxDraftChange, onSequencePreview }: {
  embedded?: boolean; compact?: boolean; children?: ReactNode;
  draft: StagePresetDraft | null; onDraftChange?: StagePresetController['onDraftChange'];
  onPointerApply?: () => void;
  onModifierApply?: () => void;
  onSequencePreview?: (frame: number) => void;
  fxDraft?: FxPreset | null;
  onFxDraftChange?: (preset: FxPreset) => void;
}) {
  const {
    activeSong,
    activeIdx,
    playlist,
    activeClip,
    activeClipIdx,
    activeClips,
    setClipVisualEffect,
    isSaving,
    updateActiveSongField,
    toggleVisualModifier,
  } = useStudioStore();

  const { save } = useEditorSave();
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
  const storedEffect = clipScoped
    ? activeClip?.visual_effect ?? 'inherit'
    : activeClip?.visual_effect ?? activeSong.visual_effect;
  const storedModifiers = activeClip?.visual_modifiers ?? activeSong.visual_modifiers;
  const selection = fxDraft ?? stageSelection(
    storedEffect === 'inherit' ? activeSong.visual_effect : storedEffect,
    storedModifiers,
  );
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
  const transitionStyle = activeSong.transition_style || 'inherit';
  const txActive = transitionStyle !== 'inherit';
  const pendingTransition = draft?.transition;
  const fps = playlist.fps || 60;
  const segments = expandPlaylistSegments(playlist, fps);
  const entryIndex = segments.findIndex(segment => segment.songIndex === activeIdx);
  const previous = segments[entryIndex - 1];
  const canPreviewTransition = entryIndex > 0 || Boolean(segments[entryIndex]?.lyricGlowFrames);
  const previewTransition = () => {
    const entryFrame = segments.slice(0, entryIndex).reduce(
      (frame, segment) => frame + segment.durationFrames - segment.transitionAfterFrames + segment.blackAfterFrames, 0,
    );
    const leadIn = previous ? Math.ceil(previous.overlayAfterFrames / 2 + fps / 3) : 0;
    onSequencePreview?.(Math.max(0, entryFrame - leadIn));
  };
  const applyTransition = (value: string) => {
    updateActiveSongField('transition_style', value);
    onDraftChange?.('transition');
  };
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
                onClick={() => void save()}
              />
            }
          >
            <div className="fx-bank">
              <div className="fx-block fx-selectors">
                <PresetEncoder
                  label={clipScoped ? `CLIP ${activeClipIdx + 1} FX` : 'VISUAL STAGE'}
                  tone="orange"
                  status={effect === 'inherit' ? 'INHERIT' : visualActive ? 'CUSTOM' : 'AUTO'}
                  options={clipScoped ? [{ value: 'inherit', label: '跟随曲目' }, ...VISUAL_EFFECT_OPTIONS] : VISUAL_EFFECT_OPTIONS}
                  value={effect}
                  preview={draft?.visual}
                  testId="fx-visual-select"
                  onBrowse={value => onDraftChange?.('visual', value === effect ? undefined : value)}
                  onConfirm={(value, source) => {
                    if (fxDraft && onFxDraftChange && !(clipScoped && value === 'inherit')) {
                      onFxDraftChange({ ...fxDraft, visual_effect: value === 'inherit' ? stageSelection(activeSong.visual_effect).visual_effect : value });
                    } else setClipVisualEffect(value);
                    onDraftChange?.('visual');
                    if (source === 'pointer') onPointerApply?.();
                  }}
                  onCancel={() => onDraftChange?.('visual')}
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
          <EntryCueControls
            onPreview={onSequencePreview}
            transitionSlot={
              <>
                <PresetEncoder
                  label="TRANSITION"
                  tone="blue"
                  status={txActive ? 'CUSTOM' : 'INHERIT'}
                  options={[{ value: 'inherit', label: '跟随全局' }, ...TRANSITION_OPTIONS]}
                  value={transitionStyle}
                  preview={draft?.transition}
                  testId="fx-transition-select"
                  onBrowse={value => onDraftChange?.('transition', value === transitionStyle ? undefined : value)}
                  onConfirm={(value, source) => {
                    applyTransition(value);
                    if (source === 'pointer') onPointerApply?.();
                  }}
                  onCancel={() => onDraftChange?.('transition')}
                />
                {canPreviewTransition && onSequencePreview && (
                  <TactileButton
                    size="xs"
                    disabled={pendingTransition !== undefined}
                    onClick={previewTransition}
                    title={pendingTransition === undefined ? undefined : '确认转场或保存后可定位'}
                  >
                    定位到入场转场
                  </TactileButton>
                )}
              </>
            }
          />
          {children}
        </div>


      </div>
    </div>
  );
}
