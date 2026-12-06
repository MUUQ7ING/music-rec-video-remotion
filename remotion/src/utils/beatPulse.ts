import type { BeatMap } from '../types';
import { impulse } from './motion';

export interface BeatEnvelopeOptions {
  decayMs?: number;
  accent?: number;
  leadMs?: number;
  fps?: number;
}

export interface BeatEnvelopeResult {
  pulse: number;
  isDownbeat: boolean;
  isDrop: boolean;
}

export interface ShakeOptions {
  amp?: number;
  tau?: number;
}

const MATCH_TOLERANCE_SEC = 0.015;

/**
 * Binary search returning the index of the first element >= target.
 */
function lowerBound(sorted: ReadonlyArray<number>, target: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function containsNear(sorted: ReadonlyArray<number> | undefined, target: number): boolean {
  if (!sorted || sorted.length === 0) return false;
  const idx = lowerBound(sorted, target - MATCH_TOLERANCE_SEC);
  return idx < sorted.length && Math.abs(sorted[idx] - target) <= MATCH_TOLERANCE_SEC;
}

/**
 * Compute beat-driven pulse envelope at `sourceSec` using a precomputed `BeatMap`.
 * Pure and deterministic.
 */
export function beatEnvelope(
  sourceSec: number,
  map: BeatMap | null | undefined,
  options: BeatEnvelopeOptions = {},
): BeatEnvelopeResult {
  if (!map || !map.beats || map.beats.length === 0) {
    return { pulse: 0, isDownbeat: false, isDrop: false };
  }

  const decayMs = Math.max(1, options.decayMs ?? 180);
  const accent = Math.max(0, options.accent ?? 100);
  const leadMs = options.leadMs ?? 0;
  const fps = Math.max(1, options.fps ?? 60);

  const tau = decayMs / 1000;
  const t = sourceSec + leadMs / 1000;
  const beats = map.beats;
  const strengths = map.strength ?? [];
  const downbeats = map.downbeats ?? [];
  const drops = map.drops ?? [];

  const centerIdx = lowerBound(beats, t);
  const startIdx = Math.max(0, centerIdx - 3);
  const endIdx = Math.min(beats.length - 1, centerIdx + 3);

  let pulse = 0;
  let isDownbeat = false;
  let isDrop = false;
  const activeWindow = Math.max(tau, 1 / fps);

  for (let i = startIdx; i <= endIdx; i++) {
    const beatTime = beats[i];
    const rawStrength = strengths[i];
    const strength =
      typeof rawStrength === 'number' && Number.isFinite(rawStrength)
        ? Math.max(0, Math.min(1, rawStrength))
        : 0.5;
    const beatIsDownbeat = containsNear(downbeats, beatTime);
    const beatIsDrop = containsNear(drops, beatTime);

    const amplitude =
      (0.4 + 0.6 * strength) *
      (beatIsDownbeat ? 1 + accent / 100 : 1) *
      (beatIsDrop ? 1.6 : 1);

    const dt = t - beatTime;
    if (dt >= 0) {
      pulse += amplitude * impulse(dt, tau);
      if (dt <= activeWindow) {
        if (beatIsDownbeat) isDownbeat = true;
        if (beatIsDrop) isDrop = true;
      }
    } else if (beatIsDownbeat) {
      const framesBefore = -dt * fps;
      if (framesBefore > 0 && framesBefore <= 2) {
        const weight = 1 - Math.abs(framesBefore - 1) / 1.5;
        pulse -= 0.15 * amplitude * weight;
      }
    }
  }

  return { pulse, isDownbeat, isDrop };
}

function hashSignedUnit(seed: number): number {
  let x = Math.imul(seed | 0, 0x27d4eb2d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  return ((x >>> 0) / 0xffffffff) * 2 - 1;
}

/**
 * Deterministic camera shake triggered by `drops` timestamps.
 * Uses integer hash noise (never `Math.random`).
 */
export function shake(
  sourceSec: number,
  drops: ReadonlyArray<number> | null | undefined,
  options: ShakeOptions = {},
): { x: number; y: number } {
  if (!drops || drops.length === 0) {
    return { x: 0, y: 0 };
  }

  const amp = options.amp ?? 8;
  const tau = Math.max(1e-3, options.tau ?? 0.22);
  if (amp <= 0) {
    return { x: 0, y: 0 };
  }

  const idx = lowerBound(drops, sourceSec);
  let activeEnv = 0;
  let activeDropIdx = -1;

  for (let i = Math.max(0, idx - 2); i <= Math.min(drops.length - 1, idx); i++) {
    const dt = sourceSec - drops[i];
    if (dt >= 0 && dt < tau * 6) {
      const env = impulse(dt, tau);
      if (env > activeEnv) {
        activeEnv = env;
        activeDropIdx = i;
      }
    }
  }

  if (activeEnv < 1e-4 || activeDropIdx < 0) {
    return { x: 0, y: 0 };
  }

  const step = Math.floor(sourceSec * 60);
  const nx = hashSignedUnit((step * 73856093) ^ (activeDropIdx * 19349663) ^ 0x12345);
  const ny = hashSignedUnit((step * 83492791) ^ (activeDropIdx * 297121507) ^ 0x6789a);

  return {
    x: nx * amp * activeEnv,
    y: ny * amp * activeEnv,
  };
}
