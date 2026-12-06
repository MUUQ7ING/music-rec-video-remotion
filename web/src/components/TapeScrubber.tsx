import { editingRatio } from './workstation3d/coordinates';
import { shortcutAria, useShortcuts } from '../state/shortcuts';
import { useEffect, useRef, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { snapTimeToBeat } from '../../../remotion/src/utils/beatAlign';
import { usePlaybackTime, useStudioStore } from '../state/useStudioStore';
import { fmtSec, parseSec } from '../utils/time';
import { IconKey } from './ui/IconKey';
import { TapeWaveform } from './TapeWaveform';
import { TactileButton } from './ui/TactileButton';

export function TapeScrubber({ previewTransport, clips }: { clips: ReactNode; previewTransport?: { playing: boolean; toggle: () => void; seek: (seconds: number) => void; currentTime: () => number } }) {
  const {
    activeClip,
    activeIdx,
    activeMediaUrl,
    activeBeatMap,
    trimTotalSec,
    isPlaying,
    trimLoopPlaying,
    setTrimLoopPlaying,
    togglePlay,
    seekTo,
    setTrimPoint,
    nudgeTrim,
    setScrubPoint,
    beginHistoryTransaction,
    commitHistoryTransaction,
  } = useStudioStore();
  const trimCurrentSec = usePlaybackTime();
  const { binding } = useShortcuts();

  const seek = previewTransport?.seek ?? seekTo;
  const playing = previewTransport?.playing ?? isPlaying;
  const trackRef = useRef<HTMLDivElement | null>(null);
  const projectedDrag = useRef<number | null>(null);
  const draggingHandleRef = useRef<'in' | 'out' | null>(null);

  const startSec = parseSec(activeClip?.start);
  const endSec = parseSec(activeClip?.end);
  const total = trimTotalSec > 0 ? trimTotalSec : Math.max(endSec, 1);

  const leftPct = Math.max(0, Math.min(100, (startSec / total) * 100));
  const rightPct = Math.max(leftPct, Math.min(100, (endSec / total) * 100));
  const headPct = Math.max(0, Math.min(100, (trimCurrentSec / total) * 100));

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const handle = draggingHandleRef.current;
      const track = trackRef.current;
      if (!handle || !track) return;
      const ratio = editingRatio(track, e, 'x');
      const rawSec = ratio * total;
      const sec = activeBeatMap && !e.altKey
        ? snapTimeToBeat(rawSec, activeBeatMap)
        : Math.round(rawSec * 10) / 10;
      setScrubPoint(handle, sec);
    };
    const onUp = () => {
      if (!draggingHandleRef.current) return;
      draggingHandleRef.current = null;
      commitHistoryTransaction();
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [activeBeatMap, commitHistoryTransaction, setScrubPoint, total]);

  useEffect(() => () => {
    if (draggingHandleRef.current) {
      draggingHandleRef.current = null;
      commitHistoryTransaction();
    }
  }, [commitHistoryTransaction]);

  const onTrackClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!trackRef.current) return;
    seek(editingRatio(trackRef.current, e, 'x') * total);
  };

  return (
    <div className="scrubber-box" data-testid="tape-scrubber">
      <div className="tape-header">
        <div className="tape-readout mono print-legend">TAPE</div>
        {clips}
      </div>
      <div
        ref={trackRef}
        className="scrubber-track"
        onClick={onTrackClick}
        onPointerDown={event => {
          if (event.button !== 0 || !event.currentTarget.closest('[data-workstation3d]') ||
              (event.target as Element).closest('.scrubber-handle')) return;
          projectedDrag.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          seek(editingRatio(event.currentTarget, event, 'x') * total);
        }}
        onPointerMove={event => {
          if (projectedDrag.current === event.pointerId) seek(editingRatio(event.currentTarget, event, 'x') * total);
        }}
        onLostPointerCapture={() => { projectedDrag.current = null; }}
      >
        <TapeWaveform index={activeIdx} mediaUrl={activeMediaUrl} duration={trimTotalSec} beatMap={activeBeatMap} />
        <div className="scrubber-ticks" />
        <div
          className="scrubber-range"
          style={{ left: `${leftPct}%`, width: `${Math.max(0.8, rightPct - leftPct)}%` }}
        />
        <div className="scrubber-head" style={{ left: `${headPct}%` }} />
        <div
          className="scrubber-handle in"
          data-testid="scrubber-handle-in"
          title={activeBeatMap ? '拖动吸附强拍 · 按住 Alt 临时关闭吸附' : undefined}
          style={{ left: `clamp(6px, ${leftPct}%, calc(100% - 6px))` }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!draggingHandleRef.current) beginHistoryTransaction();
            draggingHandleRef.current = 'in';
          }}
        >
          I
        </div>
        <div
          className="scrubber-handle out"
          data-testid="scrubber-handle-out"
          title={activeBeatMap ? '拖动吸附强拍 · 按住 Alt 临时关闭吸附' : undefined}
          style={{ left: `clamp(6px, ${rightPct}%, calc(100% - 6px))` }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!draggingHandleRef.current) beginHistoryTransaction();
            draggingHandleRef.current = 'out';
          }}
        >
          O
        </div>
      </div>

      <div className="transport-row">
        <div className="transport-btns">
          <IconKey
            icon={playing ? 'pause' : 'play'}
            label={playing ? 'Pause' : 'Play'}
            id="transport-play-key"
            data-testid="transport-play"
            aria-keyshortcuts={shortcutAria(binding('play'))}
            onClick={previewTransport?.toggle ?? (() => togglePlay())}
          />
          <IconKey
            icon="repeat"
            label="Loop"
            active={trimLoopPlaying}
            aria-pressed={trimLoopPlaying}
            data-testid="transport-loop"
            onClick={() => setTrimLoopPlaying(!trimLoopPlaying)}
          />
        </div>

        <div className="tape-points" role="group" aria-label="Trim points">
          {(['in', 'out'] as const).map(point => {
            const isIn = point === 'in';
            return (
              <div className="io-box" data-testid={`io-${point}-box`} key={point}>
                <div className="io-top">
                  <span className="io-label print-legend">{isIn ? 'IN' : 'OUT'}</span>
                  <button
                    type="button"
                    className="io-readout"
                    aria-label={isIn ? 'Jump to in point' : 'Jump to out point'}
                    title={isIn ? 'Jump to in point' : 'Jump to out point'}
                    data-testid={isIn ? 'transport-jump-in' : 'transport-jump-out'}
                    onClick={() => seek(isIn ? startSec : endSec)}
                  >
                    {fmtSec(isIn ? startSec : endSec)}
                  </button>
                </div>
                <div className="io-btns">
                  <div className="trim-nudge-keys" role="group" aria-label={isIn ? 'Nudge in point' : 'Nudge out point'}>
                    {([-1, 1] as const).map(direction => {
                      const sign = direction < 0 ? '−' : '+';
                      const label = direction < 0 ? 'Nudge earlier' : 'Nudge later';
                      return (
                        <TactileButton
                          key={direction}
                          size="xs"
                          aria-label={label}
                          title={`${label} 0.1 s · Shift: 1 s`}
                          onClick={event => nudgeTrim(point, direction * (event.shiftKey ? 1 : 0.1))}
                          onKeyDown={event => {
                            if (event.key !== 'Enter' && event.key !== ' ') return;
                            event.preventDefault();
                            event.stopPropagation();
                            nudgeTrim(point, direction * (event.shiftKey ? 1 : 0.1));
                          }}
                        >
                          {sign}
                        </TactileButton>
                      );
                    })}
                  </div>
                  <TactileButton
                    id={`trim-set-${point}-key`}
                    className="trim-set-key"
                    size="xs"
                    aria-label={isIn ? 'Set I' : 'Set O'}
                    title={isIn ? 'Set in point (I)' : 'Set out point (O)'}
                    aria-keyshortcuts={shortcutAria(binding(isIn ? 'markIn' : 'markOut'))}
                    onClick={() => setTrimPoint(point, previewTransport?.currentTime())}
                  >
                    {isIn ? 'I' : 'O'}
                  </TactileButton>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
