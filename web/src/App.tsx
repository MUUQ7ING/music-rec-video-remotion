import { ShortcutProvider, useShortcutActions } from './state/shortcuts';
import { Segmented } from '@andeus/ui';
import { WorkstationResize } from './components/WorkstationResize';
import { lazy, Suspense, useState } from 'react';
import { ColumnDivider } from './components/ColumnDivider';
import { Topbar } from './components/Topbar';
import { TrackRack } from './components/TrackRack';
import { BiliAuthModal } from './components/modals/BiliAuthModal';
import { NeteaseAudioModal } from './components/modals/NeteaseAudioModal';
import { NeteaseImportModal } from './components/modals/NeteaseImportModal';
import { Toast } from './components/ui/Toast';
import { ControlTooltip } from './components/ui/ControlTooltip';
import { StudioProvider, useStudioStore } from './state/useStudioStore';
import { formatSongDuration } from './utils/time';
import { EmptyStateView } from './views/EmptyStateView';
import { IntroGlobalView } from './views/IntroGlobalView';
import { MonitorTrimView } from './views/MonitorTrimView';

const TrackCompositionPreview = lazy(() => import('./components/TrackCompositionPreview'));

function StudioShell() {
  const [fullEdit, setFullEdit] = useState(false);
  const {
    hydrated,
    playlist,
    activeView,
    activeIdx,
    activeTab,
    setActiveTab,
    activeSong,
    activeClips,
    toast,
    dismissToast,
    retrySave,
    savePlaylist,
    applyTrimAndSave,
    stepTrack,
  } = useStudioStore();

  const songs = playlist.songs || [];
  const sequenceEdit = fullEdit && songs.length > 0;
  const editingTrack = activeView === 'song' && activeSong;

  useShortcutActions(!hydrated ? {} : {
    save: () => {
      if (editingTrack && activeTab === 'trim') void applyTrimAndSave();
      else void savePlaylist({ silent: false });
    },
    mode: songs.length ? () => setFullEdit(next => !next) : undefined,
    trackBack: () => stepTrack(-1),
    trackNext: () => stepTrack(1),
    lyricsTab: editingTrack && !sequenceEdit ? () => setActiveTab('trim') : undefined,
    sourceTab: editingTrack && !sequenceEdit ? () => setActiveTab('source') : undefined,
    fxTab: editingTrack && !sequenceEdit ? () => setActiveTab('stage') : undefined,
  });

  if (!hydrated) return <div className="shell" />;

  return (
    <div className="shell">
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
            <Suspense fallback={<p>Loading sequence preview…</p>}><TrackCompositionPreview full /></Suspense>
          ) : songs.length === 0 && activeView !== 'intro' ? (
            <EmptyStateView />
          ) : activeView === 'intro' ? (
            <IntroGlobalView />
          ) : activeSong ? <MonitorTrimView /> : null}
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

      <WorkstationResize />
      <NeteaseImportModal />
      <BiliAuthModal />
      <NeteaseAudioModal />
    </div>
  );
}

export function App() {
  return (
    <StudioProvider>
      <ShortcutProvider>
        <StudioShell />
        <ControlTooltip />
      </ShortcutProvider>
    </StudioProvider>
  );
}

export default App;
