import { useEffect, useMemo, useRef, useState } from 'react';
import { loadPreviewWaveform, type PreviewWaveform } from '../api/client';
import type { BeatMap } from '../types/studio';

interface TapeWaveformProps {
  index: number;
  mediaUrl: string;
  duration: number;
  beatMap?: BeatMap | null;
}

export interface WaveformSpan {
  start: number;
  end: number;
  sourceStart: number;
  waveform: PreviewWaveform;
}

export function TapeWaveformDisplay({ spans, duration, loading, testId, beatMap }: {
  spans: WaveformSpan[];
  duration: number;
  loading: boolean;
  testId: string;
  beatMap?: BeatMap | null;
}) {
  const bounds = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ columns: 0, widthPx: 0 });
  const { columns, widthPx } = size;

  useEffect(() => {
    const element = bounds.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const widthPx = entry.contentRect.width;
      setSize({ columns: Math.max(1, Math.floor(widthPx / 3)), widthPx });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const drawing = useMemo(() => {
    if (!columns || duration <= 0 || !spans.length) return null;
    const step = duration / columns;
    const samples = Array.from({ length: columns }, () => ({ min: 1, max: -1, energy: 0, rmsTime: 0 }));
    for (const { start, end, sourceStart, waveform } of spans) {
      const binSize = waveform.bin_seconds;
      if (!(binSize > 0)) continue;
      const from = Math.max(0, Math.floor(start / step));
      const to = Math.min(columns, Math.ceil(end / step));
      for (let column = from; column < to; column += 1) {
        const low = sourceStart + Math.max(0, column * step - start);
        const high = Math.min(waveform.duration, sourceStart + Math.min(end - start, (column + 1) * step - start));
        const first = Math.max(0, Math.floor(low / binSize));
        const last = Math.min(waveform.bins.length, Math.ceil(high / binSize));
        const sample = samples[column];
        for (let bin = first; bin < last; bin += 1) {
          const overlap = Math.min(high, (bin + 1) * binSize) - Math.max(low, bin * binSize);
          if (overlap <= 0) continue;
          const [min, max, rms] = waveform.bins[bin];
          sample.min = Math.min(sample.min, min);
          sample.max = Math.max(sample.max, max);
          if (rms !== null) {
            sample.energy += rms * rms * overlap;
            sample.rmsTime += overlap;
          }
        }
      }
    }

    const peaks: string[] = [];
    const rms: string[] = [];
    const gaps: string[] = [];
    samples.forEach((sample, column) => {
      const x = ((column + 0.5) * 1000 / columns).toFixed(2);
      if (sample.max < sample.min) {
        gaps.push(`M${x},20V21`);
        return;
      }
      peaks.push(`M${x},${(20 - sample.max * 17).toFixed(2)}V${(20 - sample.min * 17).toFixed(2)}`);
      if (sample.rmsTime) {
        const level = Math.max(0.5, Math.sqrt(sample.energy / sample.rmsTime) * 17);
        rms.push(`M${x},${(20 - level).toFixed(2)}V${(20 + level).toFixed(2)}`);
      }
    });
    return peaks.length ? { peaks: peaks.join(' '), rms: rms.join(' '), gaps: gaps.join(' ') } : null;
  }, [spans, columns, duration]);

  const beatGrid = useMemo(() => {
    if (!beatMap || duration <= 0 || widthPx <= 0) return null;
    const beats = Array.isArray(beatMap.beats) ? beatMap.beats : [];
    const downbeats = Array.isArray(beatMap.downbeats) ? beatMap.downbeats : [];
    const phrases = Array.isArray(beatMap.phrases) ? beatMap.phrases : [];
    const drops = Array.isArray(beatMap.drops) ? beatMap.drops : [];
    if (!beats.length && !downbeats.length && !phrases.length && !drops.length) return null;

    const secPerBeat = beatMap.bpm > 0
      ? 60 / beatMap.bpm
      : beats.length >= 2
        ? (beats[beats.length - 1] - beats[0]) / (beats.length - 1)
        : 0;
    const pxPerBeat = secPerBeat > 0 ? (secPerBeat / duration) * widthPx : 0;
    const showRegularBeats = pxPerBeat >= 4;

    const downbeatKeys = new Set(downbeats.map(t => Math.round(t * 100)));
    const regularPaths: string[] = [];
    if (showRegularBeats) {
      for (const t of beats) {
        if (t < 0 || t > duration) continue;
        const key = Math.round(t * 100);
        if (downbeatKeys.has(key) || downbeatKeys.has(key - 1) || downbeatKeys.has(key + 1)) continue;
        const x = ((t / duration) * 1000).toFixed(2);
        regularPaths.push(`M${x},4V40`);
      }
    }

    const downbeatPaths: string[] = [];
    for (const t of downbeats) {
      if (t < 0 || t > duration) continue;
      const x = ((t / duration) * 1000).toFixed(2);
      downbeatPaths.push(`M${x},0V40`);
    }

    const phraseBands: Array<{ x: number; width: number; alt: boolean }> = [];
    const validPhrases = phrases.filter(t => t >= 0 && t < duration);
    for (let i = 0; i < validPhrases.length; i += 1) {
      const startT = validPhrases[i];
      const endT = i + 1 < validPhrases.length ? validPhrases[i + 1] : duration;
      if (endT <= startT) continue;
      phraseBands.push({
        x: (startT / duration) * 1000,
        width: ((endT - startT) / duration) * 1000,
        alt: i % 2 === 1,
      });
    }

    const halfW = Math.max(1.5, (3.5 / widthPx) * 1000);
    const dropPaths: string[] = [];
    for (const t of drops) {
      if (t < 0 || t > duration) continue;
      const x = (t / duration) * 1000;
      dropPaths.push(`M${(x - halfW).toFixed(2)},0L${(x + halfW).toFixed(2)},0L${x.toFixed(2)},5.5Z`);
    }

    if (!regularPaths.length && !downbeatPaths.length && !phraseBands.length && !dropPaths.length) {
      return null;
    }

    return {
      beats: regularPaths.join(' '),
      downbeats: downbeatPaths.join(' '),
      phraseBands,
      drops: dropPaths.join(' '),
    };
  }, [beatMap, duration, widthPx]);

  const state = drawing ? 'ready' : loading ? 'loading' : 'empty';
  return (
    <div className="tape-waveform" ref={bounds} data-testid={testId} data-state={state} aria-hidden="true">
      {drawing ? (
        <svg viewBox="0 0 1000 40" preserveAspectRatio="none">
          {beatGrid && (
            <g className="tape-beat-grid" data-testid="tape-beat-grid">
              {beatGrid.phraseBands.map((band, i) => (
                <rect
                  key={i}
                  className={band.alt ? 'beat-grid-phrase alt' : 'beat-grid-phrase'}
                  x={band.x}
                  y={0}
                  width={band.width}
                  height={40}
                />
              ))}
              {beatGrid.beats && <path className="beat-grid-beats" d={beatGrid.beats} />}
              {beatGrid.downbeats && <path className="beat-grid-downbeats" d={beatGrid.downbeats} />}
              {beatGrid.drops && <path className="beat-grid-drops" d={beatGrid.drops} />}
            </g>
          )}
          <path className="tape-waveform-peaks" d={drawing.peaks} />
          <path d={drawing.rms} />
          <path className="tape-waveform-gaps" d={drawing.gaps} />
        </svg>
      ) : (
        <>
          {beatGrid && (
            <svg className="tape-beat-grid-overlay" viewBox="0 0 1000 40" preserveAspectRatio="none" data-testid="tape-beat-grid">
              {beatGrid.phraseBands.map((band, i) => (
                <rect
                  key={i}
                  className={band.alt ? 'beat-grid-phrase alt' : 'beat-grid-phrase'}
                  x={band.x}
                  y={0}
                  width={band.width}
                  height={40}
                />
              ))}
              {beatGrid.beats && <path className="beat-grid-beats" d={beatGrid.beats} />}
              {beatGrid.downbeats && <path className="beat-grid-downbeats" d={beatGrid.downbeats} />}
              {beatGrid.drops && <path className="beat-grid-drops" d={beatGrid.drops} />}
            </svg>
          )}
          <span>{loading ? 'Reading audio…' : 'No waveform'}</span>
        </>
      )}
    </div>
  );
}

export function TapeWaveform({ index, mediaUrl, duration, beatMap }: TapeWaveformProps) {
  const [result, setResult] = useState<{ key: string; waveform: PreviewWaveform | null }>();
  const key = `${index}:${mediaUrl}`;
  const current = result?.key === key ? result : undefined;

  useEffect(() => {
    if (!mediaUrl) return;
    const controller = new AbortController();
    loadPreviewWaveform(index, controller.signal)
      .catch(() => null)
      .then(waveform => {
        if (!controller.signal.aborted) setResult({ key, waveform });
      });
    return () => controller.abort();
  }, [index, key, mediaUrl]);

  const spans = useMemo(() => current?.waveform?.bins.length
    ? [{ start: 0, end: Math.min(duration, current.waveform.duration), sourceStart: 0, waveform: current.waveform }]
    : [], [current, duration]);

  return (
    <TapeWaveformDisplay
      spans={spans}
      duration={duration}
      loading={Boolean(mediaUrl && !current)}
      testId="tape-waveform"
      beatMap={beatMap}
    />
  );
}
