import { createHistoryStore } from './historyStore';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  type IndexOrder,
  type IntroBgMode,
  type PlaylistConfig,
  type SaveState,
  type SongItem,
} from '../types/studio';
import {
  computeAutoIntroDuration,
  computeTotalPlaylistDurationStr,
  splitReasonParagraphs,
} from '../utils/time';

import { transferSongToken } from './editorIdentity';

const EMPTY_PLAYLIST: PlaylistConfig = {
  output_sequence_name: '',
  fps: 60,
  index_order: 'asc',
  resolution: { width: 1920, height: 1080 },
  intro: {
    enabled: false,
    text: '',
    auto_duration: true,
    duration: 8,
    bg_mode: 'blur_first_song',
    bg_image: '',
  },
  transition: {
    video_style: 'cross_dissolve',
    video_duration: 0.6,
    audio_duration: 0.8,
    video_beats: null,
    audio_beats: null,
    bass_swap: false,
    audio_style: 'equal_power',
    sfx: 'none',
  },
  songs: [],
};

export function useProjectState() {
  const [hydrated, setHydrated] = useState(false);
  const [playlist, setPlaylist] = useState<PlaylistConfig>(EMPTY_PLAYLIST);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [historyStore] = useState(createHistoryStore);
  const playlistRef = useRef(playlist);
  const savedPlaylistRef = useRef<PlaylistConfig | null>(null);
  const dirtyRef = useRef(dirty);
  const saveEpochRef = useRef(0);
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve());
  playlistRef.current = playlist;
  dirtyRef.current = dirty;
  const commitPlaylist = useCallback(
    (next: PlaylistConfig, markDirty = true, recordHistory = markDirty) => {
      playlistRef.current = next;
      setPlaylist(next);
      if (recordHistory) {
        historyStore.pushSnapshot(next);
      } else {
        historyStore.replacePresent(next);
      }
      if (markDirty) {
        saveEpochRef.current += 1;
        dirtyRef.current = true;
        setDirty(true);
        setSaveState('dirty');
        setSaveError(null);
      }
    },
    [historyStore],
  );

  const totalDurationStr = useMemo(() => computeTotalPlaylistDurationStr(playlist), [playlist]);

  const readyCount = useMemo(
    () => (playlist.songs || []).filter((s) => s.has_file || s.has_normalized).length,
    [playlist.songs],
  );

  const missingCount = useMemo(
    () => (playlist.songs || []).filter((s) => !s.has_file && !s.has_normalized).length,
    [playlist.songs],
  );

  const introPageCount = useMemo(
    () => Math.max(1, splitReasonParagraphs(playlist.intro?.text).length),
    [playlist.intro?.text],
  );

  const setSequenceName = useCallback(
    (name: string) => {
      commitPlaylist({ ...playlistRef.current, output_sequence_name: name }, true);
    },
    [commitPlaylist],
  );

  const updateSongAt = useCallback(
    (idx: number, updater: (song: SongItem) => SongItem, markDirty = true): PlaylistConfig | null => {
      const songs = playlistRef.current.songs || [];
      if (idx < 0 || idx >= songs.length) return null;
      const nextSongs = songs.map((s, i) => (i === idx ? transferSongToken(s, updater(s)) : s));
      const next: PlaylistConfig = { ...playlistRef.current, songs: nextSongs };
      commitPlaylist(next, markDirty);
      return next;
    },
    [commitPlaylist],
  );

  const updateIntroField = useCallback(
    (patch: Partial<PlaylistConfig['intro']>, opts?: { recalc?: boolean }) => {
      const prevIntro = playlistRef.current.intro;
      const nextIntro = { ...prevIntro, ...patch };
      if (opts?.recalc && nextIntro.auto_duration !== false) {
        nextIntro.duration = computeAutoIntroDuration(nextIntro.text);
      }
      commitPlaylist({ ...playlistRef.current, intro: nextIntro }, true);
    },
    [commitPlaylist],
  );

  const setIntroBgMode = useCallback(
    (mode: IntroBgMode) => {
      updateIntroField({ bg_mode: mode });
    },
    [updateIntroField],
  );

  const setIndexOrder = useCallback(
    (order: IndexOrder) => {
      commitPlaylist({ ...playlistRef.current, index_order: order }, true);
    },
    [commitPlaylist],
  );

  const updateGlobalTransition = useCallback(
    (patch: Partial<PlaylistConfig['transition']>) => {
      commitPlaylist(
        {
          ...playlistRef.current,
          transition: { ...playlistRef.current.transition, ...patch },
        },
        true,
      );
    },
    [commitPlaylist],
  );

  const updateOutro = useCallback(
    (patch: Partial<NonNullable<PlaylistConfig['outro']>>) => {
      const current = playlistRef.current;
      const outro = current.outro ?? { enabled: false, text: '', duration: 5, clear_tail: 2 };
      commitPlaylist({ ...current, outro: { ...outro, ...patch } }, true);
    },
    [commitPlaylist],
  );

  return {
    hydrated,
    setHydrated,
    playlist,
    setPlaylist,
    dirty,
    setDirty,
    saveState,
    setSaveState,
    saveError,
    setSaveError,
    isSaving,
    setIsSaving,
    historyStore,
    playlistRef,
    savedPlaylistRef,
    dirtyRef,
    saveEpochRef,
    saveChainRef,
    commitPlaylist,
    totalDurationStr,
    readyCount,
    missingCount,
    introPageCount,
    setSequenceName,
    updateSongAt,
    updateIntroField,
    setIntroBgMode,
    setIndexOrder,
    updateGlobalTransition,
    updateOutro,
  };
}
