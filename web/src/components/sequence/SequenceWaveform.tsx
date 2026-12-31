import { useEffect, useMemo, useState } from 'react';
import { getBeats, loadPreviewWaveform, type PreviewWaveform } from '../../api/client';
import { useStudioStore } from '../../state/useStudioStore';
import type { BeatMap } from '../../types/studio';
import { parseSec } from '../../utils/time';
import { TapeWaveformDisplay, type WaveformSpan } from '../TapeWaveform';
import { getSegmentVisualSpan, laneForSegmentIndex, type TapeSegment, type TrackLane } from './sequenceMath';

const beatMapCache = new Map<string, BeatMap | null>();

export function useSequenceBeatMaps(segments: TapeSegment[]): Map<number, BeatMap | null> {
  const { mediaVersion, mediaSyncPending, beatVersion } = useStudioStore();
  const targets = useMemo(() => {
    const seen = new Map<number, string>();
    for (const { songIndex, song } of segments) {
      if (seen.has(songIndex)) continue;
      if (song.has_beat === false && !song.beat_path) continue;
      seen.set(
        songIndex,
        `${mediaVersion}:${beatVersion}:${songIndex}:${song.beat_path || ''}:${song.bpm ?? ''}:${song.beat_shift || 0}`,
      );
    }
    return JSON.stringify([...seen]);
  }, [beatVersion, mediaVersion, segments]);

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
      // Leave browser connections available for the preview player's media ranges.
      const concurrency = Math.min(2, missing.length);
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

export function useSequenceWaveforms(segments: TapeSegment[], enabled: boolean) {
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
    if (!enabled || mediaSyncPending || sources === '[]') return;
    const controller = new AbortController();

    async function load() {
      const waveforms = new Map<number, PreviewWaveform>();
      const items = JSON.parse(sources) as [number, string][];
      // A waveform miss can decode a whole track on the server.
      for (const [index] of items) {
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
  }, [enabled, mediaSyncPending, requestKey, sources]);

  return !mediaSyncPending && result?.key === requestKey ? result : undefined;
}

export function SequenceWaveform({ segments, fps, firstFrame, endFrame, beatMaps, showBeatLines, waveforms, loading, lane }: {
  segments: TapeSegment[];
  fps: number;
  firstFrame: number;
  endFrame: number;
  beatMaps: Map<number, BeatMap | null>;
  showBeatLines: boolean;
  waveforms?: Map<number, PreviewWaveform>;
  loading: boolean;
  lane?: TrackLane;
}) {
  const spans = useMemo(() => {
    const visible: WaveformSpan[] = [];
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      if (lane && laneForSegmentIndex(i) !== lane) continue;
      const waveform = waveforms?.get(segment.songIndex);
      const visSpan = lane
        ? { start: segment.start, end: segment.start + segment.durationFrames }
        : getSegmentVisualSpan(segments, i);
      const start = Math.max(firstFrame, visSpan.start);
      const end = Math.min(endFrame, visSpan.end);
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
  }, [waveforms, fps, firstFrame, endFrame, segments, lane]);

  const viewDuration = (endFrame - firstFrame) / fps;
  const sequenceBeatMap = useMemo<BeatMap | null>(() => {
    if (!showBeatLines || viewDuration <= 0) return null;
    const beats: number[] = [];
    const downbeats: number[] = [];
    let bpmSum = 0;
    let bpmCount = 0;
    const edgeTol = 0.018; // keep beats sitting right on the revealFrame boundary
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      if (lane && laneForSegmentIndex(i) !== lane) continue;
      const bm = beatMaps.get(segment.songIndex);
      if (!bm) continue;
      const visSpan = lane
        ? { start: segment.start, end: segment.start + segment.durationFrames }
        : getSegmentVisualSpan(segments, i);
      const start = Math.max(firstFrame, visSpan.start);
      const end = Math.min(endFrame, visSpan.end);
      if (end <= start) continue;
      const clipSourceStart = parseSec(segment.clip.start);
      const segSrcLo = clipSourceStart + (start - segment.start) / fps;
      const segSrcHi = clipSourceStart + (end - segment.start) / fps;
      const seqOffset = (start - firstFrame) / fps - segSrcLo;
      if (bm.bpm > 0) {
        bpmSum += bm.bpm;
        bpmCount += 1;
      }
      for (const t of bm.beats || []) {
        if (t >= segSrcLo - edgeTol && t <= segSrcHi + edgeTol) {
          const seqT = t + seqOffset;
          if (seqT >= 0 && seqT <= viewDuration) beats.push(seqT);
        }
      }
      for (const t of bm.downbeats || []) {
        if (t >= segSrcLo - edgeTol && t <= segSrcHi + edgeTol) {
          const seqT = t + seqOffset;
          if (seqT >= 0 && seqT <= viewDuration) downbeats.push(seqT);
        }
      }
    }
    if (!beats.length && !downbeats.length) return null;
    return {
      version: 1,
      source: '',
      source_mtime_ns: 0,
      source_size: 0,
      duration: viewDuration,
      bpm: bpmCount > 0 ? bpmSum / bpmCount : 120,
      bpm_confidence: 1,
      beats,
      downbeats,
      beats_per_bar: 4,
      strength: [],
      phrases: [],
      bar_energy: [],
      drops: [],
      breaks: [],
      highlights: [],
      key: null,
    };
  }, [beatMaps, endFrame, firstFrame, fps, segments, showBeatLines, viewDuration, lane]);

  return (
    <TapeWaveformDisplay
      spans={spans}
      duration={viewDuration}
      loading={loading}
      testId={lane ? `sequence-tape-waveform-${lane.toLowerCase()}` : 'sequence-tape-waveform'}
      beatMap={sequenceBeatMap}
      showBeatLines={showBeatLines}
    />
  );
}
