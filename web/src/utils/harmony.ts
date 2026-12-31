import type { SongItem } from '../types/studio';
import { areKeysCompatible, bpmDistanceRatio } from '../../../remotion/src/utils/audioTransitions';

export type RackCompatKind = 'both' | 'key' | 'bpm';

export interface RackCompatInfo {
  kind: RackCompatKind;
  tooltip: string;
}

export function getEffectiveBpm(song?: SongItem | null): number | null {
  if (!song) return null;
  const raw = song.bpm ?? song.detected_bpm ?? null;
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : null;
}

export function getCamelotKey(song?: SongItem | null): string {
  return typeof song?.camelot_key === 'string' ? song.camelot_key.trim() : '';
}

export function formatBpmKeyLabel(bpm: number | null, camelotKey: string): string {
  const rounded = bpm !== null ? String(Math.round(bpm)) : '';
  if (rounded && camelotKey) return `${rounded} · ${camelotKey}`;
  if (rounded) return `${rounded} BPM`;
  return camelotKey;
}

export function parseCamelot(code: string | null | undefined): { num: number; mode: 'A' | 'B' } | null {
  if (!code) return null;
  const m = /^(\d{1,2})([AB])$/i.exec(code.trim());
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isInteger(num) || num < 1 || num > 12) return null;
  return { num, mode: m[2].toUpperCase() as 'A' | 'B' };
}

export function areCamelotCompatible(c1: string | null | undefined, c2: string | null | undefined): boolean | null {
  const a = parseCamelot(c1);
  const b = parseCamelot(c2);
  if (!a || !b) return null;
  return areKeysCompatible(`${a.num}${a.mode}`, `${b.num}${b.mode}`);
}

function describeBpmMatch(activeBpm: number, candidateBpm: number): string {
  let bestMult = 1;
  let bestRatio = 1;
  for (const mult of [0.5, 1, 2]) {
    const scaled = candidateBpm * mult;
    const ratio = Math.abs(activeBpm - scaled) / Math.max(activeBpm, scaled);
    if (ratio < bestRatio) {
      bestRatio = ratio;
      bestMult = mult;
    }
  }
  const scaled = candidateBpm * bestMult;
  const pct = Math.round(((scaled - activeBpm) / activeBpm) * 100);
  const pctText = pct === 0 ? '±0%' : `${pct > 0 ? '+' : ''}${pct}%`;
  if (bestMult === 2) return `BPM 倍速接近 (2× ${pctText})`;
  if (bestMult === 0.5) return `BPM 半速接近 (0.5× ${pctText})`;
  return `BPM 接近 (${pctText})`;
}

export function computeTrackCompat(
  activeBpm: number | null,
  activeKey: string,
  candidateBpm: number | null,
  candidateKey: string,
): RackCompatInfo | null {
  const keyMatch = Boolean(activeKey && candidateKey && areKeysCompatible(activeKey, candidateKey));
  const bpmRatio = bpmDistanceRatio(activeBpm, candidateBpm);
  const bpmMatch = bpmRatio !== null && bpmRatio <= 0.06;
  if (!keyMatch && !bpmMatch) return null;

  const parts: string[] = [];
  if (keyMatch) {
    parts.push(`调性兼容 (${activeKey} ↔ ${candidateKey})`);
  }
  if (bpmMatch && activeBpm !== null && candidateBpm !== null) {
    parts.push(describeBpmMatch(activeBpm, candidateBpm));
  }
  const kind: RackCompatKind = keyMatch && bpmMatch ? 'both' : keyMatch ? 'key' : 'bpm';
  return { kind, tooltip: parts.join(' · ') };
}
