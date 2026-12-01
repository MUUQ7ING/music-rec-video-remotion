import { editingRatio } from './workstation3d/coordinates';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ExpandedSegment } from '../../../remotion/src/utils/segments';
import { loadPreviewWaveform, type PreviewWaveform } from '../api/client';
import { useStudioStore } from '../state/useStudioStore';
import { fmtSec, parseSec } from '../utils/time';
import { TapeWaveformDisplay, type WaveformSpan } from './TapeWaveform';

type TapeSegment = ExpandedSegment & {
  start: number;
  next: number;
};

function SequenceWaveform({ segments, fps, firstFrame, endFrame }: {
  segments: TapeSegment[]; fps: number; firstFrame: number; endFrame: number;
}) {
  const { mediaVersion, mediaSyncPending } = useStudioStore();
  const sources = useMemo(() => {
    const media = new Map<number, string>();
    for (const { songIndex, song } of segments) {
      const path = song.normalized_path || song.file_path || song.audio_path;
      if (path) media.set(songIndex, path);
    }
    return JSON.stringify([...media]);
  }, [segments]);
  const requestKey = `${mediaVersion}:${sources}`;
  const [result, setResult] = useState<{ key: string; waveforms: Map<number, PreviewWaveform>; loading: boolean }>();

  useEffect(() => {
    if (mediaSyncPending || sources === '[]') return;
    const controller = new AbortController();

    async function load() {
      const waveforms = new Map<number, PreviewWaveform>();
      for (const [index] of JSON.parse(sources) as [number, string][]) {
        const waveform = await loadPreviewWaveform(index, controller.signal).catch(() => null);
        if (controller.signal.aborted) return;
        if (waveform?.bins.length && waveform.duration > 0) {
          waveforms.set(index, waveform);
          setResult({ key: requestKey, waveforms: new Map(waveforms), loading: true });
        }
      }
      setResult({ key: requestKey, waveforms, loading: false });
    }

    void load();
    return () => controller.abort();
  }, [mediaSyncPending, requestKey, sources]);

  const current = !mediaSyncPending && result?.key === requestKey ? result : undefined;
  const spans = useMemo(() => {
    const visible: WaveformSpan[] = [];
    for (const segment of segments) {
      const waveform = current?.waveforms.get(segment.songIndex);
      const start = Math.max(firstFrame, segment.start);
      const end = Math.min(endFrame, segment.next);
      if (!waveform || end <= start) continue;
      const sourceFrame = Math.max(0, Math.round(parseSec(segment.clip.start) * fps));
      visible.push({
        start: (start - firstFrame) / fps,
        end: (end - firstFrame) / fps,
        sourceStart: (sourceFrame + start - segment.start) / fps,
        waveform,
      });
    }
    return visible;
  }, [current, fps, firstFrame, endFrame, segments]);

  return <TapeWaveformDisplay
    spans={spans}
    duration={(endFrame - firstFrame) / fps}
    loading={sources !== '[]' && current?.loading !== false}
    testId="sequence-tape-waveform"
  />;
}

export function SequenceTape({ segments, fps, frames, position, selectedIndex, zoomed, onSeek }: {
  segments: TapeSegment[];
  fps: number;
  frames: number;
  position: number;
  selectedIndex: number;
  zoomed: boolean;
  onSeek: (frame: number) => void;
}) {
  const projectedDrag = useRef<number | null>(null);
  const [hoverFrame, setHoverFrame] = useState<number | null>(null);
  const selected = segments[selectedIndex];
  const zoomClip = zoomed ? selected : undefined;
  const firstFrame = zoomClip?.start ?? 0;
  const endFrame = zoomClip?.next ?? frames;
  const maxFrame = Math.max(firstFrame, endFrame - 1);
  const shownFrame = Math.max(firstFrame, Math.min(maxFrame, position));
  const frameRange = Math.max(1, maxFrame - firstFrame);
  const percent = (frame: number) => `${100 * (frame - firstFrame) / frameRange}%`;
  const describe = (frame: number) => {
    const index = segments.findIndex(segment => frame < segment.next);
    const segment = segments[index];
    if (!segment) return fmtSec(frame / fps);
    const previous = segments[index - 1];
    const transition = previous && Math.max(previous.transitionAfterFrames, previous.overlayAfterFrames);
    const inTransition = transition && frame < segment.start + transition;
    return `${fmtSec(frame / fps)} · ${segment.song.title} · Clip ${segment.clipIndex + 1}${inTransition ? ' · Transition' : ''}`;
  };

  return (
    <>
      <div className="tape-readout mono print-legend">TAPE</div>
      <div
        className="scrubber-track sequence-tape-track"
        onPointerMove={event => {
          if (event.pointerType === 'touch') return;
          const ratio = editingRatio(event.currentTarget, event, 'x');
          setHoverFrame(firstFrame + Math.round(ratio * (maxFrame - firstFrame)));
        }}
        onPointerLeave={() => setHoverFrame(null)}
      >
        <div className="sequence-segment-marks" aria-hidden="true">
          {segments.map((segment, index) => {
            if (zoomClip && index !== selectedIndex) return null;
            const transition = Math.max(segment.transitionAfterFrames, segment.overlayAfterFrames);
            return (
              <span
                key={`${segment.songIndex}-${segment.clipIndex}`}
                className="sequence-segment-mark"
                data-selected={index === selectedIndex}
                style={{ flexGrow: segment.next - segment.start }}
              >
                {transition > 0 && (
                  <span className="sequence-transition-mark" style={{ width: `${100 * transition / Math.max(1, segment.next - segment.start)}%` }} />
                )}
              </span>
            );
          })}
        </div>
        <SequenceWaveform segments={segments} fps={fps} firstFrame={firstFrame} endFrame={endFrame} />
        <div className="scrubber-ticks" aria-hidden="true" />
        <div className="scrubber-head" style={{ left: `min(${percent(shownFrame)}, calc(100% - 2px))` }} aria-hidden="true" />
        <input
          className="sequence-scrub"
          type="range"
          aria-label="Sequence playhead"
          aria-valuetext={describe(shownFrame)}
          min={firstFrame}
          max={maxFrame}
          value={shownFrame}
          onChange={event => onSeek(Number(event.target.value))}
          onPointerDown={event => {
            if (event.button !== 0 || !event.currentTarget.closest('[data-workstation3d]')) return;
            event.preventDefault();
            event.currentTarget.focus({ preventScroll: true });
            projectedDrag.current = event.pointerId;
            event.currentTarget.setPointerCapture(event.pointerId);
            onSeek(firstFrame + Math.round(editingRatio(event.currentTarget, event, 'x') * (maxFrame - firstFrame)));
          }}
          onPointerMove={event => {
            if (projectedDrag.current === event.pointerId) {
              onSeek(firstFrame + Math.round(editingRatio(event.currentTarget, event, 'x') * (maxFrame - firstFrame)));
            }
          }}
          onLostPointerCapture={() => { projectedDrag.current = null; }}
        />
        {hoverFrame !== null && hoverFrame >= firstFrame && hoverFrame <= maxFrame && (
          <output className="sequence-tape-hint" aria-hidden="true">{describe(hoverFrame)}</output>
        )}
      </div>
    </>
  );
}
