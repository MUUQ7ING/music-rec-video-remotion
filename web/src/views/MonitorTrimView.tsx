import { editingRatio, revealInScroller } from '../components/workstation3d/coordinates';
import { useShortcutActions } from '../state/shortcuts';
import type { StagePresetController, StagePresetKind } from '../state/useStagePresetDraft';
import type { FxPreset } from '../state/fxPreset';
import type { HudDraft } from '../state/hudPreset';
import { IconKey } from '../components/ui/IconKey';
import { isPublicDemo } from '../api/publicDemo';
import { SourceMatrixView } from './SourceMatrixView';
import { StageFxView } from './StageFxView';
import { ColumnDivider } from '../components/ColumnDivider';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { LyricsPanel } from '../components/LyricsPanel';
import { MonitorScreen } from '../components/MonitorScreen';
import type { MixReading } from '../components/SequenceMix';
import { MeterStrip, MixMeterStrip } from '../components/MeterStrip';
import { ReasonPanel } from '../components/ReasonPanel';
import { TapeScrubber } from '../components/TapeScrubber';
import type { PlayerRef } from '@remotion/player';
import { SafeImage } from '../components/ui/SafeImage';
import { TactileButton } from '../components/ui/TactileButton';
import { usePlaybackTime, useStudioStore } from '../state/useStudioStore';
import { releaseMeterGraph } from '../utils/audioMeter';
import { coverSrc, fmtSec, parseSec } from '../utils/time';

const TrackCompositionPreview = lazy(() => import('../components/TrackCompositionPreview'));
const ClipOverlayControls = lazy(() => import('../components/OverlayControls').then((m) => ({ default: m.ClipOverlayControls })));

export function MonitorTrimView({ fxDraft, hudDraft = null, songHudDraft = null, onFxDraftChange, onSequencePreview, stagePreset }: {
  fxDraft: FxPreset | null;
  hudDraft?: HudDraft | null;
  songHudDraft?: HudDraft | null;
  onFxDraftChange: (preset: FxPreset) => void;
  onSequencePreview: (frame: number) => void;
  stagePreset: StagePresetController;
}) {
  const {
    activeIdx,
    activeTab,
    activeSong,
    activeClips,
    activeClipIdx,
    activeClip,
    playlist,
    playback,
    seekTo,
    togglePlay,
    setTrimPoint,
    trimLoopPlaying,
    setTrimLoopPlaying,
    onFxTimeUpdate,
    activeMediaUrl,
    trimTotalSec,
    videoRef,
    switchTrimClip,
    addTrimClip,
    removeTrimClip,
    onVideoLoaded,
    onVideoTimeUpdate,
    onVideoPlayState,
  } = useStudioStore();
  const trimCurrentSec = usePlaybackTime();

  const [showEffect, setShowEffect] = useState(isPublicDemo);
  const [overlayPreview, setOverlayPreview] = useState<{ frame: number }>();
  const previewOverlay = (frame: number) => {
    videoRef.current?.pause();
    fxInitialPlayingRef.current = false;
    setShowEffect(true);
    setOverlayPreview({ frame });
  };
  const [effectPlaying, setEffectPlaying] = useState(false);
  const [effectMix, setEffectMix] = useState<MixReading | null>(null);
  const monitorStageRef = useRef<HTMLDivElement>(null);
  const effectPlayer = useRef<PlayerRef>(null);
  const fxInitialSecRef = useRef<number | undefined>(undefined);
  const fxInitialPlayingRef = useRef(false);
  const pendingSourceSecRef = useRef<number | null>(null);
  const clipListRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const list = clipListRef.current;
    const selectedClip = list?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!list || !selectedClip) return;
    revealInScroller(list, selectedClip, 'x');
  }, [activeIdx, activeClipIdx, activeClips.length]);

  useEffect(() => {
    fxInitialSecRef.current = undefined;
    fxInitialPlayingRef.current = false;
  }, [activeIdx, activeClipIdx]);

  useLayoutEffect(() => {
    if (!showEffect && pendingSourceSecRef.current !== null) {
      const target = pendingSourceSecRef.current;
      pendingSourceSecRef.current = null;
      seekTo(target);
    }
  }, [showEffect, seekTo]);

  const seekEffect = (seconds: number) => {
    const player = effectPlayer.current;
    if (!player) return;
    const fps = playlist.fps || 60;
    const start = parseSec(activeClip?.start);
    const frames = Math.max(fps, Math.round((parseSec(activeClip?.end) - start) * fps));
    player.seekTo(Math.max(0, Math.min(frames - 1, Math.round((seconds - start) * fps))));
  };

  const initialSplit = (() => {
    const v = parseFloat(localStorage.getItem('mrv_side_split') || '50');
    return Number.isFinite(v) ? Math.max(22, Math.min(78, v)) : 50;
  })();

  const [sideSplitPct, setSideSplitPct] = useState(initialSplit);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const sideStackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  useLayoutEffect(() => {
    if (sideStackRef.current) sideStackRef.current.scrollTop = 0;
  }, [activeTab]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current || !sideStackRef.current) return;
      const pct = Math.max(22, Math.min(78, editingRatio(sideStackRef.current, e, 'y') * 100));
      setSideSplitPct(Math.round(pct * 10) / 10);
    };
    const onUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      setDraggingSplit(false);
      setSideSplitPct((cur) => {
        localStorage.setItem('mrv_side_split', String(cur));
        return cur;
      });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    return () => {
      releaseMeterGraph(el);
    };
  }, [activeMediaUrl, videoRef]);

  const startSplitDrag = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    draggingRef.current = true;
    setDraggingSplit(true);
  };

  const resetSideSplit = () => {
    setSideSplitPct(50);
    localStorage.setItem('mrv_side_split', '50');
  };

  const sideStackStyle = {
    gridTemplateRows: `calc(${sideSplitPct}% - var(--module-seam) / 2) var(--module-seam) calc(${100 - sideSplitPct}% - var(--module-seam) / 2)`,
  };

  const openEffectPreview = useCallback(() => {
    const video = videoRef.current;
    const exactSec = video && Number.isFinite(video.currentTime) ? video.currentTime : playback.getSnapshot();
    fxInitialPlayingRef.current = Boolean(video && !video.paused);
    video?.pause();
    fxInitialSecRef.current = exactSec;
    setEffectPlaying(false);
    setShowEffect(true);
  }, [playback, videoRef]);
  const lastFxDraft = useRef<FxPreset | null>(null);
  useLayoutEffect(() => {
    if (fxDraft && fxDraft !== lastFxDraft.current && !showEffect) openEffectPreview();
    lastFxDraft.current = fxDraft;
  }, [fxDraft, openEffectPreview, showEffect]);
  const onEffectPlaybackChange = useCallback((playing: boolean) => {
    if (playing) fxInitialPlayingRef.current = false;
    setEffectPlaying(playing);
  }, []);

  const sourcePosition = () => {
    if (showEffect) {
      const player = effectPlayer.current;
      return player ? parseSec(activeClip?.start) + player.getCurrentFrame() / (playlist.fps || 60) : trimCurrentSec;
    }
    return videoRef.current?.currentTime ?? trimCurrentSec;
  };

  const toggleEffectPreview = () => {
    if (!showEffect) {
      openEffectPreview();
      return;
    }
    const exactSec = sourcePosition();
    effectPlayer.current?.pause();
    pendingSourceSecRef.current = exactSec;
    seekTo(exactSec);
    setEffectPlaying(false);
    setShowEffect(false);
  };

  const togglePlayback = () => {
    if (showEffect) effectPlayer.current?.toggle();
    else togglePlay();
  };
  const seek = showEffect ? seekEffect : seekTo;
  const hasPlayback = showEffect || Boolean(activeMediaUrl);
  const move = (delta: number) => seek(sourcePosition() + delta);
  const frameSeconds = 1 / (playlist.fps || 60);
  const pulse = (id: string) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const button = document.getElementById(id);
    if (!button || button.getAnimations().length) return;
    const press = getComputedStyle(button).getPropertyValue('--light-key-travel').trim() || 'translateY(2px)';
    button.animate([{ transform: press }, { transform: 'translate(0, 0)' }], { duration: 120, easing: 'ease-out' });
  };
  const mark = (point: 'in' | 'out') => {
    setTrimPoint(point, sourcePosition());
    pulse(`trim-set-${point}-key`);
  };
  const playShortcut = hasPlayback ? () => {
    togglePlayback();
    pulse('transport-play-key');
  } : undefined;
  useShortcutActions({
    play: playShortcut,
    playTrack: playShortcut,
    back: hasPlayback ? () => move(-0.5) : undefined,
    forward: hasPlayback ? () => move(0.5) : undefined,
    backFast: hasPlayback ? () => move(-2) : undefined,
    forwardFast: hasPlayback ? () => move(2) : undefined,
    frameBack: hasPlayback ? () => move(-frameSeconds) : undefined,
    frameNext: hasPlayback ? () => move(frameSeconds) : undefined,
    clipBack: activeClipIdx > 0 ? () => switchTrimClip(activeClipIdx - 1) : undefined,
    clipNext: activeClipIdx + 1 < activeClips.length ? () => switchTrimClip(activeClipIdx + 1) : undefined,
    markIn: hasPlayback ? () => mark('in') : undefined,
    markOut: hasPlayback ? () => mark('out') : undefined,
    jumpIn: hasPlayback ? () => seek(parseSec(activeClip?.start)) : undefined,
    jumpOut: hasPlayback ? () => seek(parseSec(activeClip?.end)) : undefined,
    loop: () => setTrimLoopPlaying(!trimLoopPlaying),
    preview: toggleEffectPreview,
    addClip: addTrimClip,
  });

  const browseStagePreset = (kind: StagePresetKind, value?: string) => {
    stagePreset.onDraftChange(kind, value);
    if (kind === 'visual' && value !== undefined && !showEffect) openEffectPreview();
  };
  const focusMonitor = () => monitorStageRef.current?.focus({ preventScroll: true });

  return (
    <div className="deck-body fill-mode">
      <div className="trim-grid">
        <section className="monitor-col" aria-label="Monitor and trim">
          <div className="monitor-module-header">
            <h2 className="print-legend">Monitor</h2>
            <div className="clip-strip">
              <div className="clip-list" ref={clipListRef}>
                {activeClips.map((clip, cIdx) => (
                  <TactileButton customLayout
                    key={cIdx}
                    type="button"
                    data-testid={`clip-pill-${cIdx}`}
                    title={`切换到片段 ${cIdx + 1} (${clip.start}–${clip.end})`}
                    active={cIdx === activeClipIdx}
                    aria-pressed={cIdx === activeClipIdx}
                    className={cIdx === activeClipIdx ? 'clip-pill active' : 'clip-pill'}
                    onClick={() => switchTrimClip(cIdx)}
                  >
                    <span>CLIP {cIdx + 1}</span>
                    <span>
                      {clip.start}–{clip.end}
                    </span>
                  </TactileButton>
                ))}
              </div>
              <IconKey icon="plus" label="Add clip" size="xs" data-testid="add-clip-btn" onClick={() => addTrimClip()} />
              {activeClips.length > 1 && (
                <IconKey
                  icon="trash"
                  label="Delete clip"
                  variant="danger"
                  size="xs"
                  data-testid="del-clip-btn"
                  onClick={() => removeTrimClip(activeClipIdx)}
                />
              )}
            </div>
            <TactileButton
              className="icon-key"
              aria-label={showEffect ? 'Source Preview' : 'FX Preview'}
              size="xs"
              active={showEffect}
              aria-pressed={showEffect}
              onClick={event => {
                toggleEffectPreview();
                if (event.detail > 0) focusMonitor();
              }}
            >
              FX
            </TactileButton>
          </div>

          <MonitorScreen
            stageRef={monitorStageRef}
            currentTime={fmtSec(trimCurrentSec)}
            duration={trimTotalSec > 0 ? fmtSec(trimTotalSec) : '—'}
            label={`${showEffect ? 'FX' : 'SOURCE'} · Clip ${activeClipIdx + 1}/${activeClips.length}`}
            meter={showEffect ? <MixMeterStrip mix={effectMix} /> : <MeterStrip />}
            onTogglePlayback={togglePlayback}
          >
            <div className="monitor-picture" hidden={showEffect}>
              {activeMediaUrl ? (
                <video
                  key={activeMediaUrl}
                  ref={videoRef}
                  data-testid="monitor-video"
                  src={activeMediaUrl}
                  playsInline
                  preload="metadata"
                  onLoadedMetadata={() => onVideoLoaded()}
                  onTimeUpdate={() => onVideoTimeUpdate()}
                  onPlay={() => onVideoPlayState(true)}
                  onPause={() => onVideoPlayState(false)}
                  onEnded={() => onVideoPlayState(false)}
                />
              ) : (
                <div className="screen-empty">
                  <SafeImage
                    src={coverSrc(activeSong)}
                    alt={activeSong?.title || ''}
                    className="screen-empty-cover"
                    fallback={null}
                  />
                  <div className="mono">{isPublicDemo ? 'COVER ONLY · ONLINE DEMO' : `NO VIDEO SIGNAL FOR TRACK ${activeIdx + 1}`}</div>
                </div>
              )}
            </div>
            {showEffect && (
              <div className="song-effect-preview">
                <Suspense fallback={<p>Loading FX preview…</p>}>
                  <TrackCompositionPreview
                    transportRef={effectPlayer}
                    previewRequest={overlayPreview}
                    onPreviewApplied={() => setOverlayPreview(undefined)}
                    trackDraft={stagePreset.draft}
                    fxDraft={fxDraft}
                    hudDraft={hudDraft}
                    songHudDraft={songHudDraft}
                    initialSourceSec={fxInitialSecRef.current}
                    initiallyPlaying={fxInitialPlayingRef.current}
                    onPlaybackChange={onEffectPlaybackChange}
                    onSourceTimeChange={onFxTimeUpdate}
                    onMix={setEffectMix}
                  />
                </Suspense>
              </div>
            )}
          </MonitorScreen>
          <TapeScrubber previewTransport={showEffect ? { playing: effectPlaying, toggle: togglePlayback, seek: seekEffect, currentTime: sourcePosition } : undefined} />
        </section>

        <div ref={sideStackRef} className="side-stack" style={activeTab === 'trim' ? sideStackStyle : { gridTemplateRows: 'minmax(0, 1fr)' }}>
          <ColumnDivider side="editor" />
          {activeTab === 'overlays' ? (
            <div className="song-inspector">
              <Suspense fallback={null}>
                <ClipOverlayControls
                  key={`${playlist.project_id}:${activeSong?.song_id}:${activeClipIdx}`}
                  clipCurrentSec={Math.max(0, trimCurrentSec - parseSec(activeClip?.start))}
                  onSeekClipSec={(clipSec) => {
                    const targetSourceSec = parseSec(activeClip?.start) + clipSec;
                    if (showEffect) seekEffect(targetSourceSec);
                    else seekTo(targetSourceSec);
                  }}
                  onPreview={previewOverlay}
                />
              </Suspense>
            </div>
          ) : activeTab !== 'trim' ? (
            <div className="song-inspector">
              {activeTab === 'source' ? <SourceMatrixView /> : (
                <StageFxView embedded draft={stagePreset.draft} onDraftChange={browseStagePreset} onPointerApply={focusMonitor}
                  onModifierApply={() => { if (!showEffect) openEffectPreview(); }}
                  fxDraft={fxDraft} onFxDraftChange={onFxDraftChange} onSequencePreview={onSequencePreview} />
              )}
            </div>
          ) : <>
          <LyricsPanel onPreviewSeek={showEffect ? seekEffect : undefined} />
          <div
            className={draggingSplit ? 'side-splitter active' : 'side-splitter'}
            data-testid="side-splitter"
            onMouseDown={startSplitDrag}
            onDoubleClick={resetSideSplit}
            title="拖拽调整歌词与文案区高度，双击恢复 50/50"
          />
          <ReasonPanel />
          </>}
        </div>
      </div>
    </div>
  );
}
