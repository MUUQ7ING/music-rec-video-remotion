import { useShortcutActions } from '../state/shortcuts';
import { PanelLegend } from './ui/PanelLegend';
import { IconKey } from './ui/IconKey';
import { useEffect, useRef } from 'react';
import { usePlaybackTime, useStudioStore } from '../state/useStudioStore';
import { fmtSec } from '../utils/time';
import { RotaryKnob } from './ui/RotaryKnob';
import { TactileButton } from './ui/TactileButton';

export function LyricsPanel({ onPreviewSeek }: { onPreviewSeek?: (seconds: number) => void }) {
  const {
    activeSong,
    lyricsLines,
    loadingLyrics,
    isPlaying,
    seekTo,
    nudgeLyricsOffset,
    resetLyricsOffset,
    alignLyricToCurrent,
    refetchLyrics,
  } = useStudioStore();
  const trimCurrentSec = usePlaybackTime();

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const offset = Number(activeSong?.lyrics_offset) || 0;
  const activeLyricIdx = lyricsLines.findIndex((line, idx) => {
    const start = (line.time || 0) + offset;
    const end = idx + 1 < lyricsLines.length ? (lyricsLines[idx + 1].time || 0) + offset : start + 6;
    return trimCurrentSec >= start && trimCurrentSec < end;
  });
  const offsetStr = `${offset >= 0 ? '+' : ''}${offset.toFixed(1)}s`;

  useShortcutActions({
    lyricEarlier: () => nudgeLyricsOffset(-0.2),
    lyricLater: () => nudgeLyricsOffset(0.2),
    lyricReset: resetLyricsOffset,
    lyricAlign: activeLyricIdx >= 0 ? () => alignLyricToCurrent(lyricsLines[activeLyricIdx]) : undefined,
  });

  const follow = isPlaying || onPreviewSeek !== undefined;

  useEffect(() => {
    if (!follow || activeLyricIdx < 0) return;
    const container = scrollRef.current;
    if (!container) return;
    const row = container.querySelector(`[data-lyric-idx="${activeLyricIdx}"]`);
    if (row) {
      row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [activeLyricIdx, follow]);

  return (
    <section className="panel-box lyrics-col" data-testid="lyrics-panel">
      <div className="panel-head lyrics-head">
        <PanelLegend label="歌词" legend="Lyrics" printLegend />
        <div className="panel-head-group lyrics-toolbar">
          <span className="lyrics-offset-val" data-testid="lyrics-offset-readout">{offsetStr}</span>
          <RotaryKnob
            compact
            hideValue
            label="Lyrics offset"
            tone="green"
            min={-Math.max(5, Math.ceil(Math.abs(offset)))}
            max={Math.max(5, Math.ceil(Math.abs(offset)))}
            step={0.1}
            unit="s"
            value={offset}
            defaultValue={0}
            onChange={value => nudgeLyricsOffset(value - offset)}
          />
          <TactileButton
            size="xs"
            data-testid="lyrics-offset-minus"
            aria-label="Lyrics earlier 0.2s"
            title="-0.2s"
            onClick={() => nudgeLyricsOffset(-0.2)}
          >
            −
          </TactileButton>
          <TactileButton
            size="xs"
            data-testid="lyrics-offset-plus"
            aria-label="Lyrics later 0.2s"
            title="+0.2s"
            onClick={() => nudgeLyricsOffset(0.2)}
          >
            +
          </TactileButton>
          <TactileButton
            size="xs"
            data-testid="lyrics-offset-reset"
            aria-label="Reset lyrics offset"
            title="Reset (0s)"
            onClick={() => resetLyricsOffset()}
          >
            0
          </TactileButton>
          <IconKey
            icon="reload"
            label="Fetch lyrics"
            size="xs"
            disabled={loadingLyrics}
            data-testid="lyrics-fetch-btn"
            onClick={() => refetchLyrics()}
          />
        </div>
      </div>

      <div ref={scrollRef} className="lyrics-scroll">
        {loadingLyrics ? (
          <div className="lyrics-empty">LOADING LYRICS...</div>
        ) : lyricsLines.length === 0 ? (
          <div className="lyrics-empty">NO LYRICS LOADED</div>
        ) : (
          lyricsLines.map((ln, lIdx) => {
            const isActive = lIdx === activeLyricIdx;
            const isPrimaryAlign = isActive || (activeLyricIdx < 0 && lIdx === 0);
            const origText = ln.orig || ln.text || '';
            return (
              <div
                key={`${lIdx}-${ln.time}`}
                data-testid={`lyric-row-${lIdx}`}
                data-lyric-idx={lIdx}
                data-active={isActive ? 'true' : 'false'}
                className={isActive ? 'lyric-row active' : 'lyric-row'}
                onClick={() => (onPreviewSeek ?? seekTo)(Math.max(0, (ln.time || 0) + offset))}
              >
                <span className="lyric-time">{fmtSec(ln.time || 0)}</span>
                <div className="lyric-text">
                  <div className="lyric-orig">{origText}</div>
                  {ln.trans ? <div className="lyric-trans">{ln.trans}</div> : null}
                </div>
                <IconKey
                  icon="align"
                  label="Align lyric to playhead"
                  size="xs"
                  data-testid={isPrimaryAlign ? 'lyrics-align-btn' : `lyrics-align-btn-${lIdx}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    alignLyricToCurrent(ln);
                  }}
                />
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
