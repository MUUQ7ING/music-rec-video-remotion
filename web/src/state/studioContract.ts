import type { PlaylistOrderSuggestion } from '../api/client';
import { createCandidateStore } from './candidateStore';
import { createExternalStore } from './externalStore';
import { type HistoryStore } from './historyStore';
import { type Dispatch, type SetStateAction, type RefObject } from 'react';
import {
  type ActiveView,
  type AgentCliTool,
  type AgentConfig,
  type AgentProviderMode,
  type AgentStylePreference,
  type BeatMap,
  type BiliStatus,
  type CandidateItem,
  type HudStyleParams,
  type CandidatePlatform,
  type EffectiveSourceMode,
  type IndexOrder,
  type IntroBgMode,
  type LyricLine,
  type MediaSourceMode,
  type NeteaseAudioConfig,
  type MusicSongMatch,
  type MusicSearchProvider,
  type PlaylistConfig,
  type RackFilter,
  type ReasonMode,
  type SaveState,
  type SequenceInspectorTab,
  type SongClip,
  type SongItem,
  type StatusState,
  type ThemeMode,
  type ToastState,
  type WorkspaceTab,
} from '../types/studio';
import type { HudDraft, HudScope } from './hudPreset';
import { type StageEdit } from './useStagePresetDraft';
import { type FxEdit, type FxPreset, type FxSelection } from './fxPreset';

export interface MonitorCandidatePreview {
  songIndex: number;
  url: string;
  title: string;
  platform: 'bilibili' | 'youtube';
  uploader?: string;
  durationStr?: string;
  thumbnail?: string;
}

export interface StudioStoreContextValue {
  hydrated: boolean;
  theme: ThemeMode;
  toggleTheme: () => void;
  playlist: PlaylistConfig;
  statusStore: ReturnType<typeof createExternalStore<StatusState>>;
  historyStore: HistoryStore;
  dirty: boolean;
  saveState: SaveState;
  saveError: string | null;
  isSaving: boolean;
  openingStudio: boolean;
  rackFilter: RackFilter;
  setRackFilter: (f: RackFilter) => void;
  activeView: ActiveView;
  activeIdx: number;
  fullEdit: boolean;
  setFullEdit: Dispatch<SetStateAction<boolean>>;
  activeTab: WorkspaceTab;
  setActiveTab: (t: WorkspaceTab) => void;
  sequenceInspectorTab: SequenceInspectorTab;
  setSequenceInspectorTab: (tab: SequenceInspectorTab) => void;
  activeClipIdx: number;
  fxSelection: FxSelection | null;
  activeSongToken: symbol | null;
  mediaVersion: number;
  beatVersion: number;
  mediaSyncPending: boolean;
  filteredSongs: Array<{ song: SongItem; idx: number }>;
  activeSong: SongItem | null;
  activeClips: SongClip[];
  activeClip: SongClip | null;
  activeMediaUrl: string;
  activeAudioUrl: string;
  activePlaybackUrl: string;
  activeSourceMode: EffectiveSourceMode;
  totalDurationStr: string;
  readyCount: number;
  missingCount: number;
  introPageCount: number;
  playback: ReturnType<typeof createExternalStore<number>>;
  trimTotalSec: number;
  isPlaying: boolean;
  trimLoopPlaying: boolean;
  setTrimLoopPlaying: (v: boolean) => void;
  lyricsLines: LyricLine[];
  loadingLyrics: boolean;
  activeBeatMap: BeatMap | null;
  analyzingBeats: boolean;
  showLogs: boolean;
  setShowLogs: (v: boolean | ((prev: boolean) => boolean)) => void;
  showTools: boolean;
  setShowTools: (v: boolean | ((prev: boolean) => boolean)) => void;
  toast: ToastState | null;
  dismissToast: () => void;
  notify: (message: string, kind?: 'info' | 'success') => void;
  notifyError: (message: string, opts?: { persistent?: boolean; showRetry?: boolean }) => void;
  videoRef: RefObject<HTMLMediaElement | null>;
  selectSong: (idx: number, clipIdx?: number) => void;
  selectIntro: () => void;
  stepTrack: (delta: number) => void;
  setSequenceName: (name: string) => void;
  savePlaylist: (opts?: { silent?: boolean; successMessage?: string }) => Promise<boolean>;
  retrySave: () => Promise<boolean>;
  undo: () => void;
  redo: () => void;
  beginHistoryTransaction: () => void;
  commitHistoryTransaction: () => void;
  addEmptySong: () => Promise<void>;
  deleteSong: (idx: number) => Promise<void>;
  reorderSongs: (fromIdx: number, toIdx: number) => Promise<void>;
  applyPlaylistOrder: (suggestion: PlaylistOrderSuggestion) => Promise<boolean>;
  analyzingMusicProfile: boolean;
  analyzeActiveSongMusicProfile: () => Promise<import('../types/studio').MusicProfile | null>;
  applyRecommendedStageAndFx: () => void;
  switchTrimClip: (cIdx: number) => void;
  addTrimClip: () => void;
  removeTrimClip: (cIdx: number) => void;
  setTrimPoint: (which: 'in' | 'out', seconds?: number) => void;
  nudgeTrim: (which: 'in' | 'out', delta: number) => void;
  setScrubPoint: (which: 'in' | 'out', sec: number) => void;
  setSequenceClipPoint: (songIndex: number, clipIndex: number, edge: 'in' | 'out', seconds: number) => void;
  setSongAudioOverlap: (songIndex: number, overlapSec: number | null, clipIndex?: number) => void;
  setSongAudioFade: (
    songIndex: number,
    edge: 'in' | 'out',
    seconds: number | null,
    clipIndex?: number,
  ) => void;
  setClipReason: (text: string) => void;
  setClipReasonMode: (mode: ReasonMode) => void;
  setClipReasonTiming: (pIdx: number, val: number) => void;
  stampClipReasonTiming: (pIdx: number) => void;
  onVideoLoaded: () => void;
  setFallbackDuration: (sec: number) => void;
  onVideoTimeUpdate: () => void;
  onFxTimeUpdate: (seconds: number) => void;
  onVideoPlayState: (playing: boolean) => void;
  togglePlay: () => void;
  seekTo: (sec: number) => void;
  seekBy: (delta: number) => void;
  nudgeLyricsOffset: (delta: number) => void;
  resetLyricsOffset: () => void;
  alignLyricToCurrent: (ln: LyricLine) => void;
  refetchLyrics: () => Promise<void>;
  importLocalLyrics: (file: File) => Promise<void>;
  syncLyricsToMv: () => Promise<void>;
  syncingLyricsMv: boolean;
  reanalyzeBeats: (opts?: { bpm?: number | null; beat_shift?: number }) => Promise<BeatMap | null>;
  alignSegmentJunction: (junctionSegmentIndex: number) => Promise<boolean>;
  alignAllJunctions: () => Promise<number>;
  updateActiveSongField: <K extends keyof SongItem>(key: K, value: SongItem[K]) => void;
  bindMusicSong: (
    provider: MusicSearchProvider,
    match: MusicSongMatch,
    expectedSong: SongItem,
  ) => Promise<boolean>;
  setClipVisualEffect: (value: string) => void;
  commitEditorDrafts: (drafts: { fx: FxEdit[]; hud: HudDraft[]; stage: StageEdit[] }) => void;
  applyFxPreset: (selection: FxSelection, preset: FxPreset | null) => Promise<boolean>;
  applyHudStyle: (
    scope: HudScope,
    style: HudStyleParams | null,
    songToken?: symbol | null,
  ) => Promise<boolean>;
  toggleVisualModifier: (modId: string) => Promise<void>;
  updateIntroField: (patch: Partial<PlaylistConfig['intro']>, opts?: { recalc?: boolean }) => void;
  setIntroBgMode: (mode: IntroBgMode) => void;
  setIndexOrder: (order: IndexOrder) => void;
  updateGlobalTransition: (patch: Partial<PlaylistConfig['transition']>) => void;
  updateOutro: (patch: Partial<NonNullable<PlaylistConfig['outro']>>) => void;
  updateClipOverlays: (
    update: (layers: NonNullable<SongClip['overlays']>) => NonNullable<SongClip['overlays']>,
  ) => void;
  candidateStore: ReturnType<typeof createCandidateStore>;
  setCustomQuery: (q: string) => void;
  sourceGalleryOpen: boolean;
  setSourceGalleryOpen: (v: boolean) => void;
  openCandidateGallery: () => void;
  setPlatform: (p: CandidatePlatform) => void;
  searchCandidates: (idx?: number) => Promise<void>;
  scoutCandidates: (idx?: number) => Promise<void>;
  showCandidateGallery: boolean;
  sourceCanPlayVideo: boolean;
  setSourceMode: (mode: MediaSourceMode) => Promise<void>;
  candidatePreview: MonitorCandidatePreview | null;
  setCandidatePreview: (preview: MonitorCandidatePreview | null) => void;
  clearCandidatePreview: () => void;
  adoptCandidate: (
    cand: Pick<CandidateItem, 'url'>,
    autoDownload?: boolean,
    quality?: string,
  ) => Promise<void>;
  uploadingLocal: boolean;
  uploadLocalFile: (file: File) => Promise<void>;
  downloadSingle: (idx?: number, candidateUrl?: string, quality?: string) => Promise<boolean>;
  scoutAllCandidates: (overwrite?: boolean) => Promise<void>;
  downloadAll: () => Promise<void>;
  runPreprocess: () => Promise<void>;
  analyzeAllVisuals: () => Promise<void>;
  openRemotionStudio: () => Promise<string | undefined>;
  renderRemotionVideo: () => Promise<void>;
  cancelRemotionRender: () => Promise<void>;
  clearLogs: () => Promise<void>;
  showNeteaseModal: boolean;
  setShowNeteaseModal: (v: boolean) => void;
  importingNetease: boolean;
  importNetease: (url: string, limit: number, append: boolean) => Promise<boolean>;
  biliUser: BiliStatus;
  showBiliModal: boolean;
  biliQrLoading: boolean;
  biliQrUrl: string;
  biliQrMessage: string;
  openBiliModal: () => Promise<void>;
  closeBiliModal: () => void;
  generateBiliQr: () => Promise<void>;
  logoutBili: () => Promise<void>;
  showNeteaseAudioModal: boolean;
  setShowNeteaseAudioModal: (v: boolean) => void;
  neteaseAudioCfg: NeteaseAudioConfig;
  savingNeteaseAudioCfg: boolean;
  openNeteaseAudioModal: () => Promise<void>;
  saveNeteaseAudioCfg: (payload: {
    api_url?: string;
    api_key?: string;
    default_quality?: string;
    source_priority?: string;
    script_text?: string;
  }) => Promise<boolean>;
  refreshNeteaseAudioCfg: () => Promise<void>;
  downloadNeteaseAudioSingle: (idx: number, mode: 'video' | 'audio', quality: string) => Promise<void>;
  downloadNeteaseAudioBatch: (
    mode: 'video' | 'audio',
    quality: string,
    missingOnly: boolean,
  ) => Promise<void>;
  showAgentModal: boolean;
  setShowAgentModal: (v: boolean) => void;
  agentCfg: AgentConfig;
  savingAgentCfg: boolean;
  openAgentModal: () => Promise<void>;
  saveAgentCfg: (payload: {
    provider_mode?: AgentProviderMode;
    cli_tool?: AgentCliTool;
    base_url?: string;
    api_key?: string;
    clear_api_key?: boolean;
    model?: string;
    vision_enabled?: boolean;
    style_preference?: AgentStylePreference;
  }) => Promise<boolean>;
  aiPrepareSingle: (
    idx?: number,
    quality?: string,
    overwriteMv?: boolean,
    overwriteClips?: boolean,
  ) => Promise<boolean>;
  aiPrepareAll: (quality?: string, overwriteMv?: boolean, overwriteClips?: boolean) => Promise<void>;
}
