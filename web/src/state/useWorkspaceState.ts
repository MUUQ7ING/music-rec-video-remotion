import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  type ActiveView,
  type EffectiveSourceMode,
  type PlaylistConfig,
  type RackFilter,
  type SequenceInspectorTab,
  type SongItem,
  type ThemeMode,
  type WorkspaceTab,
} from '../types/studio';
import { getEffectiveClips, getClipToken } from '../utils/time';
import { type FxSelection } from './fxPreset';

import { getSongToken } from './editorIdentity';
import type { StudioActions } from './studioActions';

function rackSongStorageKey(projectId: unknown) {
  return `mrv_rack_song:${projectId ?? 'default'}`;
}

function workspaceStorageKey(projectId: unknown) {
  return `mrv_workspace_view:${projectId ?? 'default'}`;
}

function getEffectiveSourceMode(song: SongItem | null): EffectiveSourceMode {
  if (!song) return 'video_url';
  if (song.media_source === 'netease_cover') return 'netease_cover';
  if (song.media_source === 'local') return 'local';
  if (song.media_source === 'auto' && song.file_path && song.file_path.includes('_local.')) {
    return 'local';
  }
  return 'video_url';
}

type Dependencies = Pick<StudioActions, 'playlist' | 'hydrated'>;
export function useWorkspaceState({ playlist, hydrated }: Dependencies) {
  const initialTheme: ThemeMode =
    typeof window !== 'undefined' && localStorage.getItem('mrv_theme') === 'dark' ? 'dark' : 'light';

  const [theme, setTheme] = useState<ThemeMode>(initialTheme);
  const [rackFilter, setRackFilter] = useState<RackFilter>('all');
  const [activeView, setActiveView] = useState<ActiveView>('song');
  const [activeIdx, setActiveIdx] = useState(0);
  const [fullEdit, setFullEdit] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('trim');
  const [sequenceInspectorTab, setSequenceInspectorTab] = useState<SequenceInspectorTab>('clip');
  const [activeClipIdx, setActiveClipIdx] = useState(0);
  const [showLogs, setShowLogs] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [sourceGalleryOpen, setSourceGalleryOpen] = useState(false);

  const [showNeteaseModal, setShowNeteaseModal] = useState(false);
  const activeIdxRef = useRef(activeIdx);
  const activeViewRef = useRef(activeView);
  activeIdxRef.current = activeIdx;
  activeViewRef.current = activeView;
  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('mrv_theme', next);
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('mrv_theme', theme);
  }, [theme]);

  const filteredSongs = useMemo(() => {
    const list = (playlist.songs || []).map((song, idx) => ({ song, idx }));
    if (rackFilter === 'missing') {
      return list.filter(({ song }) => !song.has_file && !song.has_normalized);
    }
    return list;
  }, [playlist.songs, rackFilter]);

  const activeSong = useMemo(() => {
    if (activeView !== 'song') return null;
    const list = playlist.songs || [];
    if (activeIdx < 0 || activeIdx >= list.length) return null;
    return list[activeIdx];
  }, [activeView, activeIdx, playlist.songs]);

  const activeSongId = activeSong?.song_id;
  const projectId = playlist.project_id;
  useLayoutEffect(() => {
    if (!hydrated || !activeSongId) return;
    try {
      sessionStorage.setItem(rackSongStorageKey(projectId), activeSongId);
    } catch {}
  }, [activeSongId, hydrated, projectId]);

  useLayoutEffect(() => {
    if (!hydrated) return;
    try {
      sessionStorage.setItem(
        workspaceStorageKey(projectId),
        JSON.stringify({
          mode: fullEdit ? 'sequence' : 'track',
          tab: activeTab,
          sequenceTab: sequenceInspectorTab,
        }),
      );
    } catch {}
  }, [activeTab, fullEdit, hydrated, projectId, sequenceInspectorTab]);

  const activeClips = useMemo(() => getEffectiveClips(activeSong), [activeSong]);

  const clampedClipIdx = useMemo(() => {
    if (activeClips.length === 0) return 0;
    return Math.max(0, Math.min(activeClipIdx, activeClips.length - 1));
  }, [activeClipIdx, activeClips.length]);

  const activeClip = activeClips[clampedClipIdx] || null;
  const activeSongToken = activeSong ? getSongToken(activeSong) : null;
  const hasActiveClip = Boolean(activeClip);
  const activeClipToken = activeClip && activeClips.length > 1 ? getClipToken(activeClip) : null;
  const fxSelection = useMemo<FxSelection | null>(
    () => (activeSongToken && hasActiveClip ? { song: activeSongToken, clip: activeClipToken } : null),
    [activeSongToken, hasActiveClip, activeClipToken],
  );

  const activeSourceMode = useMemo(() => getEffectiveSourceMode(activeSong), [activeSong]);

  const restoreWorkspace = useCallback((data: PlaylistConfig) => {
    try {
      const workspace = JSON.parse(sessionStorage.getItem(workspaceStorageKey(data.project_id)) ?? 'null');
      setFullEdit(workspace?.mode === 'sequence');
      const tab: unknown = workspace?.tab;
      if (tab === 'trim' || tab === 'copy') setActiveTab('trim');
      else if (tab === 'source' || tab === 'stage' || tab === 'cue' || tab === 'overlays') setActiveTab(tab);
      else setActiveTab('trim');
      const sequenceTab: unknown = workspace?.sequenceTab;
      setSequenceInspectorTab(sequenceTab === 'stage' || sequenceTab === 'cue' ? sequenceTab : 'clip');
    } catch {}

    if (!data.songs.length) return -1;
    try {
      const previousSong = sessionStorage.getItem(rackSongStorageKey(data.project_id));
      const remembered = data.songs.findIndex((song) => song.song_id === previousSong);
      return Math.max(0, remembered);
    } catch {
      return 0;
    }
  }, []);

  return {
    theme,
    toggleTheme,
    rackFilter,
    setRackFilter,
    activeView,
    setActiveView,
    activeIdx,
    setActiveIdx,
    fullEdit,
    setFullEdit,
    activeTab,
    setActiveTab,
    sequenceInspectorTab,
    setSequenceInspectorTab,
    activeClipIdx,
    setActiveClipIdx,
    showLogs,
    setShowLogs,
    showTools,
    setShowTools,
    sourceGalleryOpen,
    setSourceGalleryOpen,
    showNeteaseModal,
    setShowNeteaseModal,
    activeIdxRef,
    activeViewRef,
    filteredSongs,
    activeSong,
    activeClips,
    clampedClipIdx,
    activeClip,
    activeSongToken,
    fxSelection,
    activeSourceMode,
    restoreWorkspace,
  };
}

type ModalControls = Pick<StudioActions, 'setShowNeteaseModal' | 'setShowLogs' | 'setShowTools'> & {
  showBiliModal: boolean;
  closeBiliModal: () => void;
  updateShowAgentModal: (open: boolean) => void;
  updateShowNeteaseAudioModal: (open: boolean) => void;
};

export function useWorkspaceDismissal({
  setShowNeteaseModal,
  setShowLogs,
  setShowTools,
  showBiliModal,
  closeBiliModal,
  updateShowAgentModal,
  updateShowNeteaseAudioModal,
}: ModalControls) {
  useEffect(() => {
    const onKeydown = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented || e.key !== 'Escape') return;
      if (showBiliModal) closeBiliModal();
      setShowNeteaseModal(false);
      updateShowNeteaseAudioModal(false);
      updateShowAgentModal(false);
      setShowTools(false);
      setShowLogs(false);
    };

    window.addEventListener('keydown', onKeydown);
    return () => {
      window.removeEventListener('keydown', onKeydown);
    };
  }, [closeBiliModal, showBiliModal, updateShowAgentModal, updateShowNeteaseAudioModal]);
}
