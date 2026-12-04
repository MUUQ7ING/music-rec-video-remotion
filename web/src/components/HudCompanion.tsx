import { useCallback, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent } from 'react';
import {
  DEFAULT_HUD_PARAMS,
  HUD_CARD_PRESETS,
  HUD_FONT_OPTIONS,
  HUD_LAYOUT_OPTIONS,
  HUD_MOTION_OPTIONS,
  HUD_SHADOW_OPTIONS,
  hudNumericControls,
  mergeHudParams,
  type HudCardPreset,
  type HudNumericKey,
} from '../../../remotion/src/utils/hudStyle';
import type { HudStyleParams } from '../types/studio';
import { buildHudPreset, hasHudOverride, parseHudPreset, type HudDraft, type HudScope } from '../state/hudPreset';
import { useStudioStore } from '../state/useStudioStore';
import { RotaryKnob } from './ui/RotaryKnob';
import { TactileButton } from './ui/TactileButton';
import '../styles/fx-companion.css';

const DEFAULT_WIDTH = 296;
const MIN_WIDTH = 272;
const MAX_WIDTH = 480;
const MIN_HEIGHT = 360;
const SIZE_STORAGE_KEY = 'mrv_hud_companion_size';

const QUICK_SWATCHES = ['#ffffff', '#f5efe6', '#dbe6f4', '#ff6b35', '#15171b'] as const;

const LAYER_TOGGLES: Array<{ key: keyof Pick<HudStyleParams, 'show_index' | 'show_reason' | 'show_bottom_bar' | 'show_spectrum' | 'show_progress_bar' | 'show_album' | 'show_lyrics'>; label: string }> = [
  { key: 'show_index', label: '序号' },
  { key: 'show_reason', label: '理由' },
  { key: 'show_bottom_bar', label: '卡片' },
  { key: 'show_spectrum', label: '频谱' },
  { key: 'show_progress_bar', label: '进度条' },
  { key: 'show_album', label: '专辑' },
  { key: 'show_lyrics', label: '歌词' },
];

const CARD_ROW_1: HudNumericKey[] = ['bar_opacity', 'bar_blur', 'bar_saturate'];
const CARD_ROW_2: HudNumericKey[] = ['bar_radius', 'bar_margin_bottom', 'bar_border_opacity'];
const SCALE_ROW_1: HudNumericKey[] = ['index_size', 'reason_size'];
const SCALE_ROW_2: HudNumericKey[] = ['title_size', 'lyric_scale'];

const numericMeta: Record<HudNumericKey, { label: string; unit: string; tone: 'ivory' | 'blue' | 'orange' | 'green' }> = {
  bar_opacity: { label: '透明', unit: '%', tone: 'ivory' },
  bar_blur: { label: '模糊', unit: 'px', tone: 'blue' },
  bar_saturate: { label: '饱和', unit: '%', tone: 'orange' },
  bar_radius: { label: '圆角', unit: 'px', tone: 'ivory' },
  bar_margin_bottom: { label: '底距', unit: 'px', tone: 'green' },
  bar_border_opacity: { label: '边框', unit: '%', tone: 'ivory' },
  shadow_strength: { label: '阴影强度', unit: '%', tone: 'orange' },
  index_size: { label: '序号', unit: 'px', tone: 'ivory' },
  reason_size: { label: '理由', unit: 'px', tone: 'blue' },
  reason_width: { label: '理由框宽度', unit: '%', tone: 'blue' },
  reason_height: { label: '理由框高度', unit: '%', tone: 'ivory' },
  title_size: { label: '歌名', unit: 'px', tone: 'orange' },
  lyric_scale: { label: '歌词', unit: '%', tone: 'green' },
};

const colorFields: Array<{ key: 'index_color' | 'reason_color' | 'title_color'; label: string }> = [
  { key: 'index_color', label: '序号色' },
  { key: 'reason_color', label: '理由色' },
  { key: 'title_color', label: '歌名色' },
];

function clampWidth(value: number) {
  const maxAllowed = typeof window === 'undefined'
    ? MAX_WIDTH
    : Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(window.innerWidth * 0.38)));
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

export function HudCompanion({
  hidden,
  scope,
  onScopeChange,
  draft,
  onDraft,
  onClose,
}: {
  hidden: boolean;
  scope: HudScope;
  onScopeChange: (scope: HudScope) => void;
  draft: HudDraft | null;
  onDraft: (draft: HudDraft | null) => void;
  onClose?: () => void;
}) {
  const { playlist, activeSong, activeIdx, activeSongToken, applyHudStyle, isSaving } = useStudioStore();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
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
    aside.style.setProperty('--hud-companion-x', `${nextX}px`);
    aside.style.setProperty('--hud-companion-y', `${nextY}px`);
    setMoved(nextX !== 0 || nextY !== 0);
  }, []);

  useLayoutEffect(() => {
    const aside = asideRef.current;
    const host = aside?.parentElement;
    if (!host || !aside) return;
    host.style.setProperty('--hud-companion-width', `${panelSize.width}px`);
    if (panelSize.height !== null) {
      aside.style.setProperty('--hud-companion-height', `${panelSize.height}px`);
    } else {
      aside.style.removeProperty('--hud-companion-height');
    }
    return () => {
      host.style.removeProperty('--hud-companion-width');
      aside.style.removeProperty('--hud-companion-height');
    };
  }, [panelSize]);

  useLayoutEffect(() => {
    const onWindowResize = () => {
      if (moveOffsetRef.current.x !== 0 || moveOffsetRef.current.y !== 0) {
        applyMove(moveOffsetRef.current.x, moveOffsetRef.current.y);
      }
      setPanelSize(current => ({
        width: clampWidth(current.width),
        height: current.height === null ? null : clampHeight(current.height),
      }));
    };
    window.addEventListener('resize', onWindowResize);
    return () => window.removeEventListener('resize', onWindowResize);
  }, [applyMove]);

  const effectiveScope: HudScope = scope === 'song' && activeSong ? 'song' : 'global';
  const songHasOverride = hasHudOverride(activeSong?.hud_style);

  const savedEffective = mergeHudParams(
    playlist.hud_style,
    effectiveScope === 'song' ? activeSong?.hud_style : undefined,
  );
  const draftMatches = Boolean(
    draft
    && draft.scope === effectiveScope
    && (effectiveScope === 'global' || draft.songToken === activeSongToken),
  );
  const current = draftMatches && draft ? mergeHudParams(savedEffective, draft.params) : savedEffective;
  const dirty = draftMatches;

  const busy = pending || isSaving;

  const updateParams = (patch: Partial<HudStyleParams>) => {
    const base = draftMatches && draft ? draft.params : savedEffective;
    setFeedback(null);
    onDraft({
      scope: effectiveScope,
      songToken: effectiveScope === 'song' ? activeSongToken : null,
      params: { ...base, ...patch },
    });
  };

  const selectCardPreset = (presetId: HudCardPreset) => {
    const preset = HUD_CARD_PRESETS.find(item => item.value === presetId);
    if (!preset) return;
    updateParams({
      card_preset: presetId,
      ...preset.defaults,
      title_color: preset.textPrimary,
    });
  };

  const handleApply = async (targetScope: HudScope) => {
    if (targetScope === 'song' && !activeSongToken) return;
    setPending(true);
    setFeedback(null);
    try {
      const ok = await applyHudStyle(targetScope, current, targetScope === 'song' ? activeSongToken : null);
      if (ok) {
        onDraft(null);
        setFeedback(targetScope === 'global' ? '已应用到整个合辑' : '已应用到当前曲目');
      } else {
        setFeedback('保存未成功，请重试');
      }
    } finally {
      setPending(false);
    }
  };

  const handleClearSongOverride = async () => {
    if (!activeSongToken) return;
    setPending(true);
    setFeedback(null);
    try {
      const ok = await applyHudStyle('song', null, activeSongToken);
      if (ok) {
        onDraft(null);
        setFeedback('已恢复继承合辑全局样式');
      } else {
        setFeedback('保存未成功，请重试');
      }
    } finally {
      setPending(false);
    }
  };

  const handleResetDefaults = () => {
    setFeedback(null);
    onDraft({
      scope: effectiveScope,
      songToken: effectiveScope === 'song' ? activeSongToken : null,
      params: { ...DEFAULT_HUD_PARAMS },
    });
  };

  const handleExport = () => {
    const payload = JSON.stringify(buildHudPreset(current), null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hud-preset-${effectiveScope}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setFeedback('已导出 HUD 预设 JSON');
  };

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const parsed = parseHudPreset(await file.text());
      onDraft({
        scope: effectiveScope,
        songToken: effectiveScope === 'song' ? activeSongToken : null,
        params: parsed.hud_style,
      });
      setFeedback('已载入 HUD 预设（未保存）');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : '预设文件格式无效');
    }
  };

  const persistSize = (size: { width: number; height: number | null }) => {
    try {
      localStorage.setItem(SIZE_STORAGE_KEY, JSON.stringify([size.width, size.height]));
    } catch {
      return;
    }
  };

  const startMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button')) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    moveDragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    setMoving(true);
  };

  const stepMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = moveDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    applyMove(moveOffsetRef.current.x + dx, moveOffsetRef.current.y + dy);
  };

  const endMove = (event: PointerEvent<HTMLDivElement>) => {
    if (moveDragRef.current?.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    moveDragRef.current = null;
    setMoving(false);
  };

  const resetMove = () => {
    moveOffsetRef.current = { x: 0, y: 0 };
    asideRef.current?.style.removeProperty('--hud-companion-x');
    asideRef.current?.style.removeProperty('--hud-companion-y');
    setMoved(false);
  };

  const startResize = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !asideRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = asideRef.current.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startWidth: rect.width,
      startHeight: rect.height,
    };
    setResizing(true);
  };

  const moveResize = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const next = {
      width: clampWidth(drag.startWidth + (event.clientX - drag.startX)),
      height: clampHeight(drag.startHeight + (event.clientY - drag.startY)),
    };
    setPanelSize(next);
  };

  const endResize = (event: PointerEvent<HTMLButtonElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    setResizing(false);
    persistSize(panelSize);
  };

  const resetSize = () => {
    const next = { width: DEFAULT_WIDTH, height: null };
    setPanelSize(next);
    try {
      localStorage.removeItem(SIZE_STORAGE_KEY);
    } catch {
      return;
    }
  };

  const resizeByKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.shiftKey ? 32 : 16;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const next = { ...panelSize, width: clampWidth(panelSize.width + step) };
      setPanelSize(next);
      persistSize(next);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const next = { ...panelSize, width: clampWidth(panelSize.width - step) };
      setPanelSize(next);
      persistSize(next);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const baseHeight = panelSize.height ?? Math.round(asideRef.current?.getBoundingClientRect().height || 760);
      const next = {
        ...panelSize,
        height: clampHeight(baseHeight + (event.key === 'ArrowDown' ? step : -step)),
      };
      setPanelSize(next);
      persistSize(next);
    } else if (event.key === 'Home') {
      event.preventDefault();
      resetSize();
    }
  };

  const activeLayoutLabel = HUD_LAYOUT_OPTIONS.find(o => o.value === current.layout)?.label ?? current.layout;
  const activePresetLabel = HUD_CARD_PRESETS.find(o => o.value === current.card_preset)?.label ?? current.card_preset;

  const renderKnob = (key: HudNumericKey) => {
    const control = hudNumericControls[key];
    const meta = numericMeta[key];
    return (
      <RotaryKnob
        key={key}
        label={meta.label}
        value={current[key]}
        min={control.min}
        max={control.max}
        step={control.step}
        defaultValue={control.defaultValue}
        unit={meta.unit}
        valueText={(key === 'reason_width' || key === 'reason_height') && current[key] === 0 ? '自动' : undefined}
        tone={meta.tone}
        onChange={value => updateParams({ [key]: value })}
      />
    );
  };

  return (
    <aside
      ref={asideRef}
      className={`fx-companion hud-companion${resizing ? ' resizing' : ''}${moving ? ' moving' : ''}${moved ? ' moved' : ''}`}
      aria-label="音乐卡片与文本副机"
      data-testid="hud-companion"
      hidden={hidden}
    >
      <div className="fx-companion-top">
        <div
          className="fx-companion-header"
          data-testid="hud-companion-move"
          title="拖动移动副机，双击回位"
          onPointerDown={startMove}
          onPointerMove={stepMove}
          onPointerUp={endMove}
          onPointerCancel={endMove}
          onDoubleClick={resetMove}
        >
          <strong>MRV-03 HUD</strong>
          <div className="fx-companion-badges">
            <span className="fx-companion-count">
              {effectiveScope === 'global'
                ? 'GLOBAL'
                : `#${String(activeIdx + 1).padStart(2, '0')} ${songHasOverride ? 'OVR' : 'INH'}`}
            </span>
            {onClose && (
              <button
                type="button"
                className="fx-companion-close"
                data-testid="hud-companion-close"
                aria-label="关闭卡片副机"
                title="关闭卡片副机"
                onClick={onClose}
              >
                ×
              </button>
            )}
          </div>
        </div>

        <div className="hud-scope-bar" role="group" aria-label="样式作用域">
          <TactileButton
            size="sm"
            active={effectiveScope === 'global'}
            data-testid="hud-scope-global"
            onClick={() => onScopeChange('global')}
          >
            合辑全局
          </TactileButton>
          <TactileButton
            size="sm"
            active={effectiveScope === 'song'}
            disabled={!activeSong}
            data-testid="hud-scope-song"
            onClick={() => onScopeChange('song')}
          >
            当前曲目{songHasOverride ? ' ●' : ''}
          </TactileButton>
        </div>

        <div className="fx-companion-display">
          <span>{activeLayoutLabel} · {activePresetLabel}</span>
          <span className={dirty ? 'fx-companion-draft' : undefined}>
            {dirty
              ? '草稿预览中 · Cmd+S 保存'
              : effectiveScope === 'song' && songHasOverride
                ? '当前曲目使用独立覆盖样式'
                : '与已保存样式一致'}
          </span>
        </div>
      </div>

      <div className="fx-companion-rack">
        <div className="fx-companion-cards">
          <details className="fx-companion-card" open>
            <summary className="fx-companion-card-head">
              <span className="fx-companion-card-title">
                <span className="fx-companion-card-code">01</span>
                <span>卡片形态与材质</span>
              </span>
              <span className="fx-companion-card-code">CARD</span>
            </summary>
            <fieldset className="fx-companion-card-body">
              <div className="hud-option-group">
                <span className="fx-companion-matrix-label">布局形态</span>
                <div className="hud-chip-grid hud-chip-grid-3">
                  {HUD_LAYOUT_OPTIONS.map(opt => (
                    <TactileButton
                      key={opt.value}
                      size="sm"
                      className="fx-mod-chip hud-chip"
                      active={current.layout === opt.value}
                      data-testid={`hud-layout-${opt.value}`}
                      onClick={() => updateParams({ layout: opt.value })}
                    >
                      {opt.label}
                    </TactileButton>
                  ))}
                </div>
              </div>

              <div className="hud-option-group">
                <span className="fx-companion-matrix-label">材质预设</span>
                <div className="hud-chip-grid hud-chip-grid-2">
                  {HUD_CARD_PRESETS.map(opt => (
                    <TactileButton
                      key={opt.value}
                      size="sm"
                      className="fx-mod-chip hud-chip"
                      active={current.card_preset === opt.value}
                      data-testid={`hud-preset-${opt.value}`}
                      onClick={() => selectCardPreset(opt.value)}
                    >
                      {opt.label}
                    </TactileButton>
                  ))}
                </div>
              </div>

              <div className="fx-companion-controls">{CARD_ROW_1.map(renderKnob)}</div>
              <div className="fx-companion-controls">{CARD_ROW_2.map(renderKnob)}</div>
            </fieldset>
          </details>

          <details className="fx-companion-card" open>
            <summary className="fx-companion-card-head">
              <span className="fx-companion-card-title">
                <span className="fx-companion-card-code">02</span>
                <span>字体与阴影动效</span>
              </span>
              <span className="fx-companion-card-code">TYPE</span>
            </summary>
            <fieldset className="fx-companion-card-body">
              <div className="hud-option-group">
                <span className="fx-companion-matrix-label">字体族</span>
                <div className="hud-chip-grid hud-chip-grid-3">
                  {HUD_FONT_OPTIONS.map(opt => (
                    <TactileButton
                      key={opt.value}
                      size="sm"
                      className="fx-mod-chip hud-chip"
                      active={current.font_preset === opt.value}
                      data-testid={`hud-font-${opt.value}`}
                      onClick={() => updateParams({ font_preset: opt.value })}
                    >
                      {opt.label}
                    </TactileButton>
                  ))}
                </div>
              </div>

              <div className="hud-option-group" role="group" aria-label="推荐理由文本框尺寸">
                <span className="fx-companion-matrix-label">推荐理由文本框尺寸 · 0 为自动</span>
                <div className="fx-companion-controls">
                  {renderKnob('reason_width')}
                  {renderKnob('reason_height')}
                </div>
              </div>

              <div className="hud-option-group" role="group" aria-label="推荐理由对齐">
                <span className="fx-companion-matrix-label">推荐理由对齐</span>
                <div className="hud-chip-grid hud-chip-grid-2">
                  {(['left', 'right'] as const).map(align => (
                    <TactileButton
                      key={align}
                      size="sm"
                      className="fx-mod-chip hud-chip"
                      active={current.reason_align === align}
                      aria-pressed={current.reason_align === align}
                      data-testid={`hud-reason-align-${align}`}
                      onClick={() => updateParams({ reason_align: align })}
                    >
                      {align === 'left' ? '左对齐' : '右对齐'}
                    </TactileButton>
                  ))}
                </div>
              </div>

              <div className="hud-option-group">
                <span className="fx-companion-matrix-label">文字阴影</span>
                <div className="hud-chip-grid hud-chip-grid-3">
                  {HUD_SHADOW_OPTIONS.map(opt => (
                    <TactileButton
                      key={opt.value}
                      size="sm"
                      className="fx-mod-chip hud-chip"
                      active={current.shadow_style === opt.value}
                      data-testid={`hud-shadow-${opt.value}`}
                      onClick={() => updateParams({ shadow_style: opt.value })}
                    >
                      {opt.label}
                    </TactileButton>
                  ))}
                </div>
              </div>

              <label className="fx-companion-fader">
                <span>阴影强度</span>
                <input
                  type="range"
                  className="hardware-fader"
                  min={hudNumericControls.shadow_strength.min}
                  max={hudNumericControls.shadow_strength.max}
                  step={hudNumericControls.shadow_strength.step}
                  value={current.shadow_strength}
                  onChange={e => updateParams({ shadow_strength: Number(e.target.value) })}
                />
                <span>{Math.round(current.shadow_strength)}%</span>
              </label>

              <div className="hud-option-group">
                <span className="fx-companion-matrix-label">进场动效</span>
                <div className="hud-chip-grid hud-chip-grid-2">
                  {HUD_MOTION_OPTIONS.map(opt => (
                    <TactileButton
                      key={opt.value}
                      size="sm"
                      className="fx-mod-chip hud-chip"
                      active={current.text_motion === opt.value}
                      data-testid={`hud-motion-${opt.value}`}
                      onClick={() => updateParams({ text_motion: opt.value })}
                    >
                      {opt.label}
                    </TactileButton>
                  ))}
                </div>
              </div>
            </fieldset>
          </details>

          <details className="fx-companion-card">
            <summary className="fx-companion-card-head">
              <span className="fx-companion-card-title">
                <span className="fx-companion-card-code">03</span>
                <span>字号与配色</span>
              </span>
              <span className="fx-companion-card-code">SCALE</span>
            </summary>
            <fieldset className="fx-companion-card-body">
              <div className="fx-companion-controls">{SCALE_ROW_1.map(renderKnob)}</div>
              <div className="fx-companion-controls">{SCALE_ROW_2.map(renderKnob)}</div>
              <div className="hud-color-list">
                {colorFields.map(field => (
                  <div key={field.key} className="hud-color-row">
                    <span className="fx-companion-matrix-label">{field.label}</span>
                    <div className="hud-swatches">
                      {QUICK_SWATCHES.map(hex => (
                        <button
                          key={hex}
                          type="button"
                          className="hud-swatch"
                          style={{ backgroundColor: hex }}
                          aria-label={`${field.label} ${hex}`}
                          aria-pressed={current[field.key].toLowerCase() === hex}
                          onClick={() => updateParams({ [field.key]: hex })}
                        />
                      ))}
                      <input
                        type="color"
                        className="hud-color-input"
                        aria-label={`自定义${field.label}`}
                        value={current[field.key]}
                        onChange={e => updateParams({ [field.key]: e.target.value })}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </fieldset>
          </details>

          <details className="fx-companion-card">
            <summary className="fx-companion-card-head">
              <span className="fx-companion-card-title">
                <span className="fx-companion-card-code">04</span>
                <span>元素显隐开关</span>
              </span>
              <span className="fx-companion-card-code">LAYERS</span>
            </summary>
            <fieldset className="fx-companion-card-body">
              <div className="fx-companion-modifiers">
                {LAYER_TOGGLES.map(item => (
                  <TactileButton
                    key={item.key}
                    size="sm"
                    className="fx-mod-chip"
                    active={Boolean(current[item.key])}
                    led={current[item.key] ? 'green' : 'off'}
                    data-testid={`hud-toggle-${item.key}`}
                    onClick={() => updateParams({ [item.key]: !current[item.key] })}
                  >
                    {item.label}
                  </TactileButton>
                ))}
              </div>
            </fieldset>
          </details>
        </div>
      </div>

      <div className="fx-companion-footer">
        {feedback && <span className="fx-companion-feedback" role="status">{feedback}</span>}
        <div className="fx-companion-actions">
          <TactileButton
            size="sm"
            variant={effectiveScope === 'global' ? 'accent' : 'default'}
            disabled={busy}
            data-testid="hud-apply-global"
            onClick={() => void handleApply('global')}
          >
            应用到全局
          </TactileButton>
          <TactileButton
            size="sm"
            variant={effectiveScope === 'song' ? 'accent' : 'default'}
            disabled={busy || !activeSong}
            data-testid="hud-apply-song"
            onClick={() => void handleApply('song')}
          >
            应用到当前曲目
          </TactileButton>
          {effectiveScope === 'song' && songHasOverride && (
            <TactileButton
              size="sm"
              variant="ghost"
              disabled={busy}
              data-testid="hud-clear-song"
              onClick={() => void handleClearSongOverride()}
            >
              继承全局
            </TactileButton>
          )}
        </div>
        <div className="fx-companion-files">
          <TactileButton size="sm" variant="ghost" disabled={busy} data-testid="hud-reset" onClick={handleResetDefaults}>
            恢复默认
          </TactileButton>
          <TactileButton size="sm" variant="ghost" disabled={busy} onClick={() => fileInput.current?.click()}>
            导入
          </TactileButton>
          <TactileButton size="sm" variant="ghost" disabled={busy} onClick={handleExport}>
            导出
          </TactileButton>
          <input ref={fileInput} type="file" accept="application/json" hidden onChange={e => void handleImport(e)} />
        </div>
      </div>

      <button
        type="button"
        className="fx-companion-resize"
        data-testid="hud-companion-resize"
        aria-label="调整卡片副机尺寸，双击恢复默认"
        title="拖动调整卡片副机尺寸，双击恢复默认"
        onPointerDown={startResize}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onDoubleClick={resetSize}
        onKeyDown={resizeByKey}
      />
    </aside>
  );
}
