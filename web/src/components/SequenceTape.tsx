import { RotateCcw } from 'lucide-react';
import { editingRatio } from './workstation3d/coordinates';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ExpandedSegment } from '../../../remotion/src/utils/segments';
import { loadPreviewWaveform, type PreviewWaveform } from '../api/client';
import type { createExternalStore } from '../state/externalStore';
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
      const items = JSON.parse(sources) as [number, string][];
      const concurrency = Math.min(4, items.length);
      let cursor = 0;
      const worker = async () => {
        while (cursor < items.length) {
          const [index] = items[cursor++];
          const waveform = await loadPreviewWaveform(index, controller.signal).catch(() => null);
          if (controller.signal.aborted) return;
          if (waveform?.bins.length && waveform.duration > 0) {
            waveforms.set(index, waveform);
            setResult({ key: requestKey, waveforms: new Map(waveforms), loading: true });
          }
        }
      };
      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      if (controller.signal.aborted) return;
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

export function SequenceTape({ segments, fps, frames, positionStore, selectedIndex, zoomed, onSeek }: {
  segments: TapeSegment[];
  fps: number;
  frames: number;
  positionStore: ReturnType<typeof createExternalStore<number>>;
  selectedIndex: number;
  zoomed: boolean;
  onSeek: (frame: number) => void;
}) {
  const position = useSyncExternalStore(positionStore.subscribe, positionStore.getSnapshot);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const projectedDrag = useRef<number | null>(null);
  const [hoverFrame, setHoverFrame] = useState<number | null>(null);
  const [viewWindow, setViewWindow] = useState<{ start: number; end: number } | null>(null);
  const selected = segments[selectedIndex];
  const zoomClip = zoomed ? selected : undefined;

  useEffect(() => {
    setViewWindow(null);
  }, [zoomed, frames]);

  const baseFirst = zoomClip?.start ?? 0;
  const baseEnd = zoomClip?.next ?? frames;
  const firstFrame = viewWindow ? Math.max(baseFirst, Math.min(baseEnd - 1, Math.round(viewWindow.start))) : baseFirst;
  const endFrame = viewWindow ? Math.max(firstFrame + 1, Math.min(baseEnd, Math.round(viewWindow.end))) : baseEnd;
  const maxFrame = Math.max(firstFrame, endFrame - 1);
  const shownFrame = Math.max(firstFrame, Math.min(maxFrame, position));
  const frameRange = Math.max(1, maxFrame - firstFrame);
  const baseSpan = Math.max(1, baseEnd - baseFirst);
  const wheelZoom = baseSpan / Math.max(1, endFrame - firstFrame);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (baseSpan <= 1) return;
      event.preventDefault();
      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey;
      const ratio = editingRatio(el, event, 'x');
      setViewWindow(prev => {
        const curStart = prev ? prev.start : baseFirst;
        const curEnd = prev ? prev.end : baseEnd;
        const curSpan = Math.max(1, curEnd - curStart);
        if (horizontal) {
          if (curSpan >= baseSpan) return prev;
          const rawDelta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
          const width = Math.max(1, el.getBoundingClientRect().width);
          const shift = (rawDelta / width) * curSpan * 1.25;
          const nextStart = Math.max(baseFirst, Math.min(baseEnd - curSpan, curStart + shift));
          return { start: nextStart, end: nextStart + curSpan };
        }
        const factor = Math.exp(Math.max(-0.55, Math.min(0.55, event.deltaY * 0.0025)));
        const minSpan = Math.min(baseSpan, Math.max(fps * 2, Math.round(baseSpan / 80)));
        const nextSpan = Math.max(minSpan, Math.min(baseSpan, curSpan * factor));
        if (nextSpan >= baseSpan * 0.995) return null;
        const anchor = curStart + ratio * curSpan;
        const nextStart = Math.max(baseFirst, Math.min(baseEnd - nextSpan, anchor - ratio * nextSpan));
        return { start: nextStart, end: nextStart + nextSpan };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [baseEnd, baseFirst, baseSpan, fps]);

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
      <div className="tape-readout mono print-legend">
        TAPE
        {wheelZoom > 1.05 && (
          <button
            type="button"
            className="mono"
            data-testid="sequence-tape-zoom-reset"
            title="点击恢复 1× 全览（滚轮缩放，Shift+滚轮平移）"
            onClick={() => setViewWindow(null)}
            style={{
              marginLeft: 8,
              padding: '0 5px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              border: '1px solid var(--border-strong)',
              borderRadius: 3,
              background: 'transparent',
              color: 'inherit',
              fontSize: 10,
              cursor: 'pointer',
            }}
          >
            <span>{wheelZoom.toFixed(1)}x</span>
            <RotateCcw size={10} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>
      <div
        ref={trackRef}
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
            const visStart = Math.max(firstFrame, segment.start);
            const visEnd = Math.min(endFrame, segment.next);
            if (visEnd <= visStart) return null;
            const transition = Math.max(segment.transitionAfterFrames, segment.overlayAfterFrames);
            const transStart = segment.next - transition;
            const visTrans = transition > 0 ? Math.max(0, visEnd - Math.max(visStart, transStart)) : 0;
            return (
              <span
                key={`${segment.songIndex}-${segment.clipIndex}`}
                className="sequence-segment-mark"
                data-selected={index === selectedIndex}
                style={{ flexGrow: visEnd - visStart }}
              >
                {visTrans > 0 && (
                  <span className="sequence-transition-mark" style={{ width: `${100 * visTrans / Math.max(1, visEnd - visStart)}%` }} />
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
