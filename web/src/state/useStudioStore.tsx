import { type HistoryState } from './historyStore';
import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { type StatusState } from '../types/studio';
import { songSearchQuery } from '../utils/songSearch';

import type { StudioStoreContextValue } from './studioContract';
import { usePlaylistPersistence } from './usePlaylistPersistence';
import { useStudioHistory } from './useStudioHistory';
import { useTrimEditor } from './useTrimEditor';
import { useBeatAlignment } from './useBeatAlignment';
import { useMusicAgent } from './useMusicAgent';
import { useCandidateCache, useCandidateSearch } from './useCandidateSearch';
import { useMediaTasks } from './useMediaTasks';
import { useServiceSettings } from './useServiceSettings';
import { usePlaylistSync } from './usePlaylistSync';
import { useLyricsEditor } from './useLyricsEditor';
import { useProjectState } from './useProjectState';
import { useWorkspaceDismissal, useWorkspaceState } from './useWorkspaceState';
import { useStudioNotifications } from './useStudioNotifications';
import { usePlaybackControls } from './usePlaybackControls';
import { useTrackNavigation } from './useTrackNavigation';
import { useProjectManager } from './useProjectManager';
import { useStudioTasks } from './useStudioTasks';
import { useTrackEdits } from './useTrackEdits';
import { useVisualEdits } from './useVisualEdits';
export type { StudioStoreContextValue, MonitorCandidatePreview } from './studioContract';

const StudioStoreContext = createContext<StudioStoreContextValue | null>(null);

export function StudioProvider({ children }: { children: ReactNode }) {
  const project = useProjectState();
  const workspace = useWorkspaceState(project);
  const notices = useStudioNotifications();
  const transport = usePlaybackControls(workspace);
  const navigation = useTrackNavigation({ ...workspace, ...transport, playlistRef: project.playlistRef });
  const cache = useCandidateCache();

  // Hook inputs are narrowed by each module's Dependencies type. Only expose
  // the public fields below, never the mutable refs or the internal setters.
  const session = { ...project, ...workspace, ...transport, ...navigation, ...cache, ...notices };
  const persistence = usePlaylistPersistence(session);
  const history = useStudioHistory(session);
  const sync = usePlaylistSync(session);
  const savedSession = { ...session, ...persistence };
  const projects = useProjectManager(savedSession);
  const tracks = useTrackEdits(savedSession);

  const editor = { ...savedSession, updateActiveClip: tracks.updateActiveClip };
  const visuals = useVisualEdits(editor);
  const trim = useTrimEditor(editor);
  const lyrics = useLyricsEditor(editor);
  const beats = useBeatAlignment({ ...editor, formatClipSec: trim.formatClipSec });
  const agent = useMusicAgent({ ...editor, ...history, ...sync });
  const candidates = useCandidateSearch(session);
  const media = useMediaTasks({ ...savedSession, fetchPlaylist: projects.fetchPlaylist });
  const settings = useServiceSettings(savedSession);
  const tasks = useStudioTasks({
    ...notices,
    ...sync,
    playlistRef: project.playlistRef,
    setShowLogs: workspace.setShowLogs,
    fetchPlaylist: projects.fetchPlaylist,
    savePlaylist: persistence.savePlaylist,
  });
  useWorkspaceDismissal({ ...workspace, ...settings });

  const value = useMemo<StudioStoreContextValue>(
    () => ({
      hydrated: project.hydrated,
      theme: workspace.theme,
      toggleTheme: workspace.toggleTheme,
      playlist: project.playlist,
      statusStore: tasks.statusStore,
      historyStore: project.historyStore,
      dirty: project.dirty,
      saveState: project.saveState,
      saveError: project.saveError,
      isSaving: project.isSaving,
      openingStudio: tasks.openingStudio,
      rackFilter: workspace.rackFilter,
      setRackFilter: workspace.setRackFilter,
      activeView: workspace.activeView,
      activeIdx: workspace.activeIdx,
      fullEdit: workspace.fullEdit,
      setFullEdit: workspace.setFullEdit,
      activeTab: workspace.activeTab,
      setActiveTab: workspace.setActiveTab,
      sequenceInspectorTab: workspace.sequenceInspectorTab,
      setSequenceInspectorTab: workspace.setSequenceInspectorTab,
      activeClipIdx: workspace.clampedClipIdx,
      fxSelection: workspace.fxSelection,
      activeSongToken: workspace.activeSongToken,
      mediaVersion: transport.mediaVersion,
      beatVersion: beats.beatVersion,
      mediaSyncPending: transport.mediaSyncPending,
      filteredSongs: workspace.filteredSongs,
      activeSong: workspace.activeSong,
      activeClips: workspace.activeClips,
      activeClip: workspace.activeClip,
      activeMediaUrl: transport.activeMediaUrl,
      activeAudioUrl: transport.activeAudioUrl,
      activePlaybackUrl: transport.activePlaybackUrl,
      activeSourceMode: workspace.activeSourceMode,
      totalDurationStr: project.totalDurationStr,
      readyCount: project.readyCount,
      missingCount: project.missingCount,
      introPageCount: project.introPageCount,
      playback: transport.playback,
      trimTotalSec: transport.trimTotalSec,
      isPlaying: transport.isPlaying,
      trimLoopPlaying: transport.trimLoopPlaying,
      setTrimLoopPlaying: transport.setTrimLoopPlaying,
      lyricsLines: navigation.lyricsLines,
      loadingLyrics: navigation.loadingLyrics,
      activeBeatMap: beats.activeBeatMap,
      analyzingBeats: beats.analyzingBeats,
      showLogs: workspace.showLogs,
      setShowLogs: workspace.setShowLogs,
      showTools: workspace.showTools,
      setShowTools: workspace.setShowTools,
      candidatePreview: transport.candidatePreview,
      setCandidatePreview: transport.setCandidatePreview,
      clearCandidatePreview: transport.clearCandidatePreview,
      toast: notices.toast,
      dismissToast: notices.dismissToast,
      notify: notices.notify,
      notifyError: notices.notifyError,
      videoRef: transport.videoRef,
      selectSong: navigation.selectSong,
      selectIntro: navigation.selectIntro,
      stepTrack: navigation.stepTrack,
      setSequenceName: project.setSequenceName,
      savePlaylist: persistence.savePlaylist,
      retrySave: persistence.retrySave,
      undo: history.undo,
      redo: history.redo,
      beginHistoryTransaction: history.beginHistoryTransaction,
      commitHistoryTransaction: history.commitHistoryTransaction,
      addEmptySong: projects.addEmptySong,
      deleteSong: projects.deleteSong,
      reorderSongs: agent.reorderSongs,
      applyPlaylistOrder: agent.applyPlaylistOrder,
      analyzingMusicProfile: agent.analyzingMusicProfile,
      analyzeActiveSongMusicProfile: agent.analyzeActiveSongMusicProfile,
      applyRecommendedStageAndFx: agent.applyRecommendedStageAndFx,
      switchTrimClip: trim.switchTrimClip,
      addTrimClip: trim.addTrimClip,
      removeTrimClip: trim.removeTrimClip,
      setTrimPoint: trim.setTrimPoint,
      nudgeTrim: trim.nudgeTrim,
      setScrubPoint: trim.setScrubPoint,
      setSequenceClipPoint: trim.setSequenceClipPoint,
      setSongAudioOverlap: trim.setSongAudioOverlap,
      setSongAudioFade: trim.setSongAudioFade,
      setClipReason: trim.setClipReason,
      setClipReasonMode: trim.setClipReasonMode,
      setClipReasonTiming: trim.setClipReasonTiming,
      stampClipReasonTiming: trim.stampClipReasonTiming,
      onVideoLoaded: transport.onVideoLoaded,
      setFallbackDuration: transport.setFallbackDuration,
      onVideoTimeUpdate: transport.onVideoTimeUpdate,
      onFxTimeUpdate: transport.setTrimCurrentSec,
      onVideoPlayState: transport.onVideoPlayState,
      togglePlay: transport.togglePlay,
      seekTo: transport.seekTo,
      seekBy: transport.seekBy,
      nudgeLyricsOffset: lyrics.nudgeLyricsOffset,
      resetLyricsOffset: lyrics.resetLyricsOffset,
      alignLyricToCurrent: lyrics.alignLyricToCurrent,
      refetchLyrics: lyrics.refetchLyrics,
      importLocalLyrics: lyrics.syncLyrics,
      syncLyricsToMv: lyrics.syncLyricsToMv,
      syncingLyricsMv: lyrics.syncingLyricsMv,
      reanalyzeBeats: beats.reanalyzeBeats,
      alignSegmentJunction: beats.alignSegmentJunction,
      alignAllJunctions: beats.alignAllJunctions,
      updateActiveSongField: tracks.updateActiveSongField,
      bindMusicSong: tracks.bindMusicSong,
      setClipVisualEffect: visuals.setClipVisualEffect,
      commitEditorDrafts: visuals.commitEditorDrafts,
      applyFxPreset: visuals.applyFxPreset,
      applyHudStyle: visuals.applyHudStyle,
      toggleVisualModifier: visuals.toggleVisualModifier,
      updateIntroField: project.updateIntroField,
      setIntroBgMode: project.setIntroBgMode,
      setIndexOrder: project.setIndexOrder,
      updateGlobalTransition: project.updateGlobalTransition,
      updateOutro: project.updateOutro,
      updateClipOverlays: tracks.updateClipOverlays,
      candidateStore: cache.candidateStore,
      setCustomQuery: candidates.setCustomQuery,
      sourceGalleryOpen: workspace.sourceGalleryOpen,
      setSourceGalleryOpen: workspace.setSourceGalleryOpen,
      openCandidateGallery: candidates.openCandidateGallery,
      setPlatform: candidates.setPlatform,
      searchCandidates: candidates.searchCandidates,
      scoutCandidates: candidates.scoutCandidates,
      showCandidateGallery: candidates.showCandidateGallery,
      sourceCanPlayVideo: candidates.sourceCanPlayVideo,
      setSourceMode: media.setSourceMode,
      adoptCandidate: media.adoptCandidate,
      uploadingLocal: media.uploadingLocal,
      uploadLocalFile: media.uploadLocalFile,
      downloadSingle: media.downloadSingle,
      scoutAllCandidates: media.scoutAllCandidates,
      downloadAll: media.downloadAll,
      runPreprocess: media.runPreprocess,
      analyzeAllVisuals: media.analyzeAllVisuals,
      openRemotionStudio: tasks.openRemotionStudio,
      renderRemotionVideo: tasks.renderRemotionVideo,
      cancelRemotionRender: tasks.cancelRemotionRender,
      clearLogs: tasks.clearLogs,
      showNeteaseModal: workspace.showNeteaseModal,
      setShowNeteaseModal: workspace.setShowNeteaseModal,
      importingNetease: projects.importingNetease,
      importNetease: projects.importNetease,
      biliUser: settings.biliUser,
      showBiliModal: settings.showBiliModal,
      biliQrLoading: settings.biliQrLoading,
      biliQrUrl: settings.biliQrUrl,
      biliQrMessage: settings.biliQrMessage,
      openBiliModal: settings.openBiliModal,
      closeBiliModal: settings.closeBiliModal,
      generateBiliQr: settings.generateBiliQr,
      logoutBili: settings.logoutBili,
      showNeteaseAudioModal: settings.showNeteaseAudioModal,
      setShowNeteaseAudioModal: settings.updateShowNeteaseAudioModal,
      neteaseAudioCfg: settings.neteaseAudioCfg,
      savingNeteaseAudioCfg: settings.savingNeteaseAudioCfg,
      openNeteaseAudioModal: settings.openNeteaseAudioModal,
      saveNeteaseAudioCfg: settings.saveNeteaseAudioCfg,
      refreshNeteaseAudioCfg: settings.fetchNeteaseAudioCfg,
      downloadNeteaseAudioSingle: settings.downloadNeteaseAudioSingle,
      downloadNeteaseAudioBatch: settings.downloadNeteaseAudioBatch,
      showAgentModal: settings.showAgentModal,
      setShowAgentModal: settings.updateShowAgentModal,
      agentCfg: settings.agentCfg,
      savingAgentCfg: settings.savingAgentCfg,
      openAgentModal: settings.openAgentModal,
      saveAgentCfg: settings.saveAgentCfg,
      aiPrepareSingle: settings.aiPrepareSingle,
      aiPrepareAll: settings.aiPrepareAll,
    }),
    [
      project.hydrated,
      workspace.theme,
      workspace.toggleTheme,
      project.playlist,
      tasks.statusStore,
      project.historyStore,
      project.dirty,
      project.saveState,
      project.saveError,
      project.isSaving,
      tasks.openingStudio,
      workspace.rackFilter,
      workspace.activeView,
      workspace.activeIdx,
      workspace.fullEdit,
      workspace.activeTab,
      workspace.sequenceInspectorTab,
      workspace.clampedClipIdx,
      workspace.fxSelection,
      workspace.activeSongToken,
      transport.mediaVersion,
      beats.beatVersion,
      transport.mediaSyncPending,
      workspace.filteredSongs,
      workspace.activeSong,
      workspace.activeClips,
      workspace.activeClip,
      transport.activeMediaUrl,
      transport.activeAudioUrl,
      transport.activePlaybackUrl,
      workspace.activeSourceMode,
      project.totalDurationStr,
      project.readyCount,
      project.missingCount,
      project.introPageCount,
      transport.playback,
      transport.trimTotalSec,
      transport.isPlaying,
      transport.trimLoopPlaying,
      navigation.lyricsLines,
      navigation.loadingLyrics,
      beats.activeBeatMap,
      beats.analyzingBeats,
      workspace.showLogs,
      workspace.showTools,
      transport.candidatePreview,
      transport.setCandidatePreview,
      transport.clearCandidatePreview,
      notices.toast,
      notices.dismissToast,
      notices.notify,
      notices.notifyError,
      navigation.selectSong,
      navigation.selectIntro,
      navigation.stepTrack,
      project.setSequenceName,
      persistence.savePlaylist,
      persistence.retrySave,
      history.undo,
      history.redo,
      history.beginHistoryTransaction,
      history.commitHistoryTransaction,
      projects.addEmptySong,
      projects.deleteSong,
      agent.reorderSongs,
      agent.applyPlaylistOrder,
      agent.analyzingMusicProfile,
      agent.analyzeActiveSongMusicProfile,
      agent.applyRecommendedStageAndFx,
      trim.switchTrimClip,
      trim.addTrimClip,
      trim.removeTrimClip,
      trim.setTrimPoint,
      trim.nudgeTrim,
      trim.setScrubPoint,
      trim.setSequenceClipPoint,
      trim.setSongAudioOverlap,
      trim.setSongAudioFade,
      trim.setClipReason,
      trim.setClipReasonMode,
      trim.setClipReasonTiming,
      trim.stampClipReasonTiming,
      transport.onVideoLoaded,
      transport.setFallbackDuration,
      transport.onVideoTimeUpdate,
      transport.setTrimCurrentSec,
      transport.onVideoPlayState,
      transport.togglePlay,
      transport.seekTo,
      transport.seekBy,
      lyrics.nudgeLyricsOffset,
      lyrics.resetLyricsOffset,
      lyrics.alignLyricToCurrent,
      lyrics.refetchLyrics,
      lyrics.syncLyricsToMv,
      lyrics.syncingLyricsMv,
      lyrics.syncLyrics,
      beats.reanalyzeBeats,
      beats.alignSegmentJunction,
      beats.alignAllJunctions,
      tracks.updateActiveSongField,
      tracks.bindMusicSong,
      visuals.setClipVisualEffect,
      visuals.commitEditorDrafts,
      visuals.applyFxPreset,
      visuals.applyHudStyle,
      visuals.toggleVisualModifier,
      project.updateIntroField,
      project.setIntroBgMode,
      project.setIndexOrder,
      project.updateGlobalTransition,
      project.updateOutro,
      tracks.updateClipOverlays,
      cache.candidateStore,
      candidates.setCustomQuery,
      workspace.sourceGalleryOpen,
      candidates.openCandidateGallery,
      candidates.setPlatform,
      candidates.searchCandidates,
      candidates.scoutCandidates,
      candidates.showCandidateGallery,
      candidates.sourceCanPlayVideo,
      media.setSourceMode,
      media.adoptCandidate,
      media.uploadingLocal,
      media.uploadLocalFile,
      media.downloadSingle,
      media.scoutAllCandidates,
      media.downloadAll,
      media.runPreprocess,
      media.analyzeAllVisuals,
      tasks.openRemotionStudio,
      tasks.renderRemotionVideo,
      tasks.cancelRemotionRender,
      tasks.clearLogs,
      workspace.showNeteaseModal,
      projects.importingNetease,
      projects.importNetease,
      settings.biliUser,
      settings.showBiliModal,
      settings.biliQrLoading,
      settings.biliQrUrl,
      settings.biliQrMessage,
      settings.openBiliModal,
      settings.closeBiliModal,
      settings.generateBiliQr,
      settings.logoutBili,
      settings.showNeteaseAudioModal,
      settings.updateShowNeteaseAudioModal,
      settings.neteaseAudioCfg,
      settings.savingNeteaseAudioCfg,
      settings.openNeteaseAudioModal,
      settings.saveNeteaseAudioCfg,
      settings.fetchNeteaseAudioCfg,
      settings.downloadNeteaseAudioSingle,
      settings.downloadNeteaseAudioBatch,
      settings.showAgentModal,
      settings.updateShowAgentModal,
      settings.agentCfg,
      settings.savingAgentCfg,
      settings.openAgentModal,
      settings.saveAgentCfg,
      settings.aiPrepareSingle,
      settings.aiPrepareAll,
    ],
  );

  return <StudioStoreContext.Provider value={value}>{children}</StudioStoreContext.Provider>;
}

export function useStudioStore(): StudioStoreContextValue {
  const ctx = useContext(StudioStoreContext);
  if (!ctx) {
    throw new Error('useStudioStore must be used inside StudioProvider');
  }
  return ctx;
}

export function usePlaybackTime(): number {
  const { playback } = useStudioStore();
  return useSyncExternalStore(playback.subscribe, playback.getSnapshot);
}

export function useStudioStatus(): StatusState {
  const { statusStore } = useStudioStore();
  return useSyncExternalStore(statusStore.subscribe, statusStore.getSnapshot);
}

export function useHistoryState(): HistoryState {
  const { historyStore } = useStudioStore();
  return useSyncExternalStore(historyStore.subscribe, historyStore.getSnapshot);
}

export function useActiveCandidates() {
  const { activeIdx, activeSong, candidateStore } = useStudioStore();
  const { candidates, platforms, queries, loading } = useSyncExternalStore(
    candidateStore.subscribe,
    candidateStore.getSnapshot,
  );
  const activeCandidates = candidates[activeIdx] || [];
  return {
    activeCandidates,
    activePlatform: platforms[activeIdx] || 'all',
    customQuery: queries[activeIdx] ?? (activeSong ? songSearchQuery(activeSong) : ''),
    loadingCandidates: Boolean(loading[activeIdx]),
    lockedCandidate: activeCandidates.find((candidate) => candidate.url === activeSong?.youtube_url) ?? null,
  };
}
