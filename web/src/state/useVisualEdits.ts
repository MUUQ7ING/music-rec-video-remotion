import { useCallback } from 'react';
import { type HudStyleParams, type PlaylistConfig } from '../types/studio';
import type { HudDraft, HudScope } from './hudPreset';
import { applyStagePreset, type StageEdit } from './useStagePresetDraft';
import { cleanHudParams } from '../../../remotion/src/utils/hudStyle';
import { applyFxToSong, stageSelection, type FxEdit, type FxPreset, type FxSelection } from './fxPreset';

import { editSongByToken, patchHud } from './editorIdentity';
import type { StudioActions } from './studioActions';

type Dependencies = Pick<
  StudioActions,
  | 'activeIdxRef'
  | 'clampedClipIdx'
  | 'updateSongAt'
  | 'playlistRef'
  | 'saveChainRef'
  | 'commitPlaylist'
  | 'executeSave'
  | 'activeClips'
  | 'activeSong'
  | 'updateActiveClip'
  | 'savePlaylist'
>;
export function useVisualEdits({
  activeIdxRef,
  clampedClipIdx,
  updateSongAt,
  playlistRef,
  saveChainRef,
  commitPlaylist,
  executeSave,
  activeClips,
  activeSong,
  updateActiveClip,
  savePlaylist,
}: Dependencies) {
  const setClipVisualEffect = useCallback(
    (value: string) => {
      updateSongAt(activeIdxRef.current, (song) => applyStagePreset(song, clampedClipIdx, { visual: value }));
    },
    [clampedClipIdx, updateSongAt],
  );

  const commitEditorDrafts = useCallback(
    (drafts: { fx: FxEdit[]; hud: HudDraft[]; stage: StageEdit[] }) => {
      const apply = () => {
        const current = playlistRef.current;
        let next = current;
        for (const edit of drafts.hud) {
          next = patchHud(next, edit.scope, cleanHudParams(edit.params), edit.songToken) ?? next;
        }
        for (const edit of drafts.fx) {
          next =
            editSongByToken(next, edit.selection, (song, clipIndex) =>
              applyFxToSong(song, clipIndex, edit.preset),
            ) ?? next;
        }
        for (const edit of drafts.stage) {
          next =
            editSongByToken(next, edit.selection, (song, clipIndex) =>
              applyStagePreset(song, clipIndex ?? 0, { [edit.kind]: edit.value }),
            ) ?? next;
        }
        if (next !== current) commitPlaylist(next, true);
      };
      saveChainRef.current = saveChainRef.current.then(apply, apply);
    },
    [commitPlaylist],
  );

  const applyFxPreset = useCallback(
    (selection: FxSelection, preset: FxPreset | null) => {
      const patchTarget = (current: PlaylistConfig) =>
        editSongByToken(current, selection, (song, clipIndex) => applyFxToSong(song, clipIndex, preset));
      const save = async () => {
        const current = playlistRef.current;
        const next = patchTarget(current);
        if (
          !next ||
          !(await executeSave({
            overridePlaylist: next,
            successMessage: 'FX 参数已应用',
            reportError: false,
          }))
        )
          return false;
        const committed = playlistRef.current === current ? next : patchTarget(playlistRef.current);
        if (committed) commitPlaylist(committed, false, true);
        return true;
      };
      const queued = saveChainRef.current.then(save, save);
      saveChainRef.current = queued;
      return queued;
    },
    [commitPlaylist, executeSave],
  );

  const applyHudStyle = useCallback(
    (scope: HudScope, style: HudStyleParams | null, songToken?: symbol | null) => {
      const cleaned = style ? cleanHudParams(style) : null;
      const normalized = cleaned && Object.keys(cleaned).length > 0 ? cleaned : undefined;
      const patchTarget = (current: PlaylistConfig) =>
        patchHud(current, scope, normalized, songToken ?? null);
      const successMessage =
        scope === 'global'
          ? normalized
            ? '全局卡片样式已应用'
            : '全局卡片样式已恢复默认'
          : normalized
            ? '单曲卡片样式已应用'
            : '已恢复继承全局样式';
      const save = async () => {
        const current = playlistRef.current;
        const next = patchTarget(current);
        if (!next || !(await executeSave({ overridePlaylist: next, successMessage, reportError: false })))
          return false;
        const committed = playlistRef.current === current ? next : patchTarget(playlistRef.current);
        if (committed) commitPlaylist(committed, false, true);
        return true;
      };
      const queued = saveChainRef.current.then(save, save);
      saveChainRef.current = queued;
      return queued;
    },
    [commitPlaylist, executeSave],
  );

  const toggleVisualModifier = useCallback(
    async (modId: string) => {
      const toggle = (effect: string, mods: string[]) => {
        const selection = stageSelection(effect, mods);
        return {
          visual_effect: selection.visual_effect,
          visual_modifiers: selection.visual_modifiers.includes(modId)
            ? selection.visual_modifiers.filter((mod) => mod !== modId)
            : [...selection.visual_modifiers, modId],
        };
      };
      const next =
        activeClips.length > 1
          ? updateActiveClip((clip) => {
              const before = clip.visual_effect ?? activeSong?.visual_effect ?? 'mv';
              const updated = toggle(before, clip.visual_modifiers ?? activeSong?.visual_modifiers ?? []);
              return {
                ...clip,
                ...updated,
                visual_effect:
                  before === updated.visual_effect ||
                  (!clip.visual_effect && !stageSelection(before).visual_modifiers.length)
                    ? clip.visual_effect
                    : updated.visual_effect,
              };
            })
          : updateSongAt(activeIdxRef.current, (song) => ({
              ...song,
              ...toggle(song.visual_effect, song.visual_modifiers),
            }));
      if (next) await savePlaylist({ silent: true });
    },
    [
      activeClips.length,
      activeSong?.visual_effect,
      activeSong?.visual_modifiers,
      savePlaylist,
      updateActiveClip,
      updateSongAt,
    ],
  );

  return { setClipVisualEffect, commitEditorDrafts, applyFxPreset, applyHudStyle, toggleVisualModifier };
}
