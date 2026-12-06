import { createPortal } from 'react-dom';
import { ShortcutProvider, useShortcutActions } from './state/shortcuts';
import { isPublicDemo } from './api/publicDemo';
import { BatchTools } from './components/BatchDrawer';
import { ConsoleToggle } from './components/ConsoleDrawer';
import { WorkbenchProject } from './components/ProjectSelector';
import { WorkbenchBackdrop } from './components/WorkbenchBackdrop';
import { WorkstationResize } from './components/WorkstationResize';
import { WorkstationPrintStrip } from './components/WorkstationPrintStrip';
import type { FxEdit, FxPreset } from './state/fxPreset';
import { EditorSaveContext } from './state/editorSave';
import type { HudDraft, HudScope } from './state/hudPreset';
import { useStagePresetDraft } from './state/useStagePresetDraft';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ColumnDivider } from './components/ColumnDivider';
import { ShortcutSettings } from './components/ShortcutSettings';
import { DeckEditControls } from './components/DeckEditControls';
import { Topbar } from './components/Topbar';
import { TrackRack } from './components/TrackRack';
import { IconKey } from './components/ui/IconKey';
import { Toast } from './components/ui/Toast';
import { ControlTooltip } from './components/ui/ControlTooltip';
import { StudioProvider, useHistoryState, useStudioStatus, useStudioStore } from './state/useStudioStore';
import { useUnifiedHistory } from './state/useCompanionHistory';
import { formatEstimatedExportSize, formatSongDuration } from './utils/time';
import { EmptyStateView } from './views/EmptyStateView';
import { IntroGlobalView } from './views/IntroGlobalView';
import { MonitorTrimView } from './views/MonitorTrimView';

function WorkstationChunkFailure({ onFailure }: { onFailure: () => void }) {
  useEffect(onFailure, [onFailure]);
  return <></>;
}

const WorkstationViewport = lazy(() => import('./components/workstation3d/WorkstationViewport')
  .catch(() => ({ default: WorkstationChunkFailure })));
const desktopViewport = '(min-width: 1100px) and (min-height: 700px) and (pointer: fine)';

const TrackCompositionPreview = lazy(() => import('./components/TrackCompositionPreview'));
const HudCompanion = lazy(() => import('./components/HudCompanion').then((m) => ({ default: m.HudCompanion })));
const FxCompanion = lazy(() => import('./components/FxCompanion').then((m) => ({ default: m.FxCompanion })));
const NeteaseImportModal = lazy(() => import('./components/modals/NeteaseImportModal').then((m) => ({ default: m.NeteaseImportModal })));
const BiliAuthModal = lazy(() => import('./components/modals/BiliAuthModal').then((m) => ({ default: m.BiliAuthModal })));
const NeteaseAudioModal = lazy(() => import('./components/modals/NeteaseAudioModal').then((m) => ({ default: m.NeteaseAudioModal })));

const COMPANION_OPEN_KEY = 'mrv_fx_companion_open';
const HUD_OPEN_KEY = 'mrv_hud_companion_open';

function readCompanionOpen() {
  try {
    return localStorage.getItem(COMPANION_OPEN_KEY) !== 'false';
  } catch {
    return true;
  }
}

function readHudOpen() {
  try {
    return localStorage.getItem(HUD_OPEN_KEY) !== 'false';
  } catch {
    return true;
  }
}

function StudioShell({ shellRef, projected, companionHidden, hudHidden, onCloseCompanion, onCloseHud, children }: {
  children: ReactNode;
  shellRef: RefObject<HTMLDivElement | null>;
  projected: boolean;
  companionHidden: boolean;
  hudHidden: boolean;
  onCloseCompanion: () => void;
  onCloseHud: () => void;
}) {
  const [sequencePreview, setSequencePreview] = useState<{ frame: number }>();
  const previewSequence = (frame: number) => {
    setSequencePreview({ frame });
    setFullEdit(true);
  };
  const [fxDrafts, setFxDrafts] = useState(() => new Map<symbol, FxEdit>());
  const [hudScope, setHudScope] = useState<HudScope>('global');
  const [hudDrafts, setHudDrafts] = useState(() => new Map<symbol | null, HudDraft>());
  const {
    hydrated,
    playlist,
    activeView,
    activeIdx,
    fullEdit,
    setFullEdit,
    activeTab,
    setActiveTab,
    activeSong,
    activeSongToken,
    activeClips,
    fxSelection,
    commitEditorDrafts,
    toast,
    dismissToast,
    retrySave,
    savePlaylist,
    undo: playlistUndo,
    redo: playlistRedo,
    beginHistoryTransaction,
    commitHistoryTransaction,

    stepTrack,
    showNeteaseModal,
    showBiliModal,
    showNeteaseAudioModal,
  } = useStudioStore();

  const historyState = useHistoryState();
  const fxDraftsRef = useRef(fxDrafts);
  fxDraftsRef.current = fxDrafts;
  const hudDraftsRef = useRef(hudDrafts);
  hudDraftsRef.current = hudDrafts;

  const {
    canUndo,
    canRedo,
    undo,
    redo,
    recordDraftChange,
    pruneDraftHistory,
    beginDraftTransaction,
    commitDraftTransaction,
  } = useUnifiedHistory({
    historyState,
    playlistUndo,
    playlistRedo,
    fxDrafts,
    hudDrafts,
    setFxDrafts,
    setHudDrafts,
  });

  // Group continuous pointer drags on sliders/knobs into a single undo transaction (press -> release).
  useEffect(() => {
    let activeDrag = false;
    const endDrag = () => {
      if (!activeDrag) return;
      activeDrag = false;
      commitDraftTransaction();
      commitHistoryTransaction();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || activeDrag) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('[role="slider"], input[type="range"]')) return;
      activeDrag = true;
      beginDraftTransaction();
      beginHistoryTransaction();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointerup', endDrag, true);
    window.addEventListener('pointercancel', endDrag, true);
    return () => {
      endDrag();
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointerup', endDrag, true);
      window.removeEventListener('pointercancel', endDrag, true);
    };
  }, [beginDraftTransaction, beginHistoryTransaction, commitDraftTransaction, commitHistoryTransaction]);

  const songs = playlist.songs || [];
  const sequenceEdit = fullEdit && songs.length > 0;
  const stagePreset = useStagePresetDraft(fxSelection);
  const editingTrack = activeView === 'song' && activeSong;
  const fxTarget = fxSelection?.clip ?? fxSelection?.song;
  const fxDraft = fxTarget ? fxDrafts.get(fxTarget)?.preset ?? null : null;
  const setFxDraft = useCallback((
    preset: FxPreset | null,
    target = fxTarget,
    options?: { applied?: boolean; coalesceKey?: string },
  ) => {
    if (!target) return;
    const current = fxDraftsRef.current;
    const selection = current.get(target)?.selection ?? (target === fxTarget ? fxSelection : null);
    if ((!preset && !current.has(target)) || (preset && !selection)) {
      if (options?.applied) pruneDraftHistory('fx:');
      return;
    }
    const next = new Map(current);
    if (preset && selection) next.set(target, { selection, preset });
    else next.delete(target);
    fxDraftsRef.current = next;
    setFxDrafts(next);
    if (options?.applied) {
      pruneDraftHistory('fx:');
    } else {
      const key = options?.coalesceKey ? `fx:${String(target)}:${options.coalesceKey}` : undefined;
      recordDraftChange(current, hudDraftsRef.current, next, hudDraftsRef.current, key);
    }
  }, [fxSelection, fxTarget, pruneDraftHistory, recordDraftChange]);
  const globalHudDraft = hudDrafts.get(null) ?? null;
  const songHudDraft = activeSongToken ? hudDrafts.get(activeSongToken) ?? null : null;
  const hudDraftKey = hudScope === 'song' && activeSongToken ? activeSongToken : null;
  const hudDraft = hudDrafts.get(hudDraftKey) ?? null;
  const setHudDraft = useCallback((
    draft: HudDraft | null,
    options?: { applied?: boolean; coalesceKey?: string },
  ) => {
    const current = hudDraftsRef.current;
    const next = new Map(current);
    if (draft) {
      next.set(draft.songToken, draft);
    } else if (current.has(hudDraftKey)) {
      next.delete(hudDraftKey);
    } else {
      if (options?.applied) pruneDraftHistory('hud:');
      return;
    }
    hudDraftsRef.current = next;
    setHudDrafts(next);
    if (options?.applied) {
      pruneDraftHistory('hud:');
    } else {
      const key = options?.coalesceKey ? `hud:${hudDraftKey ? 'song' : 'global'}:${options.coalesceKey}` : undefined;
      recordDraftChange(fxDraftsRef.current, current, fxDraftsRef.current, next, key);
    }
  }, [hudDraftKey, pruneDraftHistory, recordDraftChange]);
  const flushEditorDrafts = useCallback(() => {
    if (!fxDrafts.size && !hudDrafts.size && !stagePreset.edits.length) return;
    commitEditorDrafts({ fx: [...fxDrafts.values()], hud: [...hudDrafts.values()], stage: stagePreset.edits });
    setFxDrafts(current => {
      const next = new Map([...current].filter(([key, value]) => fxDrafts.get(key) !== value));
      fxDraftsRef.current = next;
      return next;
    });
    setHudDrafts(current => {
      const next = new Map([...current].filter(([key, value]) => hudDrafts.get(key) !== value));
      hudDraftsRef.current = next;
      return next;
    });
    pruneDraftHistory();
    stagePreset.clearSaved(stagePreset.edits);
  }, [commitEditorDrafts, fxDrafts, hudDrafts, pruneDraftHistory, stagePreset.clearSaved, stagePreset.edits]);
  const saveEditor = useCallback((options?: { silent?: boolean; successMessage?: string }) => {
    flushEditorDrafts();
    return savePlaylist(options);
  }, [flushEditorDrafts, savePlaylist]);

  useShortcutActions(!hydrated ? {} : {
    save: () => void saveEditor(editingTrack && activeTab === 'trim'
      ? { successMessage: '定剪分段、文案与歌词偏移已保存' } : undefined),
    undo: canUndo ? undo : undefined,
    redo: canRedo ? redo : undefined,
    mode: songs.length ? () => setFullEdit(next => !next) : undefined,
    trackBack: () => stepTrack(-1),
    trackNext: () => stepTrack(1),
    sourceTab: editingTrack && !sequenceEdit ? () => setActiveTab('source') : undefined,
    lyricsTab: editingTrack && !sequenceEdit ? () => setActiveTab('trim') : undefined,
    fxTab: editingTrack && !sequenceEdit ? () => setActiveTab('stage') : undefined,
    cueTab: editingTrack && !sequenceEdit ? () => setActiveTab('cue') : undefined,
    overlaysTab: editingTrack && !sequenceEdit ? () => setActiveTab('overlays') : undefined,
  });

  const modalOpen = showNeteaseModal || showBiliModal || showNeteaseAudioModal;
  const modals = modalOpen ? (
    <Suspense fallback={null}>
      {showNeteaseModal && <NeteaseImportModal />}
      {showBiliModal && <BiliAuthModal />}
      {showNeteaseAudioModal && <NeteaseAudioModal />}
    </Suspense>
  ) : null;

  const hasDrafts = Boolean(fxDrafts.size || hudDrafts.size || stagePreset.edits.length);
  const editorSaveValue = useMemo(() => ({
    hasDrafts,
    flush: flushEditorDrafts,
    save: saveEditor,
    canUndo,
    canRedo,
    undo,
    redo,
  }), [hasDrafts, flushEditorDrafts, saveEditor, canUndo, canRedo, undo, redo]);

  if (!hydrated) {
    return (
      <EditorSaveContext.Provider value={editorSaveValue}>
        {children}
        <div className="fx-workbench" data-hud-visible={!hudHidden} data-companion-visible={!companionHidden}>
          <div key="workstation-shell" ref={shellRef} className="shell" />
        </div>
      </EditorSaveContext.Provider>
    );
  }

  const workstation = (
    <div key="workstation-shell" ref={shellRef} className="shell">
      <Topbar />

      <div className="workspace">
        <TrackRack followSelection={sequenceEdit} />
        <ColumnDivider side="rack" />

        <main className="deck">
          <div className="deck-bar deck-command-bar">
            {(sequenceEdit || editingTrack) && (
              <div className="deck-bar-left">
                <div className="deck-id">
                  <span className="deck-index">
                    {editingTrack ? String(activeIdx + 1).padStart(2, '0') : '00'}
                  </span>
                  <div className="deck-title-wrap">
                    <div className="deck-title" data-testid="deck-title" title={editingTrack ? activeSong.title : undefined}>
                      {editingTrack ? activeSong.title || '未命名曲目' : '开场与全局'}
                    </div>
                    {editingTrack && (
                      <div className="deck-sub" title={activeSong.artist || undefined}>
                        {activeSong.artist || '未知歌手'} · {formatSongDuration(activeSong)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {sequenceEdit ? (
              <div className="deck-bar-right mono">
                <span>{songs.length} {songs.length === 1 ? 'TRACK' : 'TRACKS'}</span>
                <span>· {playlist.fps || 60} FPS</span>
                <span title="预计导出 MP4 大小，实际大小取决于画面内容" data-testid="export-size-estimate">
                  · ≈ {formatEstimatedExportSize(playlist)}
                </span>
              </div>
            ) : editingTrack && (
              <div className="deck-bar-right mono">
                <span>
                  {activeSong.has_file && activeSong.file_size_mb
                    ? `${activeSong.file_size_mb}MB`
                    : 'NO MEDIA'}
                </span>
                {activeSong.has_normalized ? <span>· -14 LUFS</span> : null}
                {activeClips.length > 1 ? <span>· {activeClips.length} CLIPS</span> : null}
              </div>
            )}

            <DeckEditControls fullEdit={fullEdit} onFullEditChange={setFullEdit} />
          </div>
          {sequenceEdit ? (
            <Suspense fallback={<p>Loading sequence preview…</p>}><TrackCompositionPreview full stagePreset={stagePreset} previewRequest={sequencePreview} onPreviewApplied={() => setSequencePreview(undefined)} fxDraft={fxDraft} hudDraft={globalHudDraft} songHudDraft={songHudDraft} onFxDraftChange={setFxDraft} /></Suspense>
          ) : songs.length === 0 && activeView !== 'intro' ? (
            <EmptyStateView />
          ) : activeView === 'intro' ? (
            <IntroGlobalView onPreview={previewSequence} />
          ) : activeSong ? <MonitorTrimView stagePreset={stagePreset} onSequencePreview={previewSequence} fxDraft={fxDraft} hudDraft={globalHudDraft} songHudDraft={songHudDraft} onFxDraftChange={setFxDraft} /> : null}
        </main>
      </div>

      <div className="dock-footer" hidden={!toast}>
        <Toast
          message={toast?.message ?? null}
          tone={toast?.kind === 'error' ? 'error' : 'info'}
          actionLabel={toast?.showRetry ? '重试保存' : undefined}
          actionTestId={toast?.showRetry ? 'save-retry-btn' : undefined}
          onAction={toast?.showRetry ? () => { flushEditorDrafts(); void retrySave(); } : undefined}
          onDismiss={dismissToast}
        />
      </div>

      <WorkstationPrintStrip />
      <WorkstationResize />
      {projected
        ? modalOpen && createPortal(<div className="shell workstation-modal-host">{modals}</div>, document.getElementById('root')!)
        : modals}
    </div>
  );

  return (
    <EditorSaveContext.Provider value={editorSaveValue}>
    {children}
    <div className="fx-workbench" data-hud-visible={!hudHidden} data-companion-visible={!companionHidden}>
      {workstation}
      {!hudHidden && (
        <Suspense fallback={null}>
          <HudCompanion
            hidden={hudHidden}
            scope={hudScope}
            onScopeChange={setHudScope}
            draft={hudDraft}
            onDraft={setHudDraft}
            onClose={onCloseHud}
          />
        </Suspense>
      )}
      {!companionHidden && (
        <Suspense fallback={null}>
          <FxCompanion
            onSequencePreview={previewSequence}
            hidden={companionHidden}
            draft={fxDraft}
            onDraft={setFxDraft}
            onClose={onCloseCompanion}
          />
        </Suspense>
      )}
    </div>
    </EditorSaveContext.Provider>
  );
}

function WorkbenchTasks() {
  const status = useStudioStatus();
  const active = status.is_rendering || status.is_downloading;
  const progress = Math.max(0, Math.min(100, Math.round(status.progress_percent || 0)));

  return (
    <div className="workbench-control-group" role="group" aria-label="Tasks">
      {!isPublicDemo && <BatchTools />}
      <ConsoleToggle />
      {active && (
        <span
          className="workbench-task-progress"
          role="progressbar"
          aria-label={status.is_rendering ? 'Export progress' : 'Download progress'}
          aria-valuenow={progress}
        >{progress}%</span>
      )}
    </div>
  );
}

function WorkbenchPreferences() {
  const { theme, toggleTheme } = useStudioStore();

  return (
    <div className="workbench-control-group" role="group" aria-label="Preferences">
      <IconKey
        size="xs"
        icon={theme === 'light' ? 'moon' : 'sun'}
        label={theme === 'light' ? '切换到深色主题' : '切换到浅色主题'}
        data-testid="theme-toggle"
        onClick={toggleTheme}
      />
      <ShortcutSettings />
    </div>
  );
}

export function App() {
  const shellRef = useRef<HTMLDivElement>(null);
  const reset3dRef = useRef<() => void>(() => {});
  const [desktop, setDesktop] = useState(() => window.matchMedia(desktopViewport).matches);
  const [view, setView] = useState<'flat' | 'loading' | 'projected'>('flat');
  const [companionOpen, setCompanionOpen] = useState(readCompanionOpen);
  const [hudOpen, setHudOpen] = useState(readHudOpen);
  const [error, setError] = useState(false);
  const onReady = useCallback(() => setView('projected'), []);
  const onFailure = useCallback(() => {
    setError(true);
    setView('flat');
  }, []);
  const setCompanionVisible = useCallback((next: boolean) => {
    setCompanionOpen(next);
    try {
      localStorage.setItem(COMPANION_OPEN_KEY, String(next));
    } catch {
      return;
    }
  }, []);
  const setHudVisible = useCallback((next: boolean) => {
    setHudOpen(next);
    try {
      localStorage.setItem(HUD_OPEN_KEY, String(next));
    } catch {
      return;
    }
  }, []);
  useEffect(() => {
    const query = window.matchMedia(desktopViewport);
    const onResize = () => {
      setDesktop(query.matches);
      if (!query.matches) setView('flat');
    };
    const onFullscreen = () => {
      if (document.fullscreenElement) setView('flat');
    };
    const onOpenFxCompanion = () => setCompanionVisible(true);
    window.addEventListener('mrv:open-fx-companion', onOpenFxCompanion);
    query.addEventListener('change', onResize);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      window.removeEventListener('mrv:open-fx-companion', onOpenFxCompanion);
      query.removeEventListener('change', onResize);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, [setCompanionVisible]);

  return (
    <StudioProvider>
      <ShortcutProvider>
        <WorkbenchBackdrop shellRef={shellRef} />
        <StudioShell
          shellRef={shellRef}
          projected={view === 'projected'}
          companionHidden={view !== 'flat' || !companionOpen}
          hudHidden={view !== 'flat' || !hudOpen}
          onCloseCompanion={() => setCompanionVisible(false)}
          onCloseHud={() => setHudVisible(false)}
        >
          <section className="workbench-top-controls" data-testid="workbench-top-controls" aria-label="Workbench controls">
            <WorkbenchProject />
            <div className="workbench-actions">
              <WorkbenchTasks />
              {error && <span className="workstation-view-status" role="status">3D 暂不可用，已返回二维。</span>}
              <div className="workbench-control-group" role="group" aria-label="View">
                {view === 'flat' && (
                  <>
                    <button
                      type="button"
                      className="workbench-top-btn"
                      data-testid="hud-companion-toggle"
                      aria-label={hudOpen ? '关闭 HUD 样式面板' : '打开 HUD 样式面板'}
                      data-control-tooltip={hudOpen ? '关闭 HUD 样式面板' : '打开 HUD 样式面板'}
                      aria-pressed={hudOpen}
                      onClick={() => setHudVisible(!hudOpen)}
                    >
                      HUD
                    </button>
                    <button
                      type="button"
                      className="workbench-top-btn"
                      data-testid="fx-companion-toggle"
                      aria-label={companionOpen ? '关闭 FX 特效副机' : '打开 FX 特效副机'}
                      data-control-tooltip={companionOpen ? '关闭 FX 特效副机' : '打开 FX 特效副机'}
                      aria-pressed={companionOpen}
                      onClick={() => setCompanionVisible(!companionOpen)}
                    >
                      FX
                    </button>
                  </>
                )}
                {desktop && (
                  <button
                    type="button"
                    className="workstation-view-switch"
                    data-testid="workstation-view-switch"
                    aria-label={view === 'flat' ? '进入 3D 工作台' : '返回 2D 工作台'}
                    data-control-tooltip={view === 'flat' ? '切换到 3D 工作台视角' : '返回 2D 平面视角'}
                    aria-pressed={view === 'projected'}
                    onClick={() => {
                      setError(false);
                      setView(view === 'flat' ? 'loading' : 'flat');
                    }}
                  >
                    {view === 'flat' ? '3D' : '2D'}
                  </button>
                )}
                {view !== 'flat' && (
                  <button
                    className="workstation-front"
                    type="button"
                    data-testid="workstation-front"
                    aria-label="重置到正面视角"
                    data-control-tooltip="重置 3D 视角到正面"
                    onClick={() => reset3dRef.current()}
                  >
                    FRONT
                  </button>
                )}
              </div>
              <WorkbenchPreferences />
            </div>
          </section>
        </StudioShell>
        <ControlTooltip />
        {view !== 'flat' && (
          <Suspense fallback={<span className="workstation-view-status" role="status">正在载入 3D…</span>}>
            <WorkstationViewport shellRef={shellRef} onReady={onReady} onFailure={onFailure} resetRef={reset3dRef} />
          </Suspense>
        )}
      </ShortcutProvider>
    </StudioProvider>
  );
}

export default App;
