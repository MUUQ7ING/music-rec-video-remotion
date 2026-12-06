import { AlertTriangle, RotateCcw } from 'lucide-react';
import { editingRatio } from './workstation3d/coordinates';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ExpandedSegment } from '../../../remotion/src/utils/segments';
import { getBeats, loadPreviewWaveform, type PreviewWaveform } from '../api/client';
import type { BeatMap } from '../types/studio';
import type { createExternalStore } from '../state/externalStore';
import { useStudioStore } from '../state/useStudioStore';
import { fmtSec, parseSec } from '../utils/time';
import { TapeWaveformDisplay, type WaveformSpan } from './TapeWaveform';

type TapeSegment = ExpandedSegment & {
  start: number;
  next: number;
};

const beatMapCache = new Map<string, BeatMap | null>();

function parseCamelot(code: string | null | undefined): { num: number; mode: 'A' | 'B' } | null {
  if (!code) return null;
  const m = /^(\d{1,2})([AB])$/i.exec(code.trim());
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isInteger(num) || num < 1 || num > 12) return null;
  return { num, mode: m[2].toUpperCase() as 'A' | 'B' };
}

function areCamelotCompatible(c1: string | null | undefined, c2: string | null | undefined): boolean | null {
  const a = parseCamelot(c1);
  const b = parseCamelot(c2);
  if (!a || !b) return null;
  if (a.num === b.num) return true; // identical or relative major/minor
  if (a.mode === b.mode) {
    const dist = Math.abs(a.num - b.num);
    return dist === 1 || dist === 11;
  }
  return false;
}

function computeSegmentEnergy(segment: TapeSegment, beatMap: BeatMap | null | undefined): number | null {
  const energies = beatMap?.bar_energy;
  if (!Array.isArray(energies) || energies.length === 0) return null;
  const downbeats = beatMap?.downbeats;
  let sum = 0;
  let count = 0;
  if (Array.isArray(downbeats) && downbeats.length === energies.length) {
    const clipStart = parseSec(segment.clip.start);
    const clipEnd = parseSec(segment.clip.end);
    for (let i = 0; i < energies.length; i++) {
      const t = downbeats[i];
      if (t >= clipStart - 0.5 && t <= clipEnd + 0.5) {
        sum += energies[i];
        count += 1;
      }
    }
  }
  if (count === 0) {
    for (let i = 0; i < energies.length; i++) {
      sum += energies[i];
      count += 1;
    }
  }
  return count > 0 ? Math.max(0, Math.min(1, sum / count)) : null;
}

function getJunctionCompatibilityWarning(
  segA: TapeSegment,
  segB: TapeSegment,
  mapA: BeatMap | null | undefined,
  mapB: BeatMap | null | undefined,
): string | null {
  if (segA.songIndex === segB.songIndex) return null;
  const reasons: string[] = [];
  const bpmA = segA.song.bpm ?? (mapA && mapA.bpm > 0 ? mapA.bpm : null);
  const bpmB = segB.song.bpm ?? (mapB && mapB.bpm > 0 ? mapB.bpm : null);
  if (bpmA && bpmB && bpmA > 0 && bpmB > 0) {
    const diffRatio = Math.abs(bpmA - bpmB) / Math.min(bpmA, bpmB);
    if (diffRatio > 0.08) {
      reasons.push(`BPM 差 ${Math.round(diffRatio * 100)}% (${Math.round(bpmA)}→${Math.round(bpmB)})`);
    }
  }
  const camA = mapA?.key?.camelot ?? null;
  const camB = mapB?.key?.camelot ?? null;
  if (areCamelotCompatible(camA, camB) === false) {
    reasons.push(`调性跳变 (${camA}→${camB})`);
  }
  return reasons.length > 0 ? reasons.join(' · ') : null;
}

function useSequenceBeatMaps(segments: TapeSegment[]): Map<number, BeatMap | null> {
  const { mediaVersion, mediaSyncPending } = useStudioStore();
  const targets = useMemo(() => {
    const seen = new Map<number, string>();
    for (const { songIndex, song } of segments) {
      if (seen.has(songIndex)) continue;
      if (song.has_beat === false && !song.beat_path) continue;
      seen.set(songIndex, `${mediaVersion}:${songIndex}:${song.beat_path || ''}`);
    }
    return JSON.stringify([...seen]);
  }, [mediaVersion, segments]);

  const [beatMaps, setBeatMaps] = useState<Map<number, BeatMap | null>>(() => new Map());

  useEffect(() => {
    if (mediaSyncPending || targets === '[]') return;
    const entries = JSON.parse(targets) as [number, string][];
    const initial = new Map<number, BeatMap | null>();
    const missing: [number, string][] = [];
    for (const [songIndex, cacheKey] of entries) {
      if (beatMapCache.has(cacheKey)) {
        initial.set(songIndex, beatMapCache.get(cacheKey) ?? null);
      } else {
        missing.push([songIndex, cacheKey]);
      }
    }
    setBeatMaps(initial);
    if (missing.length === 0) return;

    const controller = new AbortController();
    async function load() {
      const next = new Map(initial);
      const concurrency = Math.min(4, missing.length);
      let cursor = 0;
      const worker = async () => {
        while (cursor < missing.length) {
          const [songIndex, cacheKey] = missing[cursor++];
          const bm = await getBeats(songIndex, controller.signal).catch(() => null);
          if (controller.signal.aborted) return;
          beatMapCache.set(cacheKey, bm);
          next.set(songIndex, bm);
          setBeatMaps(new Map(next));
        }
      };
      await Promise.all(Array.from({ length: concurrency }, () => worker()));
    }
    void load();
    return () => controller.abort();
  }, [mediaSyncPending, targets]);

  return beatMaps;
}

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
  const { alignSegmentJunction, alignAllJunctions } = useStudioStore();
  const beatMaps = useSequenceBeatMaps(segments);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const projectedDrag = useRef<number | null>(null);
  const [hoverFrame, setHoverFrame] = useState<number | null>(null);
  const [viewWindow, setViewWindow] = useState<{ start: number; end: number } | null>(null);
  const [aligning, setAligning] = useState(false);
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

  const visibleJunctions = useMemo(() => {
    const items: Array<{ index: number; frame: number; label: string; warning: string | null }> = [];
    for (let i = 0; i < segments.length - 1; i++) {
      const segA = segments[i];
      const segB = segments[i + 1];
      if (!segA || !segB || segA.blackAfterFrames > 0) continue;
      const junctionFrame = segA.revealFrame ?? segA.next;
      if (junctionFrame < firstFrame || junctionFrame > endFrame) continue;
      const warning = getJunctionCompatibilityWarning(
        segA,
        segB,
        beatMaps.get(segA.songIndex),
        beatMaps.get(segB.songIndex),
      );
      items.push({
        index: i,
        frame: junctionFrame,
        label: `${segA.song.title} → ${segB.song.title}`,
        warning,
      });
    }
    return items;
  }, [beatMaps, endFrame, firstFrame, segments]);

  const energyArcItems = useMemo(() => {
    const items: Array<{
      key: string;
      span: number;
      selected: boolean;
      energy: number | null;
      bpm: number | null;
      camelot: string | null;
      title: string;
    }> = [];
    let hasAnyMeta = false;
    for (let index = 0; index < segments.length; index++) {
      const segment = segments[index];
      if (zoomClip && index !== selectedIndex) continue;
      const visStart = Math.max(firstFrame, segment.start);
      const visEnd = Math.min(endFrame, segment.next);
      if (visEnd <= visStart) continue;
      const bm = beatMaps.get(segment.songIndex);
      const energy = computeSegmentEnergy(segment, bm);
      const bpm = segment.song.bpm ?? (bm && bm.bpm > 0 ? bm.bpm : null);
      const camelot = bm?.key?.camelot ?? null;
      if (energy !== null || bpm !== null || camelot !== null) hasAnyMeta = true;
      const tipParts = [segment.song.title];
      if (bpm !== null) tipParts.push(`${bpm.toFixed(1)} BPM`);
      if (camelot && bm?.key) tipParts.push(`${camelot} (${bm.key.tonic} ${bm.key.mode})`);
      if (energy !== null) tipParts.push(`能量 ${Math.round(energy * 100)}%`);
      items.push({
        key: `${segment.songIndex}-${segment.clipIndex}`,
        span: visEnd - visStart,
        selected: index === selectedIndex,
        energy,
        bpm,
        camelot,
        title: tipParts.join(' · '),
      });
    }
    return hasAnyMeta ? items : [];
  }, [beatMaps, endFrame, firstFrame, segments, selectedIndex, zoomClip]);

  const handleAlignOne = async (index: number) => {
    if (aligning) return;
    setAligning(true);
    try {
      await alignSegmentJunction(index);
    } finally {
      setAligning(false);
    }
  };

  const handleAlignAll = async () => {
    if (aligning) return;
    setAligning(true);
    try {
      await alignAllJunctions();
    } finally {
      setAligning(false);
    }
  };

  return (
    <>
      <div className="tape-readout mono print-legend" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span>TAPE</span>
        {wheelZoom > 1.05 && (
          <button
            type="button"
            className="mono"
            data-testid="sequence-tape-zoom-reset"
            title="点击恢复 1× 全览（滚轮缩放，Shift+滚轮平移）"
            onClick={() => setViewWindow(null)}
            style={{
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
        {segments.length > 1 && (
          <button
            type="button"
            className="mono"
            data-testid="align-all-junctions-btn"
            title="将所有交接点对齐到前后两首歌的强拍（单次可撤销）"
            disabled={aligning}
            onClick={() => void handleAlignAll()}
            style={{
              marginLeft: 'auto',
              padding: '1px 7px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              border: '1px solid var(--border-strong)',
              borderRadius: 3,
              background: 'transparent',
              color: 'inherit',
              fontSize: 10,
              cursor: aligning ? 'wait' : 'pointer',
              opacity: aligning ? 0.6 : 1,
            }}
          >
            全部交接对拍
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
      {energyArcItems.length > 0 && (
        <div
          className="sequence-energy-arc mono"
          data-testid="sequence-energy-arc"
          style={{
            display: 'flex',
            gap: 2,
            height: 20,
            marginTop: 3,
          }}
        >
          {energyArcItems.map((item) => (
            <div
              key={item.key}
              title={item.title}
              data-selected={item.selected}
              style={{
                position: 'relative',
                flexGrow: item.span,
                flexBasis: 0,
                minWidth: 0,
                overflow: 'hidden',
                borderRadius: 2,
                border: item.selected
                  ? '1px solid var(--accent, #f59e0b)'
                  : '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
                background: 'rgba(128, 128, 128, 0.08)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 4px',
              }}
            >
              {item.energy !== null && (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: `${Math.max(12, Math.round(item.energy * 100))}%`,
                    background: 'var(--accent, #f59e0b)',
                    opacity: item.selected ? 0.34 : 0.2,
                    pointerEvents: 'none',
                  }}
                />
              )}
              <span
                style={{
                  position: 'relative',
                  fontSize: 9,
                  lineHeight: '14px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  opacity: 0.85,
                }}
              >
                {item.bpm !== null ? `${Math.round(item.bpm)}` : ''}
                {item.bpm !== null && item.camelot ? ' · ' : ''}
                {item.camelot ?? ''}
              </span>
            </div>
          ))}
        </div>
      )}
      {visibleJunctions.length > 0 && (
        <div
          className="sequence-junction-bar"
          data-testid="sequence-junction-bar"
          style={{
            position: 'relative',
            height: 20,
            marginTop: 4,
          }}
        >
          {visibleJunctions.map((j) => (
            <span
              key={j.index}
              style={{
                position: 'absolute',
                left: `clamp(18px, ${percent(j.frame)}, calc(100% - 18px))`,
                top: 0,
                transform: 'translateX(-50%)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                whiteSpace: 'nowrap',
              }}
            >
              <button
                type="button"
                className="mono"
                data-testid={`align-junction-btn-${j.index}`}
                title={`交接 ${j.index + 1} 对拍：${j.label}`}
                disabled={aligning}
                onClick={() => void handleAlignOne(j.index)}
                style={{
                  padding: '1px 5px',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 3,
                  background: 'var(--panel-bg, transparent)',
                  color: 'inherit',
                  fontSize: 10,
                  lineHeight: '14px',
                  whiteSpace: 'nowrap',
                  cursor: aligning ? 'wait' : 'pointer',
                  opacity: aligning ? 0.6 : 0.9,
                }}
              >
                对拍
              </button>
              {j.warning && (
                <span
                  data-testid={`junction-compat-warn-${j.index}`}
                  title={`交接提示（仅供参考）：${j.warning}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '1px 3px',
                    borderRadius: 3,
                    border: '1px solid rgba(234, 179, 8, 0.65)',
                    background: 'rgba(234, 179, 8, 0.16)',
                    color: '#eab308',
                    fontSize: 10,
                    lineHeight: '14px',
                  }}
                >
                  <AlertTriangle size={10} strokeWidth={2.2} aria-hidden="true" />
                </span>
              )}
            </span>
          ))}
        </div>
      )}
    </>
  );
}
