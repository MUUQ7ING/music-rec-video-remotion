import type { ExpandedSegment } from '../../../../remotion/src/utils/segments';
import type { BeatMap } from '../../types/studio';
import { areCamelotCompatible } from '../../utils/harmony';
import { parseSec } from '../../utils/time';

export const TRACK_LANES_STORAGE_KEY = 'mrv_sequence_track_lanes';
export type SequenceTrackLanes = '1T' | '2T';
export type TrackLane = 'A' | 'B';

export type TapeSegment = ExpandedSegment & {
  start: number;
  next: number;
};

export function readTrackLanes(): SequenceTrackLanes {
  try {
    const saved = window.localStorage.getItem(TRACK_LANES_STORAGE_KEY);
    if (saved === '1T' || saved === '2T') return saved;
  } catch {
    // ignore storage errors
  }
  return '1T';
}

export function laneForSegmentIndex(segmentIndex: number): TrackLane {
  return segmentIndex % 2 === 0 ? 'A' : 'B';
}

const RULER_STEPS_SEC = [1, 2, 5, 10, 15, 30, 60, 120, 300] as const;

export function computeRulerTicks(firstFrame: number, endFrame: number, fps: number): Array<{ frame: number; label: string }> {
  const spanSec = Math.max(0.1, (endFrame - firstFrame) / Math.max(1, fps));
  const stepSec = RULER_STEPS_SEC.find(step => spanSec / step <= 9) ?? 300;
  const startSec = Math.ceil((firstFrame / fps) / stepSec) * stepSec;
  const endSec = endFrame / fps;
  const ticks: Array<{ frame: number; label: string }> = [];
  for (let sec = startSec; sec <= endSec + 0.001; sec += stepSec) {
    const mins = Math.floor(sec / 60);
    const rem = Math.round(sec % 60);
    ticks.push({
      frame: Math.round(sec * fps),
      label: `${mins}:${String(rem).padStart(2, '0')}`,
    });
  }
  return ticks;
}

export function snapOverlapToBeats(
  candidateOverlapSec: number,
  maxOverlapSec: number,
  prevSeg: TapeSegment,
  curSeg: TapeSegment,
  bmA: BeatMap | null | undefined,
  bmB: BeatMap | null | undefined,
  fps: number,
): number {
  if (!bmA || candidateOverlapSec <= 0.02) return candidateOverlapSec;
  const prevEndSrcSec = parseSec(prevSeg.clip.start) + prevSeg.durationFrames / fps;
  const curStartSrcSec = parseSec(curSeg.clip.start);

  // Use the incoming clip's first downbeat (or beat) near clip start as the alignment anchor.
  let bRefOffset = 0;
  if (bmB) {
    const firstDownbeat = (bmB.downbeats || []).find(
      t => Number.isFinite(t) && t >= curStartSrcSec - 0.02 && t <= curStartSrcSec + 2.5,
    );
    const firstBeat = (bmB.beats || []).find(
      t => Number.isFinite(t) && t >= curStartSrcSec - 0.02 && t <= curStartSrcSec + 1.5,
    );
    const anchor = firstDownbeat ?? firstBeat;
    if (anchor !== undefined) bRefOffset = Math.max(0, anchor - curStartSrcSec);
  }

  const targetASec = prevEndSrcSec - candidateOverlapSec + bRefOffset;
  const findNearest = (list: number[] | undefined, tol: number): number | null => {
    if (!Array.isArray(list) || list.length === 0) return null;
    let best: number | null = null;
    let bestDist = tol;
    for (const t of list) {
      if (!Number.isFinite(t)) continue;
      const d = Math.abs(t - targetASec);
      if (d <= bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best;
  };

  const snappedA = findNearest(bmA.downbeats, 0.18) ?? findNearest(bmA.beats, 0.12);
  if (snappedA === null) return candidateOverlapSec;
  const snappedOverlap = prevEndSrcSec + bRefOffset - snappedA;
  return Math.max(0, Math.min(maxOverlapSec, snappedOverlap));
}

export function getJunctionCompatibilityWarning(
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

export function getSegmentVisualSpan(segments: TapeSegment[], index: number): { start: number; end: number } {
  const seg = segments[index];
  const prev = index > 0 ? segments[index - 1] : null;
  const start = prev && prev.blackAfterFrames === 0 && prev.revealFrame !== null
    ? prev.revealFrame
    : seg.start;
  const end = seg.blackAfterFrames === 0 && seg.revealFrame !== null
    ? seg.revealFrame
    : seg.next;
  return { start, end: Math.max(start, end) };
}

export function nearestBeatOffsetMs(targetSec: number, beatMap: BeatMap | null | undefined): {
  downbeatMs: number | null;
  beatMs: number | null;
} {
  if (!beatMap) return { downbeatMs: null, beatMs: null };
  const findNearest = (list: number[] | undefined): number | null => {
    if (!Array.isArray(list) || list.length === 0) return null;
    let bestDiff = Infinity;
    for (const t of list) {
      if (!Number.isFinite(t)) continue;
      const diff = targetSec - t;
      if (Math.abs(diff) < Math.abs(bestDiff)) bestDiff = diff;
    }
    return Number.isFinite(bestDiff) ? Math.round(bestDiff * 1000) : null;
  };
  return {
    downbeatMs: findNearest(beatMap.downbeats),
    beatMs: findNearest(beatMap.beats),
  };
}
