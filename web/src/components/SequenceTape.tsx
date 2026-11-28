import { useState } from 'react';
import type { expandPlaylistSegments } from '../../../remotion/src/utils/segments';
import { fmtSec } from '../utils/time';

type TapeSegment = ReturnType<typeof expandPlaylistSegments>[number] & {
  start: number;
  next: number;
};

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
      <div className="scrubber-ticks" />
      <div className="sequence-tape-progress" style={{ width: percent(shownFrame) }} />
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
  );
}
