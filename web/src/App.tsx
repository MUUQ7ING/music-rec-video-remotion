import { createPortal } from 'react-dom';
import { ShortcutProvider, useShortcutActions } from './state/shortcuts';
import { Segmented } from '@andeus/ui';
import { WorkbenchBackdrop } from './components/WorkbenchBackdrop';
import { WorkstationResize } from './components/WorkstationResize';
import { WorkstationPrintStrip } from './components/WorkstationPrintStrip';
import type { FxEdit, FxPreset } from './state/fxPreset';
import { EditorSaveContext } from './state/editorSave';
import type { HudDraft, HudScope } from './state/hudPreset';
import { useStagePresetDraft } from './state/useStagePresetDraft';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { ColumnDivider } from './components/ColumnDivider';
import { Topbar } from './components/Topbar';
import { TrackRack } from './components/TrackRack';
import { Toast } from './components/ui/Toast';
import { ControlTooltip } from './components/ui/ControlTooltip';
import { StudioProvider, useStudioStore } from './state/useStudioStore';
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

function StudioShell({ shellRef, projected, companionHidden, hudHidden, onCloseCompanion, onCloseHud }: {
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
    activeClip,
    fxSelection,
    commitEditorDrafts,
    toast,
    dismissToast,
    retrySave,
    savePlaylist,

    stepTrack,
    showNeteaseModal,
    showBiliModal,
    showNeteaseAudioModal,
  } = useStudioStore();

  const songs = playlist.songs || [];
  const sequenceEdit = fullEdit && songs.length > 0;
  const stagePreset = useStagePresetDraft(fxSelection);
  const editingTrack = activeView === 'song' && activeSong;
  const overlayCount = activeClip?.overlays?.length ?? 0;
  const hasStageCue = Boolean(
    activeSong && (
      (activeSong.transition_style && activeSong.transition_style !== 'inherit') ||
      activeSong.incoming_black ||
      activeSong.incoming_warning ||
      activeSong.audio_fade_in != null ||
      activeSong.audio_fade_out != null ||
      (activeSong.visual_effect && activeSong.visual_effect !== 'mv') ||
      (activeSong.visual_modifiers?.length ?? 0) > 0
    ),
  );
  const fxTarget = fxSelection?.clip ?? fxSelection?.song;
  const fxDraft = fxTarget ? fxDrafts.get(fxTarget)?.preset ?? null : null;
  const setFxDraft = useCallback((preset: FxPreset | null, target = fxTarget) => {
    if (!target) return;
    setFxDrafts(current => {
      const selection = current.get(target)?.selection ?? (target === fxTarget ? fxSelection : null);
      if ((!preset && !current.has(target)) || (preset && !selection)) return current;
      const next = new Map(current);
      if (preset && selection) next.set(target, { selection, preset });
      else next.delete(target);
      return next;
    });
  }, [fxSelection, fxTarget]);
  const globalHudDraft = hudDrafts.get(null) ?? null;
  const songHudDraft = activeSongToken ? hudDrafts.get(activeSongToken) ?? null : null;
  const hudDraftKey = hudScope === 'song' && activeSongToken ? activeSongToken : null;
  const hudDraft = hudDrafts.get(hudDraftKey) ?? null;
  const setHudDraft = (draft: HudDraft | null) => setHudDrafts(current => {
    const next = new Map(current);
    if (draft) next.set(draft.songToken, draft);
    else if (current.get(hudDraftKey) === hudDraft) next.delete(hudDraftKey);
    return next;
  });
  const flushEditorDrafts = () => {
    if (!fxDrafts.size && !hudDrafts.size && !stagePreset.edits.length) return;
    commitEditorDrafts({ fx: [...fxDrafts.values()], hud: [...hudDrafts.values()], stage: stagePreset.edits });
    setFxDrafts(current => new Map([...current].filter(([key, value]) => fxDrafts.get(key) !== value)));
    setHudDrafts(current => new Map([...current].filter(([key, value]) => hudDrafts.get(key) !== value)));
    stagePreset.clearSaved(stagePreset.edits);
  };
  const saveEditor = (options?: { silent?: boolean; successMessage?: string }) => {
    flushEditorDrafts();
    return savePlaylist(options);
  };

  useShortcutActions(!hydrated ? {} : {
    save: () => void saveEditor(editingTrack && activeTab === 'trim'
      ? { successMessage: '定剪分段、文案与歌词偏移已保存' } : undefined),
    mode: songs.length ? () => setFullEdit(next => !next) : undefined,
    trackBack: () => stepTrack(-1),
    trackNext: () => stepTrack(1),
    lyricsTab: editingTrack && !sequenceEdit ? () => setActiveTab('trim') : undefined,
    sourceTab: editingTrack && !sequenceEdit ? () => setActiveTab('source') : undefined,
    fxTab: editingTrack && !sequenceEdit ? () => setActiveTab('stage') : undefined,
  });

  const modalOpen = showNeteaseModal || showBiliModal || showNeteaseAudioModal;
  const modals = modalOpen ? (
    <Suspense fallback={null}>
      {showNeteaseModal && <NeteaseImportModal />}
      {showBiliModal && <BiliAuthModal />}
      {showNeteaseAudioModal && <NeteaseAudioModal />}
    </Suspense>
  ) : null;

  const editorSaveValue = {
    hasDrafts: Boolean(fxDrafts.size || hudDrafts.size || stagePreset.edits.length),
    flush: flushEditorDrafts,
    save: saveEditor,
  };

  if (!hydrated) {
    return (
      <EditorSaveContext.Provider value={editorSaveValue}>
        <div className="fx-workbench" data-hud-visible={!hudHidden} data-companion-visible={!companionHidden}>
          <div key="workstation-shell" ref={shellRef} className="shell" />
        </div>
      </EditorSaveContext.Provider>
    );
  }

  const workstation = (
    <div key="workstation-shell" ref={shellRef} className="shell">
      <Topbar fullEdit={fullEdit} onFullEditChange={setFullEdit} />

      <div className="workspace">
        <TrackRack followSelection={sequenceEdit} />
        <ColumnDivider side="rack" />

        <main className="deck">
          {(sequenceEdit || editingTrack) && (
            <div className="deck-bar">
              <div className="deck-bar-left">
                <div className="deck-id">
                  <span className="deck-index">
                    {editingTrack ? String(activeIdx + 1).padStart(2, '0') : '00'}
                  </span>
                  <div className="deck-title-wrap">
                    <div className="deck-title" data-testid="deck-title">
                      {editingTrack ? activeSong.title || '未命名曲目' : '开场白 & 全局转场'}
                    </div>
                    {editingTrack && (
                      <div className="deck-sub">
                        {activeSong.artist || '未知歌手'} · {formatSongDuration(activeSong)}
                      </div>
                    )}
                  </div>
                </div>

                {!sequenceEdit && (
                  <>
                    <span className="deck-bar-sep" />

                    <div className="tab-strip andeus-tabs">
                      <Segmented
                        size="s"
                        value={activeTab}
                        onChange={setActiveTab}
                        options={[
                          { value: 'trim', label: <span className="tab-label-wrap" data-testid="tab-trim">Lyrics &amp; Copy</span> },
                          {
                            value: 'overlays',
                            label: (
                              <span className="tab-label-wrap" data-testid="tab-overlays">
                                Overlays
                                {overlayCount > 0 && (
                                  <span className="tab-corner-badge mono" data-testid="tab-overlays-count">
                                    {overlayCount > 99 ? '99+' : overlayCount}
                                  </span>
                                )}
                              </span>
                            ),
                          },
                          {
                            value: 'stage',
                            label: (
                              <span className="tab-label-wrap" data-testid="tab-stage">
                                Stage &amp; FX
                                {hasStageCue && <span className="tab-corner-dot" aria-hidden="true" />}
                              </span>
                            ),
                          },
                          { value: 'source', label: <span className="tab-label-wrap" data-testid="tab-source">Source</span> },
                        ]}
                      />
                    </div>
                  </>
                )}
              </div>

              {sequenceEdit ? (
                <div className="deck-bar-right mono">
                  <span>{songs.length} {songs.length === 1 ? 'TRACK' : 'TRACKS'}</span>
                  <span>· {playlist.fps || 60} FPS</span>
                  <span title="预计导出 MP4 大小，实际大小取决于画面内容" data-testid="export-size-estimate">
                    · ≈ {formatEstimatedExportSize(playlist)}
                  </span>
                </div>
              ) : activeSong && (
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
            </div>
          )}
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
    query.addEventListener('change', onResize);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      query.removeEventListener('change', onResize);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, []);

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
        />
        <ControlTooltip />
        <div className="workbench-top-controls" data-testid="workbench-top-controls">
          {error && <span className="workstation-view-status" role="status">3D 暂不可用，已返回二维。</span>}
          {view === 'flat' && (
            <>
              <button
                type="button"
                className="workbench-top-btn"
                data-testid="hud-companion-toggle"
                aria-label={hudOpen ? '关闭卡片副机' : '打开卡片副机'}
                aria-pressed={hudOpen}
                onClick={() => setHudVisible(!hudOpen)}
              >
                卡片副机
              </button>
              <button
                type="button"
                className="workbench-top-btn"
                data-testid="fx-companion-toggle"
                aria-label={companionOpen ? '关闭 FX 副机' : '打开 FX 副机'}
                aria-pressed={companionOpen}
                onClick={() => setCompanionVisible(!companionOpen)}
              >
                FX 副机
              </button>
            </>
          )}
          {desktop && (
            <button
              type="button"
              className="workstation-view-switch"
              data-testid="workstation-view-switch"
              aria-label={view === 'flat' ? '进入 3D 工作台' : '返回 2D 工作台'}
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
              onClick={() => reset3dRef.current()}
            >
              正面
            </button>
          )}
        </div>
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
