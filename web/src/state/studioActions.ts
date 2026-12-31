import { createCandidateStore } from './candidateStore';
import { type HistoryStore } from './historyStore';
import { type Dispatch, type SetStateAction, type RefObject } from 'react';
import {
  type ActiveView,
  type WorkspaceTab,
  type RackFilter,
  type EffectiveSourceMode,
  type LyricLine,
  type PlaylistConfig,
  type SaveState,
  type SongClip,
  type SongItem,
  type ToastState,
} from '../types/studio';

import type { MonitorCandidatePreview } from './studioContract';
// Each editor hook requests only the actions and refs it uses. No runtime store dependency.
export interface StudioActions {
  hydrated: boolean;
  fullEdit: boolean;
  activeTab: WorkspaceTab;
  setHydrated: Dispatch<SetStateAction<boolean>>;
  setActiveView: Dispatch<SetStateAction<ActiveView>>;
  setActiveTab: Dispatch<SetStateAction<WorkspaceTab>>;
  setRackFilter: Dispatch<SetStateAction<RackFilter>>;
  setShowNeteaseModal: Dispatch<SetStateAction<boolean>>;
  dismissToast: () => void;
  seekTo: (sec: number) => void;
  resetPlayback: () => void;
  restoreWorkspace: (data: PlaylistConfig) => number;

  activeClip: SongClip;
  activeClipIdx: number;
  activeClips: SongClip[];
  activeIdx: number;
  activeIdxRef: RefObject<number>;
  activeMediaUrl: string;
  activeSong: SongItem | null;
  activeSourceMode: EffectiveSourceMode;
  activeView: ActiveView;
  activeViewRef: RefObject<ActiveView>;
  autoSearchedTokensRef: RefObject<Set<symbol>>;
  beginHistoryTransaction: () => void;
  candidateStore: ReturnType<typeof createCandidateStore>;
  clampedClipIdx: number;
  commitHistoryTransaction: () => void;
  commitPlaylist: (next: PlaylistConfig, markDirty?: boolean, recordHistory?: boolean) => void;
  committedMediaSyncEpochRef: RefObject<number>;
  dirtyRef: RefObject<boolean>;
  executeSave: (opts?: {
    silent?: boolean;
    successMessage?: string;
    overridePlaylist?: PlaylistConfig;
    cleanupRemoved?: boolean;
    reportError?: boolean;
  }) => Promise<boolean>;
  fetchPlaylist: (mode?: 'preserve' | 'reset' | 'restore') => Promise<void>;
  formatClipSec: (sec: number) => string;
  getPlaybackTime: () => number;
  historyStore: HistoryStore;
  isPlaying: boolean;
  loadLyrics: (idx: number) => Promise<void>;
  lyricsEpochRef: RefObject<number>;
  mediaSyncEpochRef: RefObject<number>;
  notify: (message: string, kind?: 'info' | 'success', opts?: { showUndo?: boolean }) => void;
  notifyError: (message: string, opts?: { persistent?: boolean; showRetry?: boolean }) => void;
  pendingLyricsReloadRef: RefObject<boolean>;
  playlist: PlaylistConfig;
  playlistRef: RefObject<PlaylistConfig>;
  remapCandidateCaches: (indexMap: Map<number, number>) => void;
  saveChainRef: RefObject<Promise<unknown>>;
  saveEpochRef: RefObject<number>;
  savePlaylist: (opts?: {
    silent?: boolean;
    successMessage?: string;
    cleanupRemoved?: boolean;
  }) => Promise<boolean>;
  savedPlaylistRef: RefObject<PlaylistConfig | null>;
  searchEpochByTokenRef: RefObject<Map<symbol, number>>;
  setActiveClipIdx: Dispatch<SetStateAction<number>>;
  setActiveIdx: Dispatch<SetStateAction<number>>;
  setCandidatePreviewState: Dispatch<SetStateAction<MonitorCandidatePreview | null>>;
  setDirty: Dispatch<SetStateAction<boolean>>;
  setIsPlaying: Dispatch<SetStateAction<boolean>>;
  setIsSaving: Dispatch<SetStateAction<boolean>>;
  setLoadingLyrics: Dispatch<SetStateAction<boolean>>;
  setLyricsLines: Dispatch<SetStateAction<LyricLine[]>>;
  setMediaSyncPending: Dispatch<SetStateAction<boolean>>;
  setMediaVersion: Dispatch<SetStateAction<number>>;
  setPlaylist: Dispatch<SetStateAction<PlaylistConfig>>;
  setSaveError: Dispatch<SetStateAction<string | null>>;
  setSaveState: Dispatch<SetStateAction<SaveState>>;
  setShowLogs: Dispatch<SetStateAction<boolean>>;
  setShowTools: Dispatch<SetStateAction<boolean>>;
  setSourceGalleryOpen: Dispatch<SetStateAction<boolean>>;
  setToast: Dispatch<SetStateAction<ToastState | null>>;
  setTrimCurrentSec: (next: number) => void;
  setTrimTotalSec: Dispatch<SetStateAction<number>>;
  sourceGalleryOpen: boolean;
  syncPlaylist: (taskFinished?: boolean) => Promise<void>;
  trimLoopPlaying: boolean;
  trimTotalSec: number;
  updateActiveClip: (updater: (clip: SongClip, allClips: SongClip[]) => SongClip) => PlaylistConfig | null;
  updateSongAt: (
    idx: number,
    updater: (song: SongItem) => SongItem,
    markDirty?: boolean,
  ) => PlaylistConfig | null;
  videoRef: RefObject<HTMLMediaElement | null>;
}
