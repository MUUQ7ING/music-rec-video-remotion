import { createPortal } from 'react-dom';
import { ShortcutProvider, useShortcutActions } from './state/shortcuts';
import { Segmented } from '@andeus/ui';
import { WorkbenchBackdrop } from './components/WorkbenchBackdrop';
import { WorkstationResize } from './components/WorkstationResize';
import { WorkstationPrintStrip } from './components/WorkstationPrintStrip';
import { FxCompanion } from './components/FxCompanion';
import { HudCompanion } from './components/HudCompanion';
import type { FxPreset } from './state/fxPreset';
import type { HudDraft, HudScope } from './state/hudPreset';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { ColumnDivider } from './components/ColumnDivider';
import { Topbar } from './components/Topbar';
import { TrackRack } from './components/TrackRack';
import { BiliAuthModal } from './components/modals/BiliAuthModal';
import { NeteaseAudioModal } from './components/modals/NeteaseAudioModal';
import { NeteaseImportModal } from './components/modals/NeteaseImportModal';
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
  const [fullEdit, setFullEdit] = useState(false);
  const [fxDrafts, setFxDrafts] = useState(() => new Map<symbol, FxPreset>());
  const [hudScope, setHudScope] = useState<HudScope>('global');
  const [hudDraft, setHudDraft] = useState<HudDraft | null>(null);
  const {
    hydrated,
    playlist,
    activeView,
    activeIdx,
    activeTab,
    setActiveTab,
    activeSong,
    activeClips,
    fxSelection,
    applyFxPreset,
    applyHudStyle,
    toast,
    dismissToast,
    retrySave,
    savePlaylist,
    applyTrimAndSave,
    stepTrack,
    showNeteaseModal,
    showBiliModal,
    showNeteaseAudioModal,
  } = useStudioStore();

  const songs = playlist.songs || [];
  const sequenceEdit = fullEdit && songs.length > 0;
  const editingTrack = activeView === 'song' && activeSong;
  const fxTarget = fxSelection?.clip ?? fxSelection?.song;
  const fxDraft = fxTarget ? fxDrafts.get(fxTarget) ?? null : null;
  const setFxDraft = useCallback((preset: FxPreset | null, target = fxTarget) => {
    if (!target) return;
    setFxDrafts(current => {
      if ((!preset && !current.has(target)) || current.get(target) === preset) return current;
      const next = new Map(current);
      if (preset) next.set(target, preset);
      else next.delete(target);
      return next;
    });
  }, [fxTarget]);

  useShortcutActions(!hydrated ? {} : {
    save: () => {
      void (async () => {
        if (hudDraft) {
          const ok = await applyHudStyle(hudDraft.scope, hudDraft.params, hudDraft.songToken);
          if (ok) setHudDraft(null);
        }
        if (fxDraft && fxSelection && fxTarget) {
          const ok = await applyFxPreset({ song: fxSelection.song, clip: fxSelection.clip }, fxDraft);
          if (ok) setFxDraft(null, fxTarget);
        }
        if (editingTrack && activeTab === 'trim') await applyTrimAndSave();
        else await savePlaylist({ silent: false });
      })();
    },
    mode: songs.length ? () => setFullEdit(next => !next) : undefined,
    trackBack: () => stepTrack(-1),
    trackNext: () => stepTrack(1),
    lyricsTab: editingTrack && !sequenceEdit ? () => setActiveTab('trim') : undefined,
    sourceTab: editingTrack && !sequenceEdit ? () => setActiveTab('source') : undefined,
    fxTab: editingTrack && !sequenceEdit ? () => setActiveTab('stage') : undefined,
  });

  const modals = <><NeteaseImportModal /><BiliAuthModal /><NeteaseAudioModal /></>;
  const modalOpen = showNeteaseModal || showBiliModal || showNeteaseAudioModal;

  if (!hydrated) {
    return (
      <div className="fx-workbench" data-hud-visible={!hudHidden} data-companion-visible={!companionHidden}>
        <div key="workstation-shell" ref={shellRef} className="shell" />
      </div>
    );
  }

  const workstation = (
    <div key="workstation-shell" ref={shellRef} className="shell">
      <Topbar fullEdit={fullEdit} onFullEditChange={setFullEdit} />

      <div className="workspace">
        <TrackRack followSelection={fullEdit} />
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
                          { value: 'trim', label: <span data-testid="tab-trim">Lyrics &amp; Copy</span> },
                          { value: 'source', label: <span data-testid="tab-source">Source</span> },
                          { value: 'stage', label: <span data-testid="tab-stage">Stage &amp; FX</span> },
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
            <Suspense fallback={<p>Loading sequence preview…</p>}><TrackCompositionPreview full fxDraft={fxDraft} hudDraft={hudDraft} onFxDraftChange={setFxDraft} /></Suspense>
          ) : songs.length === 0 && activeView !== 'intro' ? (
            <EmptyStateView />
          ) : activeView === 'intro' ? (
            <IntroGlobalView />
          ) : activeSong ? <MonitorTrimView fxDraft={fxDraft} hudDraft={hudDraft} onFxDraftChange={setFxDraft} /> : null}
        </main>
      </div>

      <div className="dock-footer" hidden={!toast}>
        <Toast
          message={toast?.message ?? null}
          tone={toast?.kind === 'error' ? 'error' : 'info'}
          actionLabel={toast?.showRetry ? '重试保存' : undefined}
          actionTestId={toast?.showRetry ? 'save-retry-btn' : undefined}
          onAction={toast?.showRetry ? () => retrySave() : undefined}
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
    <div className="fx-workbench" data-hud-visible={!hudHidden} data-companion-visible={!companionHidden}>
      {workstation}
      <HudCompanion
        hidden={hudHidden}
        scope={hudScope}
        onScopeChange={setHudScope}
        draft={hudDraft}
        onDraft={setHudDraft}
        onClose={onCloseHud}
      />
      <FxCompanion hidden={companionHidden} draft={fxDraft} onDraft={setFxDraft} onClose={onCloseCompanion} />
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
