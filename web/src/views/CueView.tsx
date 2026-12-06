import { useState } from 'react';
import { Crosshair, Magnet } from 'lucide-react';
import { EntryCueControls } from '../components/OverlayControls';
import { RhythmControls } from '../components/RhythmStrip';
import { Bay } from '../components/ui/Bay';
import { PanelLegend } from '../components/ui/PanelLegend';
import { PresetEncoder } from '../components/ui/PresetEncoder';
import { TactileButton } from '../components/ui/TactileButton';
import { usePlaylistSegments } from '../state/usePlaylistSegments';
import type { StagePresetController, StagePresetDraft } from '../state/useStagePresetDraft';
import { useStudioStore } from '../state/useStudioStore';
import { TRANSITION_OPTIONS } from '../types/studio';
import './cue-view.css';

export interface CueViewProps {
  draft?: StagePresetDraft | null;
  onDraftChange?: StagePresetController['onDraftChange'];
  onPointerApply?: () => void;
  onSequencePreview?: (frame: number) => void;
}

export function CueView({
  draft = null,
  onDraftChange,
  onPointerApply,
  onSequencePreview,
}: CueViewProps) {
  const {
    activeSong,
    activeIdx,
    activeClipIdx,
    playlist,
    updateActiveSongField,
    alignSegmentJunction,
  } = useStudioStore();
  const [aligning, setAligning] = useState<'in' | 'out' | null>(null);

  const fps = playlist.fps || 60;
  const segments = usePlaylistSegments(fps);

  if (!activeSong) return null;

  const transitionStyle = activeSong.transition_style || 'inherit';
  const txActive = transitionStyle !== 'inherit';
  const pendingTransition = draft?.transition;

  const globalStyleValue = playlist.transition?.video_style || 'cross_dissolve';
  const globalStyleLabel =
    TRANSITION_OPTIONS.find(opt => opt.value === globalStyleValue)?.label ?? globalStyleValue;

  const entryIndex = segments.findIndex(segment => segment.songIndex === activeIdx);
  const currentSegIdx = (() => {
    const exact = segments.findIndex(
      segment => segment.songIndex === activeIdx && segment.clipIndex === activeClipIdx,
    );
    return exact >= 0 ? exact : entryIndex;
  })();
  const currentSeg = currentSegIdx >= 0 ? segments[currentSegIdx] : undefined;
  const previous = currentSegIdx > 0 ? segments[currentSegIdx - 1] : undefined;
  const nextSeg = currentSegIdx >= 0 && currentSegIdx + 1 < segments.length ? segments[currentSegIdx + 1] : undefined;
  const canPreviewTransition = entryIndex > 0 || Boolean(segments[entryIndex]?.lyricGlowFrames);

  const alignInDisabledReason = currentSegIdx <= 0
    ? '首个片段无上一段可对拍'
    : previous && previous.blackAfterFrames > 0
      ? '黑场间隔开启时无需对拍'
      : undefined;
  const alignOutDisabledReason = !nextSeg
    ? '末尾片段无下一段可对拍'
    : currentSeg && currentSeg.blackAfterFrames > 0
      ? '黑场间隔开启时无需对拍'
      : undefined;
  const alignInDisabled = Boolean(alignInDisabledReason) || aligning !== null;
  const alignOutDisabled = Boolean(alignOutDisabledReason) || aligning !== null;

  const previewTransition = () => {
    const entryFrame = segments.slice(0, entryIndex).reduce(
      (frame, segment) => frame + segment.durationFrames - segment.transitionAfterFrames + segment.blackAfterFrames,
      0,
    );
    const prevEntry = entryIndex > 0 ? segments[entryIndex - 1] : undefined;
    const leadIn = prevEntry ? Math.ceil(prevEntry.overlayAfterFrames / 2 + fps / 3) : 0;
    onSequencePreview?.(Math.max(0, entryFrame - leadIn));
  };

  const applyTransition = (value: string) => {
    updateActiveSongField('transition_style', value);
    onDraftChange?.('transition');
  };

  const handleAlignPrev = async () => {
    if (alignInDisabled || currentSegIdx <= 0) return;
    setAligning('in');
    try {
      await alignSegmentJunction(currentSegIdx - 1);
    } finally {
      setAligning(null);
    }
  };

  const handleAlignNext = async () => {
    if (alignOutDisabled || currentSegIdx < 0 || !nextSeg) return;
    setAligning('out');
    try {
      await alignSegmentJunction(currentSegIdx);
    } finally {
      setAligning(null);
    }
  };

  return (
    <div className="cue-view" data-testid="cue-view">
      <Bay
        title={<PanelLegend label="节拍与高潮" legend="Rhythm & Hook" />}
        testId="rhythm-bay"
      >
        <RhythmControls />
      </Bay>
      <EntryCueControls
        onPreview={onSequencePreview}
        transitionSlot={
          <>
            <PresetEncoder
              label="TRANSITION"
              tone="blue"
              status={txActive ? 'CUSTOM' : 'INHERIT'}
              options={[
                { value: 'inherit', label: `跟随全局：${globalStyleLabel}` },
                ...TRANSITION_OPTIONS,
              ]}
              value={transitionStyle}
              preview={draft?.transition}
              testId="fx-transition-select"
              onBrowse={value =>
                onDraftChange?.('transition', value === transitionStyle ? undefined : value)
              }
              onConfirm={(value, source) => {
                applyTransition(value);
                if (source === 'pointer') onPointerApply?.();
              }}
              onCancel={() => onDraftChange?.('transition')}
            />
            <div className="cue-transition-actions">
              <TactileButton
                size="xs"
                data-testid="cue-align-prev-btn"
                data-disabled-reason={alignInDisabledReason}
                disabled={alignInDisabled}
                aria-label="入点对拍到上一片段"
                title={alignInDisabledReason ?? `入点对拍：将「${previous?.song.title ?? '上一片段'} → ${activeSong.title}」交接对齐强拍（可撤销）`}
                onClick={() => void handleAlignPrev()}
              >
                <Magnet size={12} strokeWidth={2} aria-hidden="true" />
                <span>SYNC IN</span>
              </TactileButton>
              <TactileButton
                size="xs"
                data-testid="cue-align-next-btn"
                data-disabled-reason={alignOutDisabledReason}
                disabled={alignOutDisabled}
                aria-label="出点对拍到下一片段"
                title={alignOutDisabledReason ?? `出点对拍：将「${activeSong.title} → ${nextSeg?.song.title ?? '下一片段'}」交接对齐强拍（可撤销）`}
                onClick={() => void handleAlignNext()}
              >
                <Magnet size={12} strokeWidth={2} aria-hidden="true" />
                <span>SYNC OUT</span>
              </TactileButton>
              {canPreviewTransition && onSequencePreview && (
                <TactileButton
                  size="xs"
                  data-testid="cue-preview-transition-btn"
                  disabled={pendingTransition !== undefined}
                  onClick={previewTransition}
                  aria-label="定位到入场转场"
                  title={pendingTransition === undefined ? '跳转到当前曲目的入场转场位置预览' : '确认转场或保存后可定位'}
                >
                  <Crosshair size={12} strokeWidth={2} aria-hidden="true" />
                  <span>CUE</span>
                </TactileButton>
              )}
            </div>
          </>
        }
      />
    </div>
  );
}
