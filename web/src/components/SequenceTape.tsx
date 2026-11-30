import { useEffect, useMemo, useState } from 'react';
import type { ExpandedSegment } from '../../../remotion/src/utils/segments';
import { loadPreviewWaveform, type PreviewWaveform } from '../api/client';
import { useStudioStore } from '../state/useStudioStore';
import { fmtSec, parseSec } from '../utils/time';
import { drawTapePeak, TapeWaveformDisplay } from './TapeWaveform';

type TapeSegment = ExpandedSegment & {
  start: number;
  next: number;
};

function SequenceWaveform({ segments, fps, frames }: { segments: TapeSegment[]; fps: number; frames: number }) {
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
        if (waveform?.peaks.length && waveform.duration > 0) {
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
  const drawing = useMemo(() => {
    if (!current || frames <= 0) return '';
    const paths: string[] = [];
    for (const segment of segments) {
      const waveform = current.waveforms.get(segment.songIndex);
      if (!waveform) continue;

      const start = Math.max(0, Math.round(parseSec(segment.clip.start) * fps)) / fps;
      const end = Math.min(waveform.duration, start + (segment.next - segment.start) / fps);
      if (end <= start) continue;

      const binSeconds = waveform.duration / waveform.peaks.length;
      const first = Math.floor(start / binSeconds);
      const last = Math.min(waveform.peaks.length, Math.ceil(end / binSeconds));
      for (let bin = first; bin < last; bin += 1) {
        const center = (Math.max(start, bin * binSeconds) + Math.min(end, (bin + 1) * binSeconds)) / 2;
        const frame = segment.start + (center - start) * fps;
        paths.push(drawTapePeak(frame / frames, waveform.peaks[bin]));
      }
    }
    return paths.join(' ');
  }, [current, fps, frames, segments]);

  const state = drawing ? 'ready' : sources !== '[]' && current?.loading !== false ? 'loading' : 'empty';
  return <TapeWaveformDisplay drawing={drawing} state={state} testId="sequence-tape-waveform" />;
}

export function SequenceTape({ segments, fps, frames, position, selectedIndex, onSeek }: {
  segments: TapeSegment[];
  fps: number;
  frames: number;
  position: number;
  selectedIndex: number;
  onSeek: (frame: number) => void;
}) {
  const [hoverFrame, setHoverFrame] = useState<number | null>(null);
  const maxFrame = Math.max(0, frames - 1);
  const shownFrame = Math.min(maxFrame, position);
  const percent = (frame: number) => `${100 * frame / Math.max(1, maxFrame)}%`;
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
      <div className="tape-readout mono">
        <span>TAPE</span>
        <span>{fmtSec(shownFrame / fps)} / {fmtSec(frames / fps)}</span>
      </div>
      <div
        className="scrubber-track sequence-tape-track"
        onPointerMove={event => {
          if (event.pointerType === 'touch') return;
          const bounds = event.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (event.clientX - bounds.left) / Math.max(1, bounds.width)));
          setHoverFrame(Math.round(ratio * maxFrame));
        }}
        onPointerLeave={() => setHoverFrame(null)}
      >
        <div className="sequence-segment-marks" aria-hidden="true">
          {segments.map((segment, index) => {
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
        <SequenceWaveform segments={segments} fps={fps} frames={frames} />
        <div className="scrubber-ticks" aria-hidden="true" />
        <div className="scrubber-head" style={{ left: `min(${percent(shownFrame)}, calc(100% - 2px))` }} aria-hidden="true" />
        <input
          className="sequence-scrub"
          type="range"
          aria-label="Sequence playhead"
          aria-valuetext={describe(shownFrame)}
          min={0}
          max={maxFrame}
          value={shownFrame}
          onChange={event => onSeek(Number(event.target.value))}
        />
        {hoverFrame !== null && (
          <output className="sequence-tape-hint" aria-hidden="true">{describe(hoverFrame)}</output>
        )}
      </div>
    </>
  );
}
