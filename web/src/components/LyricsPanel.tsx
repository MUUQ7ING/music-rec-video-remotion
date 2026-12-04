import { isPublicDemo } from '../api/publicDemo';
import { useShortcutActions } from '../state/shortcuts';
import { PanelLegend } from './ui/PanelLegend';
import { IconKey } from './ui/IconKey';
import { useEffect, useRef, useState } from 'react';
import { usePlaybackTime, useStudioStore } from '../state/useStudioStore';
import { fmtSec } from '../utils/time';
import { RotaryKnob } from './ui/RotaryKnob';
import { TactileButton } from './ui/TactileButton';
import { useWheelSteps } from './ui/useWheelSteps';

const SLOT_OFFSETS = [-1, 0, 1, 2] as const;

export function LyricsPanel({ onPreviewSeek }: { onPreviewSeek?: (seconds: number) => void }) {
  const {
    activeSong,
    lyricsLines,
    loadingLyrics,
    seekTo,
    nudgeLyricsOffset,
    resetLyricsOffset,
    alignLyricToCurrent,
    refetchLyrics,
    importLocalLyrics,
  } = useStudioStore();
  const trimCurrentSec = usePlaybackTime();

  const importInputRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [manualFocusIdx, setManualFocusIdx] = useState<number | null>(null);

  const offset = Number(activeSong?.lyrics_offset) || 0;
  const activeLyricIdx = lyricsLines.findIndex((line, idx) => {
    const start = (line.time || 0) + offset;
    const end = idx + 1 < lyricsLines.length ? (lyricsLines[idx + 1].time || 0) + offset : start + 6;
    return trimCurrentSec >= start && trimCurrentSec < end;
  });
  const offsetStr = `${offset >= 0 ? '+' : ''}${offset.toFixed(1)}s`;

  const maxIdx = Math.max(0, lyricsLines.length - 1);
  const autoFocusIdx = activeLyricIdx >= 0 ? activeLyricIdx : 0;
  const focusIdx = Math.max(0, Math.min(maxIdx, manualFocusIdx ?? autoFocusIdx));

  useEffect(() => {
    setManualFocusIdx(null);
  }, [activeLyricIdx, activeSong?.title, lyricsLines.length]);

  useWheelSteps(viewportRef, lyricsLines.length > 1, step => {
    setManualFocusIdx(prev => Math.max(0, Math.min(maxIdx, (prev ?? autoFocusIdx) + step)));
  }, `${activeSong?.title}:${activeLyricIdx}:${lyricsLines.length}`);

  useShortcutActions({
    lyricEarlier: () => nudgeLyricsOffset(-0.2),
    lyricLater: () => nudgeLyricsOffset(0.2),
    lyricReset: resetLyricsOffset,
    lyricAlign: activeLyricIdx >= 0 ? () => alignLyricToCurrent(lyricsLines[activeLyricIdx]) : undefined,
  });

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
          {!isPublicDemo && (
            <>
              <input
                ref={importInputRef}
                type="file"
                accept=".lrc"
                hidden
                data-testid="lyrics-import-input"
                onChange={event => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (file) void importLocalLyrics(file);
                }}
              />
              <IconKey
                icon="upload"
                label="导入本地 LRC 歌词"
                size="xs"
                disabled={loadingLyrics}
                data-testid="lyrics-import-btn"
                onClick={() => importInputRef.current?.click()}
              />
            </>
          )}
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

      <div ref={viewportRef} className="lyrics-scroll">
        {loadingLyrics ? (
          <div className="lyrics-empty">LOADING LYRICS...</div>
        ) : lyricsLines.length === 0 ? (
          <div className="lyrics-empty">NO LYRICS LOADED</div>
        ) : (
          SLOT_OFFSETS.map((rel, slotIdx) => {
            const lIdx = focusIdx + rel;
            const ln = lIdx >= 0 && lIdx < lyricsLines.length ? lyricsLines[lIdx] : null;
            if (!ln) {
              return <div key={`slot-${slotIdx}`} className="lyric-row lyric-row-empty" aria-hidden="true" />;
            }
            const isActive = lIdx === activeLyricIdx;
            const isPrimaryAlign = isActive || (activeLyricIdx < 0 && lIdx === 0);
            const origText = ln.orig || ln.text || '';
            return (
              <div
                key={`slot-${slotIdx}`}
                data-testid={`lyric-row-${lIdx}`}
                data-lyric-idx={lIdx}
                data-active={isActive ? 'true' : 'false'}
                className={isActive ? 'lyric-row active' : 'lyric-row'}
                onClick={() => {
                  setManualFocusIdx(null);
                  (onPreviewSeek ?? seekTo)(Math.max(0, (ln.time || 0) + offset));
                }}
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
