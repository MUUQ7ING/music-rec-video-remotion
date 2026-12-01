import { useEffect, useMemo, useRef, useState } from 'react';
import { loadPreviewWaveform, type PreviewWaveform } from '../api/client';

interface TapeWaveformProps {
  index: number;
  mediaUrl: string;
  duration: number;
}

export interface WaveformSpan {
  start: number;
  end: number;
  sourceStart: number;
  waveform: PreviewWaveform;
}

export function TapeWaveformDisplay({ spans, duration, loading, testId }: {
  spans: WaveformSpan[];
  duration: number;
  loading: boolean;
  testId: string;
}) {
  const bounds = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(0);

  useEffect(() => {
    const element = bounds.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setColumns(Math.max(1, Math.floor(entry.contentRect.width / 3)));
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

  const state = drawing ? 'ready' : loading ? 'loading' : 'empty';
  return (
    <div className="tape-waveform" ref={bounds} data-testid={testId} data-state={state} aria-hidden="true">
      {drawing ? (
        <svg viewBox="0 0 1000 40" preserveAspectRatio="none">
          <path className="tape-waveform-peaks" d={drawing.peaks} />
          <path d={drawing.rms} />
          <path className="tape-waveform-gaps" d={drawing.gaps} />
        </svg>
      ) : (
        <span>{loading ? 'Reading audio…' : 'No waveform'}</span>
      )}
    </div>
  );
}

export function TapeWaveform({ index, mediaUrl, duration }: TapeWaveformProps) {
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

  return <TapeWaveformDisplay spans={spans} duration={duration} loading={Boolean(mediaUrl && !current)} testId="tape-waveform" />;
}
