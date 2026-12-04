import { useEditorSave } from '../state/editorSave';
import { useCallback, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import {
  defaultVisualParams,
  visualParamControls,
  type VisualParamKey,
} from '../../../remotion/src/utils/visualParams';
import { expandPlaylistSegments, LYRIC_GLOW_DEFAULT, LYRIC_GLOW_MAX, LYRIC_GLOW_MIN, resolveIncomingStyle } from '../../../remotion/src/utils/segments';
import { canDecodeAudioUrl } from '../../../remotion/src/utils/audioSources';
import {
  VISUAL_EFFECT_OPTIONS,
  VISUAL_MODIFIER_OPTIONS,
  type VisualModifierId,
} from '../types/studio';
import { parseFxPreset, readFxPreset, type FxPreset } from '../state/fxPreset';
import { useStudioStore } from '../state/useStudioStore';
import { FxMenuReadout } from './ui/FxMenuReadout';
import { RotaryKnob } from './ui/RotaryKnob';
import { TactileButton } from './ui/TactileButton';
import '../styles/fx-companion.css';

const DEFAULT_WIDTH = 312;
const MIN_WIDTH = 280;
const MAX_WIDTH = 560;
const MIN_HEIGHT = 360;
const SIZE_STORAGE_KEY = 'mrv_fx_companion_size';

const coverControls = ['cover_x', 'cover_y', 'cover_scale'] as const;
const lyricsControls = ['lyrics_x', 'lyrics_y', 'lyrics_scale'] as const;
const amplitudeModifiers: VisualModifierId[] = [
  'spectrum_terrain',
  'waveform_aura',
  'cyber_hud',
  'radial_spectrum',
  'led_vu_matrix',
  'neon_ribbons',
];
const glowModifiers: VisualModifierId[] = [
  'waveform_aura',
  'cyber_hud',
  'radial_spectrum',
  'neon_ribbons',
];

const modifierGroups: Array<{ title: string; ids: VisualModifierId[] }> = [
  { title: '画面与质感', ids: ['beat_pulse', 'float_3d', 'glitch', 'retro_crt', 'vinyl_sleeve'] },
  {
    title: '音频可视化',
    ids: ['spectrum_terrain', 'waveform_aura', 'cyber_hud', 'radial_spectrum', 'led_vu_matrix', 'neon_ribbons'],
  },
  { title: '氛围与排版', ids: ['background_particles', 'grid_background', 'flow_lyrics'] },
];

const modifierById = new Map(VISUAL_MODIFIER_OPTIONS.map(option => [option.id, option]));

const paramMeta: Record<VisualParamKey, { label: string; unit: string; tone?: 'ivory' | 'blue' | 'orange' | 'green' }> = {
  cover_x: { label: '横向', unit: '%', tone: 'ivory' },
  cover_y: { label: '纵向', unit: '%', tone: 'ivory' },
  cover_scale: { label: '缩放', unit: '%', tone: 'ivory' },
  bg_blur: { label: '背景模糊', unit: '%', tone: 'ivory' },
  bg_brightness: { label: '背景亮度', unit: '%', tone: 'ivory' },
  bg_source: { label: '背景来源', unit: '', tone: 'ivory' },
  lyrics_x: { label: '横向', unit: '%', tone: 'blue' },
  lyrics_y: { label: '纵向', unit: '%', tone: 'blue' },
  lyrics_scale: { label: '字号', unit: '%', tone: 'blue' },
  stage_cover_tilt: { label: '封面侧转', unit: '°', tone: 'ivory' },
  stage_motion: { label: '漂浮幅度', unit: '%', tone: 'ivory' },
  stage_bg_brightness: { label: '背景亮度', unit: '%', tone: 'ivory' },
  stage_lyrics_tilt: { label: '歌词侧转', unit: '°', tone: 'blue' },
  stage_row_height: { label: '歌词行高', unit: 'px', tone: 'blue' },
  stage_context_opacity: { label: '其余行亮度', unit: '%', tone: 'blue' },
  stage_scroll_speed: { label: '滚动速度', unit: '%', tone: 'blue' },
  amplitude: { label: '总幅度', unit: '%', tone: 'orange' },
  glow_intensity: { label: '霓虹辉光', unit: '%', tone: 'blue' },
  beat_strength: { label: '脉冲强度', unit: '%', tone: 'orange' },
  float_intensity: { label: '悬浮幅度', unit: '%', tone: 'blue' },
  glitch_intensity: { label: '故障强度', unit: '%', tone: 'orange' },
  glitch_sensitivity: { label: '触发灵敏', unit: '%', tone: 'orange' },
  glitch_style: { label: '故障风格', unit: '', tone: 'orange' },
  glitch_band_y: { label: '撕裂位置', unit: '%', tone: 'orange' },
  crt_intensity: { label: '复古强度', unit: '%', tone: 'ivory' },
  particle_density: { label: '粒子密度', unit: '%', tone: 'green' },
  particle_speed: { label: '漂浮速度', unit: '%', tone: 'green' },
  grid_size: { label: '网格间距', unit: 'px', tone: 'blue' },
  grid_opacity: { label: '网格显隐', unit: '%', tone: 'blue' },
  vinyl_speed: { label: '黑胶转速', unit: '%', tone: 'orange' },
  vu_columns: { label: '电平柱数', unit: '列', tone: 'green' },
  ribbon_speed: { label: '丝带流速', unit: '%', tone: 'blue' },
  terrain_speed: { label: '地形速度', unit: '%', tone: 'green' },
  wave_style: { label: '波形形态', unit: '', tone: 'blue' },
};

function clampWidth(value: number) {
  const maxAllowed = typeof window === 'undefined'
    ? MAX_WIDTH
    : Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(window.innerWidth * 0.45)));
  return Math.max(MIN_WIDTH, Math.min(maxAllowed, Math.round(value)));
}

function clampHeight(value: number) {
  const maxAllowed = typeof window === 'undefined'
    ? 1040
    : Math.max(MIN_HEIGHT, window.innerHeight - 32);
  return Math.max(MIN_HEIGHT, Math.min(maxAllowed, Math.round(value)));
}

function readStoredSize(): { width: number; height: number | null } {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SIZE_STORAGE_KEY) || 'null');
    if (Array.isArray(raw) && raw.length === 2 && Number.isFinite(raw[0])) {
      return {
        width: clampWidth(Number(raw[0])),
        height: typeof raw[1] === 'number' && Number.isFinite(raw[1]) ? clampHeight(raw[1]) : null,
      };
    }
  } catch {
    return { width: DEFAULT_WIDTH, height: null };
  }
  return { width: DEFAULT_WIDTH, height: null };
}

export function FxCompanion({ hidden, draft, onDraft, onClose, onSequencePreview }: {
  hidden: boolean;
  draft: FxPreset | null;
  onDraft: (preset: FxPreset | null, target?: symbol) => void;
  onClose?: () => void;
  onSequencePreview: (frame: number) => void;
}) {
  const {
    activeSong, activeClip, activeClipIdx, activeIdx, playlist, fxSelection, applyFxPreset, isSaving,
    loadingLyrics, lyricsLines, updateActiveSongField,
  } = useStudioStore();
  const { save: saveEditor } = useEditorSave();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ target: symbol; text: string } | null>(null);
  const [panelSize, setPanelSize] = useState(readStoredSize);
  const [resizing, setResizing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [moved, setMoved] = useState(false);
  const asideRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; startWidth: number; startHeight: number } | null>(null);
  const moveOffsetRef = useRef({ x: 0, y: 0 });
  const moveDragRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const applyMove = useCallback((x: number, y: number) => {
    const aside = asideRef.current;
    if (!aside) return;
    const rect = aside.getBoundingClientRect();
    const left = rect.left - moveOffsetRef.current.x;
    const top = rect.top - moveOffsetRef.current.y;
    const viewport = document.documentElement;
    const nextX = Math.max(-left, Math.min(x, viewport.clientWidth - left - rect.width));
    const nextY = Math.max(-top, Math.min(y, viewport.clientHeight - top - rect.height - 8));
    moveOffsetRef.current = { x: nextX, y: nextY };
    aside.style.setProperty('--fx-companion-x', `${nextX}px`);
    aside.style.setProperty('--fx-companion-y', `${nextY}px`);
    setMoved(nextX !== 0 || nextY !== 0);
  }, []);

  useLayoutEffect(() => {
    const aside = asideRef.current;
    const host = aside?.parentElement;
    if (!host || !aside) return;
    host.style.setProperty('--fx-companion-width', `${panelSize.width}px`);
    if (panelSize.height !== null) {
      aside.style.setProperty('--fx-companion-height', `${panelSize.height}px`);
    } else {
      aside.style.removeProperty('--fx-companion-height');
    }
    return () => {
      host.style.removeProperty('--fx-companion-width');
      aside.style.removeProperty('--fx-companion-height');
    };
  }, [panelSize]);

  useLayoutEffect(() => {
    const onWindowResize = () => {
      if (moveOffsetRef.current.x !== 0 || moveOffsetRef.current.y !== 0) {
        applyMove(moveOffsetRef.current.x, moveOffsetRef.current.y);
      }
    };
    window.addEventListener('resize', onWindowResize);
    return () => window.removeEventListener('resize', onWindowResize);
  }, [applyMove]);

  const target = fxSelection?.clip ?? fxSelection?.song;
  const preset = activeSong ? draft ?? readFxPreset(activeSong, activeClip) : null;
  const media = activeSong?.has_normalized ? activeSong.normalized_path
    : activeSong?.has_file ? activeSong.file_path : activeSong?.has_audio ? activeSong.audio_path : '';
  const hasAudio = canDecodeAudioUrl(media);
  const hasCover = Boolean(activeSong?.has_cover || activeSong?.cover_url);
  const coverMode = activeSong?.media_source === 'netease_cover' ||
    Boolean(activeSong?.has_audio && !activeSong.has_file && !activeSong.has_normalized);
  const hasLyrics = activeSong?.lyrics_enabled !== false && Boolean(
    lyricsLines.length || (loadingLyrics && activeSong?.has_lyrics),
  );
  const clipOverride = Boolean(fxSelection?.clip && (activeClip?.visual_effect != null ||
    activeClip?.visual_modifiers != null || activeClip?.visual_params != null));
  const groupBusy = pending || isSaving;
  const showLyricGlow = Boolean(activeSong && resolveIncomingStyle(activeSong, playlist) === 'lyric_glow');
  const fps = playlist.fps || 60;
  const segments = showLyricGlow ? expandPlaylistSegments(playlist, fps) : [];
  const entryIndex = segments.findIndex(segment => segment.songIndex === activeIdx && segment.clipIndex === 0);
  const glowFrames = segments[entryIndex]?.lyricGlowFrames;
  const returnSeconds = activeSong?.lyric_glow_return ?? LYRIC_GLOW_DEFAULT;
  const previewLyricGlow = () => onSequencePreview(segments.slice(0, entryIndex).reduce(
    (frame, segment) => frame + segment.durationFrames - segment.transitionAfterFrames + segment.blackAfterFrames, 0,
  ));

  const edit = (next: FxPreset | null, key = target) => {
    if (!key) return;
    setFeedback(null);
    onDraft(next, key);
  };

  const persistSize = (width: number, height: number | null) => {
    const next = { width: clampWidth(width), height: height === null ? null : clampHeight(height) };
    setPanelSize(next);
    try {
      if (next.width === DEFAULT_WIDTH && next.height === null) {
        localStorage.removeItem(SIZE_STORAGE_KEY);
      } else {
        localStorage.setItem(SIZE_STORAGE_KEY, JSON.stringify([next.width, next.height]));
      }
    } catch {
      return;
    }
  };

  const startResize = (event: PointerEvent<HTMLButtonElement>) => {
    const aside = asideRef.current;
    if (!aside || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startWidth: aside.offsetWidth,
      startHeight: aside.offsetHeight,
    };
    setResizing(true);
  };

  const moveResize = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setPanelSize({
      width: clampWidth(drag.startWidth + (event.clientX - drag.startX)),
      height: clampHeight(drag.startHeight + (event.clientY - drag.startY)),
    });
  };

  const endResize = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setResizing(false);
    persistSize(
      drag.startWidth + (event.clientX - drag.startX),
      drag.startHeight + (event.clientY - drag.startY),
    );
  };

  const startMove = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    moveDragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX - moveOffsetRef.current.x,
      y: event.clientY - moveOffsetRef.current.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setMoving(true);
  };

  const onMovePointer = (event: PointerEvent<HTMLElement>) => {
    const drag = moveDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    applyMove(event.clientX - drag.x, event.clientY - drag.y);
  };

  const endMove = (event: PointerEvent<HTMLElement>) => {
    if (moveDragRef.current?.pointerId !== event.pointerId) return;
    moveDragRef.current = null;
    setMoving(false);
  };

  const onMoveKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const offsets: Partial<Record<string, readonly [number, number]>> = {
      ArrowLeft: [-16, 0],
      ArrowRight: [16, 0],
      ArrowUp: [0, -16],
      ArrowDown: [0, 16],
    };
    const delta = offsets[event.key];
    if (!delta && event.key !== 'Home') return;
    event.preventDefault();
    event.stopPropagation();
    if (delta) applyMove(moveOffsetRef.current.x + delta[0], moveOffsetRef.current.y + delta[1]);
    else applyMove(0, 0);
  };

  const save = async (scope: 'song' | 'clip' | 'inherit') => {
    if (!fxSelection || !target || !preset || groupBusy) return;
    setPending(true);
    setFeedback(null);
    try {
      const ok = await applyFxPreset({
        song: fxSelection.song,
        clip: scope === 'song' ? null : fxSelection.clip,
      }, scope === 'inherit' ? null : preset);
      if (ok) onDraft(null, target);
      setFeedback({
        target,
        text: ok
          ? scope === 'inherit' ? '已跟随曲目' : scope === 'clip' ? '已应用到片段' : '已应用到曲目'
          : '保存失败，可以重试',
      });
    } finally {
      setPending(false);
    }
  };

  const importPreset = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || !target) return;
    try {
      edit(parseFxPreset(await file.text()), target);
    } catch (error) {
      setFeedback({
        target,
        text: error instanceof SyntaxError ? '无法读取预设 JSON'
          : error instanceof Error ? error.message : '无法导入预设',
      });
    }
  };

  const exportPreset = () => {
    if (!preset) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(preset, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'mrv-fx-preset.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const resetAllParams = () => {
    if (!preset) return;
    edit({ ...preset, visual_params: { ...defaultVisualParams } });
  };

  const renderCard = ({
    id,
    title,
    code,
    knobs = [],
    faders = [],
    missing,
    extra,
  }: {
    id: string;
    title: string;
    code: string;
    knobs?: readonly VisualParamKey[];
    faders?: readonly VisualParamKey[];
    missing?: string;
    extra?: ReactNode;
  }) => {
    if (!preset) return null;
    const allKeys: VisualParamKey[] = [...knobs, ...faders];
    const change = (key: VisualParamKey, value: number) => edit({
      ...preset,
      visual_params: { ...preset.visual_params, [key]: value },
    });
    const reset = () => edit({
      ...preset,
      visual_params: {
        ...preset.visual_params,
        ...Object.fromEntries(allKeys.map(key => [key, visualParamControls[key].initial])),
      },
    });
    const dirty = allKeys.some(key => preset.visual_params[key] !== visualParamControls[key].initial);

    return (
      <details key={id} className="fx-companion-card" data-testid={`fx-card-${id}`} open>
        <summary className="fx-companion-card-head">
          <span className="fx-companion-card-title">
            <span className={dirty ? 'te-led accent' : 'te-led green'} aria-hidden="true" />
            <span>{title}</span>
          </span>
          <span className="fx-companion-card-code">{code}</span>
        </summary>
        <fieldset className="fx-companion-card-body" disabled={groupBusy}>
          {missing ? (
            <p className="fx-companion-missing">{missing}</p>
          ) : (
            <>
              {extra}
              {knobs.length > 0 && (
                <div className="fx-companion-controls">
                  {knobs.map(key => {
                    const { min, max, initial } = visualParamControls[key];
                    const { label, unit, tone = 'ivory' } = paramMeta[key];
                    return (
                      <RotaryKnob
                        key={key}
                        label={label}
                        value={preset.visual_params[key]}
                        min={min}
                        max={max}
                        step={1}
                        defaultValue={initial}
                        unit={unit}
                        tone={tone}
                        compact
                        disabled={groupBusy}
                        testId={`fx-param-${key}`}
                        onChange={next => change(key, next)}
                      />
                    );
                  })}
                </div>
              )}
              {faders.length > 0 && (
                <div className="fx-companion-faders">
                  {faders.map(key => {
                    const { min, max } = visualParamControls[key];
                    const { label, unit } = paramMeta[key];
                    const value = preset.visual_params[key];
                    return (
                      <label className="fx-companion-fader" key={key}>
                        <span>{label}</span>
                        <input
                          className="hardware-fader"
                          type="range"
                          min={min}
                          max={max}
                          step={1}
                          value={value}
                          data-testid={`fx-param-${key}`}
                          aria-valuetext={`${value}${unit}`}
                          onChange={event => change(key, event.currentTarget.valueAsNumber)}
                        />
                        <span aria-hidden="true">{value}{unit}</span>
                      </label>
                    );
                  })}
                </div>
              )}
              <TactileButton size="xs" className="fx-companion-reset" disabled={!dirty || groupBusy} onClick={reset}>
                恢复默认
              </TactileButton>
            </>
          )}
        </fieldset>
      </details>
    );
  };

  const effect = preset?.visual_effect ?? 'mv';
  const standingLyrics = effect === 'lyric_stage';
  const options = VISUAL_EFFECT_OPTIONS;
  const index = Math.max(0, options.findIndex(option => option.value === effect));
  const enabledModifiers = preset?.visual_modifiers ?? [];
  const has = (id: VisualModifierId) => enabledModifiers.includes(id);
  const showCoverCard = effect !== 'mv' || coverMode || (!activeSong?.has_file && !activeSong?.has_normalized);
  const showAudioMaster = amplitudeModifiers.some(has);
  const showGlow = glowModifiers.some(has);
  const anyParamModified = preset
    ? Object.entries(visualParamControls).some(([key, ctrl]) => preset.visual_params[key as VisualParamKey] !== ctrl.initial)
    : false;

  return (
    <aside
      ref={asideRef}
      className={['fx-companion', resizing ? 'resizing' : '', moving ? 'moving' : '', moved ? 'moved' : ''].filter(Boolean).join(' ')}
      data-testid="fx-companion"
      aria-label="FX 副机"
      hidden={hidden}
    >
      <div className="fx-companion-top">
        <header
          className="fx-companion-header"
          data-testid="fx-companion-drag-handle"
          tabIndex={0}
          title="拖拽移动副机位置，双击复位"
          aria-label="拖拽移动 FX 副机，双击复位"
          onPointerDown={startMove}
          onPointerMove={onMovePointer}
          onPointerUp={endMove}
          onPointerCancel={endMove}
          onLostPointerCapture={endMove}
          onDoubleClick={() => applyMove(0, 0)}
          onKeyDown={onMoveKeyDown}
        >
          <strong>FX 副机</strong>
          <span className="fx-companion-badges">
            <span className="fx-companion-count">{enabledModifiers.length} FX</span>
            <span>MRV–02</span>
            {onClose && (
              <button
                type="button"
                className="fx-companion-close"
                data-testid="fx-companion-close"
                aria-label="关闭 FX 副机"
                title="关闭 FX 副机"
                onPointerDown={event => event.stopPropagation()}
                onClick={event => {
                  event.stopPropagation();
                  onClose();
                }}
              >
                ×
              </button>
            )}
          </span>
        </header>
        <div className="fx-companion-display">
          <strong>{activeSong?.title || '等待曲目'}</strong>
          <span>{target ? fxSelection?.clip ? `片段 ${activeClipIdx + 1} · ${clipOverride ? '独立设置' : '跟随曲目'}` : '曲目' : '在主机选择曲目'}</span>
          {draft && <span className="fx-companion-draft">正在预览 · 未应用</span>}
        </div>
        {preset && (
          <div className="fx-companion-preset">
            <RotaryKnob
              label="效果"
              value={index}
              min={0}
              max={options.length - 1}
              step={1}
              defaultValue={0}
              unit=""
              tone="orange"
              compact
              hideValue
              disabled={groupBusy}
              valueText={options[index].label}
              testId="fx-companion-effect"
              onChange={next => edit({ ...preset, visual_effect: options[next].value })}
            />
            <div className="fx-companion-preset-meta">
              <span className="fx-companion-preset-label">VISUAL STAGE</span>
              <FxMenuReadout
                label="VISUAL STAGE"
                readout={options[index].label}
                index={`${String(index + 1).padStart(2, '0')} / ${String(options.length).padStart(2, '0')}`}
                testId="fx-companion-effect-readout"
                current={options[index].value}
                options={options.map(option => ({ ...option, checked: option.value === effect }))}
                onSelect={selected => edit({ ...preset, visual_effect: selected })}
              />
            </div>
            <TactileButton
              size="xs"
              className="fx-companion-reset-all"
              data-testid="fx-reset-all-btn"
              disabled={!anyParamModified || groupBusy}
              onClick={resetAllParams}
            >
              全部重置
            </TactileButton>
          </div>
        )}
      </div>

      {preset && (
        <>
          <div className="fx-companion-rack">
            <div className="fx-companion-matrix" aria-label="修饰器">
              {modifierGroups.map(section => (
                <div key={section.title} className="fx-companion-matrix-group">
                  <span className="fx-companion-matrix-label">{section.title}</span>
                  <div className="fx-companion-modifiers">
                    {section.ids.map(id => {
                      const mod = modifierById.get(id);
                      if (!mod) return null;
                      const isOn = has(id);
                      return (
                        <TactileButton
                          key={id}
                          size="xs"
                          className="fx-mod-chip"
                          aria-pressed={isOn}
                          aria-label={mod.label}
                          title={mod.label}
                          disabled={groupBusy}
                          onClick={() => edit({
                            ...preset,
                            visual_modifiers: isOn
                              ? preset.visual_modifiers.filter(modifier => modifier !== id)
                              : [...preset.visual_modifiers, id],
                          })}
                        >
                          <span className={isOn ? 'te-led accent' : 'te-led off'} aria-hidden="true" />
                          <span>{mod.code}</span>
                        </TactileButton>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="fx-companion-cards">
              {showLyricGlow && renderCard({
                id: 'lyric_glow',
                title: '发光歌词转场',
                code: 'IN',
                extra: (
                  <>
                    <div className="fx-companion-controls">
                      <RotaryKnob label="恢复 MV 画面" tone="blue" compact min={LYRIC_GLOW_MIN}
                        max={Math.max(8, Math.ceil(returnSeconds))} exactMax={LYRIC_GLOW_MAX}
                        step={0.1} unit="s" value={returnSeconds} defaultValue={LYRIC_GLOW_DEFAULT}
                        disabled={groupBusy} testId="fx-lyric-glow-return"
                        onChange={seconds => updateActiveSongField('lyric_glow_return', seconds)} />
                    </div>
                    {!glowFrames && <p className="fx-companion-missing">当前片段没有可用的入场时段。</p>}
                    {glowFrames != null && glowFrames < Math.round(returnSeconds * fps) && (
                      <p className="fx-companion-missing">当前片段可用时长为 {(glowFrames / fps).toFixed(2)} 秒。</p>
                    )}
                    {Boolean(glowFrames) && !hasLyrics && <p className="fx-companion-missing">此曲目暂无可用歌词，入场时显示暗化画面。</p>}
                    <div className="fx-companion-actions">
                      <TactileButton size="xs" disabled={!glowFrames} onClick={previewLyricGlow}>定位到入场</TactileButton>
                      <TactileButton size="xs" onClick={() => void saveEditor()}>保存入场设置</TactileButton>
                    </div>
                  </>
                ),
              })}
              {showCoverCard && renderCard({
                id: 'cover',
                title: standingLyrics ? '侧立封面' : '封面舞台',
                code: 'COVER',
                knobs: coverControls,
                faders: standingLyrics ? ['stage_cover_tilt', 'stage_motion', 'bg_blur', 'stage_bg_brightness'] : ['bg_blur', 'bg_brightness'],
                missing: hasCover || standingLyrics ? undefined : '此曲目缺少封面',
                extra: (
                  <div className="hud-option-group">
                    <span className="fx-companion-matrix-label">背景来源</span>
                    <div className="hud-chip-grid hud-chip-grid-3">
                      {([
                        { value: 0, label: '自动' },
                        { value: 1, label: '静态封面' },
                        { value: 2, label: '动态 MV' },
                      ] as const).map(opt => {
                        const hasVideoFile = Boolean(activeSong?.has_file || activeSong?.has_normalized) && activeSong?.media_source !== 'netease_cover';
                        const active = Math.round(preset.visual_params.bg_source) === opt.value;
                        const disabled = groupBusy || (opt.value === 2 && !hasVideoFile);
                        return (
                          <TactileButton
                            key={opt.value}
                            size="xs"
                            className="fx-mod-chip hud-chip"
                            aria-pressed={active}
                            disabled={disabled}
                            title={opt.value === 2 && !hasVideoFile ? '此曲目暂无可用 MV 视频' : undefined}
                            data-testid={`fx-bg-source-${opt.value}`}
                            onClick={() => edit({
                              ...preset,
                              visual_params: { ...preset.visual_params, bg_source: opt.value },
                            })}
                          >
                            {opt.label}
                          </TactileButton>
                        );
                      })}
                    </div>
                  </div>
                ),
              })}
              {standingLyrics && renderCard({
                id: 'lyric_stage',
                title: '侧立歌词',
                code: 'LYRICS',
                knobs: lyricsControls,
                faders: ['stage_lyrics_tilt', 'stage_row_height', 'stage_context_opacity', 'stage_scroll_speed'],
              })}
              {!standingLyrics && has('flow_lyrics') && renderCard({
                id: 'flow_lyrics',
                title: '流光歌词',
                code: 'FLOW',
                knobs: lyricsControls,
                missing: hasLyrics ? undefined : '此曲目暂无可用歌词',
              })}
              {showAudioMaster && renderCard({
                id: 'audio_master',
                title: '音频响应总控',
                code: 'AUDIO',
                faders: showGlow ? ['amplitude', 'glow_intensity'] : ['amplitude'],
                missing: hasAudio ? undefined : '此曲目缺少可用音频',
              })}
              {has('waveform_aura') && hasAudio && renderCard({
                id: 'waveform_aura',
                title: '波形形态',
                code: 'WAVE',
                extra: (
                  <div className="hud-option-group">
                    <span className="fx-companion-matrix-label">波形样式</span>
                    <div className="hud-chip-grid hud-chip-grid-3">
                      {([
                        { value: 0, label: '流光平滑' },
                        { value: 1, label: '尖锐脉冲' },
                        { value: 2, label: '双线对称' },
                      ] as const).map(opt => (
                        <TactileButton
                          key={opt.value}
                          size="xs"
                          className="fx-mod-chip hud-chip"
                          aria-pressed={Math.round(preset.visual_params.wave_style) === opt.value}
                          disabled={groupBusy}
                          data-testid={`fx-wave-style-${opt.value}`}
                          onClick={() => edit({
                            ...preset,
                            visual_params: { ...preset.visual_params, wave_style: opt.value },
                          })}
                        >
                          {opt.label}
                        </TactileButton>
                      ))}
                    </div>
                  </div>
                ),
              })}
              {has('beat_pulse') && renderCard({
                id: 'beat_pulse',
                title: '鼓点脉冲',
                code: 'BEAT',
                faders: ['beat_strength'],
                missing: hasAudio ? undefined : '此曲目缺少可用音频',
              })}
              {has('float_3d') && renderCard({
                id: 'float_3d',
                title: '3D 悬浮',
                code: '3D',
                faders: ['float_intensity'],
              })}
              {has('glitch') && (() => {
                const glitchStyle = Math.round(preset.visual_params.glitch_style);
                return renderCard({
                  id: 'glitch',
                  title: '赛博故障',
                  code: 'GLITCH',
                  faders: glitchStyle === 0
                    ? ['glitch_intensity', 'glitch_sensitivity']
                    : glitchStyle === 1
                      ? ['glitch_intensity', 'glitch_band_y']
                      : ['glitch_intensity'],
                  missing: glitchStyle === 0 && !hasAudio ? '此曲目缺少可用音频（可切换为 VHS 撕裂）' : undefined,
                  extra: (
                    <div className="hud-option-group">
                      <span className="fx-companion-matrix-label">故障风格</span>
                      <div className="hud-chip-grid hud-chip-grid-3">
                        {([
                          { value: 0, label: '数字脉冲' },
                          { value: 1, label: 'VHS 撕裂' },
                          { value: 2, label: '滚动磁带' },
                        ] as const).map(opt => (
                          <TactileButton
                            key={opt.value}
                            size="xs"
                            className="fx-mod-chip hud-chip"
                            aria-pressed={glitchStyle === opt.value}
                            disabled={groupBusy}
                            data-testid={`fx-glitch-style-${opt.value}`}
                            onClick={() => edit({
                              ...preset,
                              visual_params: { ...preset.visual_params, glitch_style: opt.value },
                            })}
                          >
                            {opt.label}
                          </TactileButton>
                        ))}
                      </div>
                    </div>
                  ),
                });
              })()}
              {has('retro_crt') && renderCard({
                id: 'retro_crt',
                title: '复古胶片',
                code: 'CRT',
                faders: ['crt_intensity'],
              })}
              {has('background_particles') && renderCard({
                id: 'background_particles',
                title: '背景粒子',
                code: 'DUST',
                faders: ['particle_density', 'particle_speed'],
              })}
              {has('grid_background') && renderCard({
                id: 'grid_background',
                title: '网格化背景',
                code: 'GRID',
                faders: ['grid_size', 'grid_opacity'],
              })}
              {(has('vinyl_sleeve') || (has('radial_spectrum') && hasAudio)) && renderCard({
                id: 'vinyl_spin',
                title: has('vinyl_sleeve') ? '封面叠黑胶' : '环形频谱 · 黑胶',
                code: has('vinyl_sleeve') ? 'VINYL' : 'RING',
                faders: ['vinyl_speed'],
                extra: (
                  <TactileButton
                    size="xs"
                    className="fx-mod-chip"
                    aria-pressed={preset.visual_params.vinyl_speed > 0}
                    data-testid="fx-vinyl-spin-toggle"
                    disabled={groupBusy}
                    onClick={() => edit({
                      ...preset,
                      visual_params: {
                        ...preset.visual_params,
                        vinyl_speed: preset.visual_params.vinyl_speed > 0 ? 0 : 100,
                      },
                    })}
                  >
                    <span className={preset.visual_params.vinyl_speed > 0 ? 'te-led accent' : 'te-led off'} aria-hidden="true" />
                    <span>{preset.visual_params.vinyl_speed > 0 ? '黑胶旋转 ON' : '黑胶静止 OFF'}</span>
                  </TactileButton>
                ),
              })}
              {has('led_vu_matrix') && hasAudio && renderCard({
                id: 'led_vu_matrix',
                title: '工业电平矩阵',
                code: 'VU',
                faders: ['vu_columns'],
              })}
              {has('neon_ribbons') && hasAudio && renderCard({
                id: 'neon_ribbons',
                title: '霓虹音浪丝带',
                code: 'RIBBON',
                faders: ['ribbon_speed'],
              })}
              {has('spectrum_terrain') && hasAudio && renderCard({
                id: 'spectrum_terrain',
                title: '频谱地形',
                code: 'TERRAIN',
                faders: ['terrain_speed'],
              })}
            </div>
          </div>

          <div className="fx-companion-footer">
            <div className="fx-companion-actions">
              <TactileButton size="xs" data-testid="fx-apply-song" disabled={!draft || groupBusy} onClick={() => void save('song')}>
                应用到曲目
              </TactileButton>
              {fxSelection?.clip && (
                <TactileButton size="xs" data-testid="fx-apply-clip" disabled={!draft || groupBusy} onClick={() => void save('clip')}>
                  应用到片段
                </TactileButton>
              )}
              <TactileButton size="xs" disabled={!draft || groupBusy} onClick={() => edit(null)}>
                取消
              </TactileButton>
              {clipOverride && (
                <TactileButton size="xs" disabled={groupBusy} onClick={() => void save('inherit')}>
                  跟随曲目
                </TactileButton>
              )}
            </div>
            <div className="fx-companion-files">
              <input ref={fileInput} hidden type="file" accept=".json,application/json" data-testid="fx-preset-file" onChange={event => void importPreset(event)} />
              <TactileButton variant="ghost" size="xs" disabled={groupBusy} onClick={() => fileInput.current?.click()}>
                导入预设
              </TactileButton>
              <TactileButton variant="ghost" size="xs" disabled={groupBusy} onClick={exportPreset}>
                导出预设
              </TactileButton>
            </div>
            {feedback && feedback.target === target && (
              <div role="status" className="fx-companion-feedback">{feedback.text}</div>
            )}
          </div>
        </>
      )}
      <button
        type="button"
        className="fx-companion-resize"
        data-testid="fx-companion-resizer"
        aria-label="调整 FX 副机尺寸"
        title="拖拽右下角调整尺寸，双击恢复默认"
        onPointerDown={startResize}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onDoubleClick={() => persistSize(DEFAULT_WIDTH, null)}
        onKeyDown={event => {
          const aside = asideRef.current;
          if (!aside) return;
          if (event.key === 'Home') {
            event.preventDefault();
            persistSize(DEFAULT_WIDTH, null);
            return;
          }
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          persistSize(
            aside.offsetWidth + (event.key === 'ArrowRight' ? 24 : event.key === 'ArrowLeft' ? -24 : 0),
            aside.offsetHeight + (event.key === 'ArrowDown' ? 24 : event.key === 'ArrowUp' ? -24 : 0),
          );
        }}
      />
    </aside>
  );
}
