import { useEffect, useState } from 'react';
import type { SongItem } from '../types/studio';

export type StagePresetDraft = { kind: 'transition' | 'visual'; value: string };

export function useStagePresetDraft(scope: string) {
  const [pending, setPending] = useState<{ scope: string; draft: StagePresetDraft } | null>(null);
  useEffect(() => setPending(null), [scope]);
  return {
    draft: pending?.scope === scope ? pending.draft : null,
    onDraftChange: (draft: StagePresetDraft | null) => setPending(draft ? { scope, draft } : null),
  };
}

export function applyStagePreset(song: SongItem, clipIndex: number, draft: StagePresetDraft | null): SongItem {
  if (!draft) return song;
  if (draft.kind === 'transition') return { ...song, transition_style: draft.value };
  const clips = song.clips ?? [];
  if (clips.length <= 1) return { ...song, visual_effect: draft.value };
  return {
    ...song,
    clips: clips.map((clip, index) => index === clipIndex
      ? { ...clip, visual_effect: draft.value === 'inherit' ? undefined : draft.value }
      : clip),
  };
}
