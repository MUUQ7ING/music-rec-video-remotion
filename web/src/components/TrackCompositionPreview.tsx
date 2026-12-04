import { useShortcutActions } from '../state/shortcuts';
import { applyStagePreset, type StagePresetController, type StagePresetDraft } from '../state/useStagePresetDraft';
import { applyFxToSong, type FxPreset } from '../state/fxPreset';
import type { HudDraft } from '../state/hudPreset';
import { isPublicDemo } from '../api/publicDemo';
import { ReasonPanel } from './ReasonPanel';
import { ColumnDivider } from './ColumnDivider';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import { SequenceMix, type MixReading } from './SequenceMix';
import { SequenceTape } from './SequenceTape';
import { MixMeterStrip } from './MeterStrip';
import { MonitorScreen } from './MonitorScreen';
import { MonitorFullscreenKey } from './MonitorFullscreenKey';
import { IconKey } from './ui/IconKey';
import { fmtSec, parseSec } from '../utils/time';
import { expandPlaylistSegments, getIntroFrames, resolveIncomingStyle } from '../../../remotion/src/utils/segments';
import { useAvailableOverlayAssets } from '../utils/overlayAssets';
import type { PlaylistConfig } from '../../../remotion/src/types';
import type { SongItem } from '../types/studio';
import { useStudioStore } from '../state/useStudioStore';
import { IntroGlobalView } from '../views/IntroGlobalView';
import { StageFxView } from '../views/StageFxView';
import { Bay } from './ui/Bay';

export default function TrackCompositionPreview({ full = false, transportRef, initialSourceSec, initiallyPlaying = false, onPlaybackChange, onSourceTimeChange, onMix, trackDraft = null, fxDraft = null, hudDraft = null, songHudDraft = null, onFxDraftChange, previewRequest, onPreviewApplied, stagePreset }: {
  full?: boolean;
  stagePreset?: StagePresetController;
  previewRequest?: { frame: number };
  onPreviewApplied?: () => void;
  trackDraft?: StagePresetDraft | null;
  fxDraft?: FxPreset | null;
  hudDraft?: HudDraft | null;
  songHudDraft?: HudDraft | null;
  onFxDraftChange?: (preset: FxPreset) => void;
  transportRef?: RefObject<PlayerRef | null>;
  initialSourceSec?: number;
  initiallyPlaying?: boolean;
  onMix?: (mix: MixReading | null) => void;
  onPlaybackChange?: (playing: boolean) => void;
  onSourceTimeChange?: (seconds: number) => void;
}) {
  const { playlist, activeSong, activeClip, activeClipIdx, activeClips, activeIdx, activeView, selectSong, switchTrimClip, trimLoopPlaying, setClipReasonTiming, rackFilter, setRackFilter } = useStudioStore();
  const localPlayer = useRef<PlayerRef>(null);
  const player = transportRef ?? localPlayer;
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sequenceLoop, setSequenceLoop] = useState(false);
  const [clipZoom, setClipZoom] = useState(false);
  const [mix, setMix] = useState<MixReading | null>(null);
  const draft = full ? stagePreset?.draft ?? null : trackDraft;
  const previewSong = full ? null : activeSong;
  const previewClip = full ? null : activeClip;
  const previewSongs = full ? playlist.songs : previewSong ? [previewSong] : [];
  const available = useAvailableOverlayAssets(previewSongs.flatMap(song => (song.clips ?? []).flatMap(clip =>
    (clip.overlays ?? []).flatMap(layer => layer.path ? [layer.path] : []))));
  const inputProps = useMemo(() => {
    const applyDrafts = (song: SongItem) => {
      let nextSong = fxDraft ? applyFxToSong(song, song.clips?.length > 1 ? activeClipIdx : null, fxDraft) : song;
      if (songHudDraft) nextSong = { ...nextSong, hud_style: songHudDraft.params };
      return applyStagePreset(nextSong, activeClipIdx, draft);
    };
    const songs = full
      ? playlist.songs.map((song, index) => index === activeIdx ? applyDrafts(song) : song)
      : previewSong ? [applyDrafts(previewSong)] : [];
    const singleSong = full ? undefined : songs[0];
    if (singleSong && resolveIncomingStyle(singleSong, playlist) === 'lyric_glow') {
      const fps = playlist.fps || 60;
      const sourceSongs = playlist.songs.map((song, index) => index === activeIdx ? singleSong : song);
      const entry = activeClipIdx === 0 ? expandPlaylistSegments({ ...playlist, songs: sourceSongs }, fps)
        .find(segment => segment.songIndex === activeIdx && segment.clipIndex === 0) : undefined;
      songs[0] = entry?.lyricGlowFrames
        ? { ...singleSong, lyric_glow_return: entry.lyricGlowFrames / fps }
        : { ...singleSong, transition_style: 'none' };
    }
    const composition: PlaylistConfig = {
      ...playlist,
      hud_style: hudDraft && hudDraft.scope === 'global' ? hudDraft.params : playlist.hud_style,
      intro: full ? playlist.intro : { ...playlist.intro, enabled: false },
      outro: full ? playlist.outro : null,
      songs: songs.map(song => ({
        ...song,
        clips: (previewClip ? [song.clips?.[activeClipIdx] ?? previewClip] : song.clips).map(clip => ({
          ...clip,
          overlays: clip.overlays?.filter(layer => !layer.path || available[layer.path] === true),
        })),
        normalized_path: song.has_normalized ? song.normalized_path : '',
        file_path: song.has_file ? song.file_path : '',
        audio_path: song.has_audio ? song.audio_path : '',
        cover_path: song.has_cover ? song.cover_path : '',
        lyrics_path: song.has_lyrics ? song.lyrics_path : '',
      })),
    };
    return { playlist: composition, mediaBaseUrl: '/api/composition-media' };
  }, [playlist, previewSong, previewClip, full, activeIdx, activeClipIdx, draft, fxDraft, hudDraft, songHudDraft, available]);
  const fps = playlist.fps || 60;
  const segments = useMemo(() => {
    let frame = 0;
    return expandPlaylistSegments(inputProps.playlist, fps).map(segment => {
      const start = frame;
      frame += segment.durationFrames - segment.transitionAfterFrames + segment.blackAfterFrames;
      return { ...segment, start, next: frame };
    });
  }, [inputProps, fps]);
  const frames = segments.at(-1)?.next ?? 0;
  const selectedSegmentIndex = segments.findIndex(segment => segment.songIndex === activeIdx && segment.clipIndex === activeClipIdx);
  const chosen = segments[selectedSegmentIndex];
  const incomingIndex = segments.findIndex(segment => segment.songIndex === activeIdx);
  const incoming = segments[incomingIndex];
  const incomingTransition = segments[incomingIndex - 1];
  const transitionDraft = full ? draft?.transition ?? null : null;
  useLayoutEffect(() => {
    if (transitionDraft === null || !incoming || !incomingTransition || player.current?.isPlaying()) return;
    const span = Math.max(incomingTransition.transitionAfterFrames, incomingTransition.overlayAfterFrames);
    player.current?.seekTo(incoming.start + Math.floor(span / 2));
  }, [transitionDraft, incoming, incomingTransition, player]);

  const introFrames = getIntroFrames(inputProps.playlist.intro, segments[0]?.durationFrames ?? 0, fps);
  const onIntro = activeView === 'intro' && position < introFrames;
  const playingSegmentIndex = onIntro ? -1 : segments.findIndex(segment => position < segment.next);
  const previousSegment = segments[playingSegmentIndex - 1];
  const nextSegment = segments[playingSegmentIndex + 1];
  const selectionFromPlayhead = useRef<{ songIndex: number; clipIndex: number } | null>(null);
  const timelineRef = useRef({ segments, activeIdx, activeClipIdx, activeView, rackFilter, songs: playlist.songs, introFrames, selectedStart: chosen?.start });
  timelineRef.current = { segments, activeIdx, activeClipIdx, activeView, rackFilter, songs: playlist.songs, introFrames, selectedStart: chosen?.start };

  const followFrame = useCallback((frame: number) => {
    const timeline = timelineRef.current;
    if (timeline.activeView === 'intro' && frame < timeline.introFrames) return;
    const segment = timeline.segments.find(item => frame < item.next);
    if (!segment) return;
    const { songIndex, clipIndex } = segment;
    const pending = selectionFromPlayhead.current;
    if (pending?.songIndex === songIndex && pending.clipIndex === clipIndex) return;
    if (timeline.activeView === 'song' && timeline.activeIdx === songIndex && timeline.activeClipIdx === clipIndex) return;
    selectionFromPlayhead.current = { songIndex, clipIndex };
    const song = timeline.songs[songIndex];
    if (timeline.rackFilter === 'missing' && (song?.has_file || song?.has_normalized)) {
      setRackFilter('all');
    }
    selectSong(songIndex, clipIndex);
  }, [selectSong, setRackFilter]);

  const seekSequence = (frame: number) => {
    player.current?.seekTo(frame);
    followFrame(frame);
  };

  const seekRelative = (delta: number) => {
    const instance = player.current;
    if (instance) seekSequence(Math.max(0, Math.min(frames - 1, instance.getCurrentFrame() + delta)));
  };
  const seekPrevious = () => { if (previousSegment) seekSequence(previousSegment.start); };
  const seekNext = () => { if (nextSegment) seekSequence(onIntro ? introFrames : nextSegment.start); };

  useShortcutActions(!full || !frames ? {} : {
    play: () => player.current?.toggle(),
    back: () => seekRelative(-Math.round(fps / 2)),
    forward: () => seekRelative(Math.round(fps / 2)),
    backFast: () => seekRelative(-2 * fps),
    forwardFast: () => seekRelative(2 * fps),
    frameBack: () => seekRelative(-1),
    frameNext: () => seekRelative(1),
    clipBack: previousSegment ? seekPrevious : undefined,
    clipNext: nextSegment ? seekNext : undefined,
    jumpIn: chosen ? () => seekSequence(chosen.start) : undefined,
    jumpOut: chosen ? () => seekSequence(chosen.next - 1) : undefined,
    loop: () => setSequenceLoop(value => !value),
    zoom: activeView === 'song' && chosen ? () => setClipZoom(value => !value) : undefined,
  });

  useLayoutEffect(() => {
    if (!full) return;
    const pending = selectionFromPlayhead.current;
    selectionFromPlayhead.current = null;
    if (activeView === 'song' && pending?.songIndex === activeIdx && pending.clipIndex === activeClipIdx) return;
    player.current?.seekTo(activeView === 'intro' ? 0 : timelineRef.current.selectedStart ?? 0);
  }, [full, activeIdx, activeClipIdx, activeView, player]);
  useEffect(() => {
    const instance = player.current;
    if (!instance || !onPlaybackChange) return;
    const play = () => onPlaybackChange(true);
    const pause = () => onPlaybackChange(false);
    onPlaybackChange(instance.isPlaying());
    instance.addEventListener('play', play);
    instance.addEventListener('pause', pause);
    instance.addEventListener('ended', pause);
    return () => {
      instance.removeEventListener('play', play);
      instance.removeEventListener('pause', pause);
      instance.removeEventListener('ended', pause);
    };
  }, [player, onPlaybackChange, activeIdx, activeClipIdx, activeSong?.has_file, activeSong?.has_normalized, activeSong?.has_audio]);

  const sourceStart = parseSec(activeClip?.start);
  useEffect(() => {
    const instance = player.current;
    if (!instance || !onSourceTimeChange) return;
    const sync = () => onSourceTimeChange(sourceStart + instance.getCurrentFrame() / fps);
    sync();
    instance.addEventListener('timeupdate', sync);
    instance.addEventListener('seeked', sync);
    return () => {
      instance.removeEventListener('timeupdate', sync);
      instance.removeEventListener('seeked', sync);
    };
  }, [player, onSourceTimeChange, sourceStart, fps, activeIdx, activeClipIdx,
    activeSong?.has_file, activeSong?.has_normalized, activeSong?.has_audio]);

  useEffect(() => {
    const instance = player.current;
    if (!full || !instance) return;
    const sync = () => {
      const frame = instance.getCurrentFrame();
      setPosition(frame);
      if (instance.isPlaying()) followFrame(frame);
    };
    const play = () => setPlaying(true);
    const pause = () => setPlaying(false);
    sync();
    instance.addEventListener('frameupdate', sync);
    instance.addEventListener('seeked', sync);
    instance.addEventListener('play', play);
    instance.addEventListener('pause', pause);
    instance.addEventListener('ended', pause);
    return () => {
      instance.removeEventListener('frameupdate', sync);
      instance.removeEventListener('seeked', sync);
      instance.removeEventListener('play', play);
      instance.removeEventListener('pause', pause);
      instance.removeEventListener('ended', pause);
    };
  }, [followFrame, full, player]);

  useLayoutEffect(() => {
    if (!previewRequest || !player.current) return;
    const frame = Math.min(Math.max(0, frames - 1), previewRequest.frame);
    player.current.pause();
    player.current.seekTo(frame);
    setPosition(frame);
    onPreviewApplied?.();
  }, [frames, onPreviewApplied, player, previewRequest]);

  const width = playlist.resolution?.width || 1920;
  const height = playlist.resolution?.height || 1080;

  const initialFrame = !full && initialSourceSec !== undefined
    ? Math.max(0, Math.min(Math.max(1, frames) - 1, Math.round((initialSourceSec - sourceStart) * fps)))
    : 0;
  const mixCallback = full ? setMix : onMix;
  const playerInputProps = useMemo(
    () => ({ ...inputProps, onMix: mixCallback }),
    [inputProps, mixCallback],
  );
  const canPreview = full || Boolean(activeClip?.overlays?.length) || (isPublicDemo && activeSong?.cover_url) ||
    activeSong?.has_file || activeSong?.has_normalized || activeSong?.has_audio || activeSong?.has_cover || Boolean(activeSong?.cover_url);
  const preview = canPreview ? (
    <Player
      ref={player}
      key={full ? 'full' : `${activeIdx}-${activeClipIdx}`}
      component={SequenceMix}
      inputProps={playerInputProps}
      durationInFrames={Math.max(1, frames)}
      initialFrame={initialFrame}
      autoPlay={initiallyPlaying}
      compositionWidth={width}
      compositionHeight={height}
      fps={fps}
      controls={!full && !transportRef}
      clickToPlay={!full && !transportRef}
      spaceKeyToPlayOrPause={!full && !transportRef}
      loop={full ? sequenceLoop : Boolean(transportRef && trimLoopPlaying)}
      style={{ width: full || transportRef ? `min(100%, calc(100cqh * ${width / height}))` : '100%', aspectRatio: width / height }}
    />
  ) : <span>添加本地素材后可预览效果。</span>;

  if (!full) return transportRef ? preview : <Bay title="FX Preview">{preview}</Bay>;

  return (
    <div className="deck-body full-edit">
      <div className="sequence-monitor">
        <div className="monitor-module-header">
          <h2 className="print-legend">Monitor</h2>
        </div>
        <MonitorScreen
          currentTime={fmtSec(position / fps)}
          duration={fmtSec(frames / fps)}
          label={activeView === 'song' && chosen ? `SEQUENCE · Clip ${selectedSegmentIndex + 1}/${segments.length}` : 'SEQUENCE'}
          aspectRatio={width / height}
          meter={<MixMeterStrip mix={mix} />}
          onTogglePlayback={() => player.current?.toggle()}
        >
          {preview}
        </MonitorScreen>
        <div className="scrubber-box sequence-transport" role="group" aria-label="Sequence playback">
          <SequenceTape
            segments={segments}
            fps={fps}
            frames={frames}
            position={position}
            selectedIndex={activeView === 'song' ? selectedSegmentIndex : -1}
            zoomed={clipZoom}
            onSeek={seekSequence}
          />
          <div className="transport-row">
            <div className="transport-btns">
              <IconKey
                icon={playing ? 'pause' : 'play'}
                label={playing ? 'Pause' : 'Play'}
                data-testid="transport-play"
                onClick={event => player.current?.toggle(event)}
              />
              <IconKey
                icon="repeat"
                data-testid="transport-loop"
                label="Loop sequence"
                active={sequenceLoop}
                aria-pressed={sequenceLoop}
                onClick={() => setSequenceLoop(!sequenceLoop)}
              />
              <IconKey
                icon="jump-in"
                label="Previous clip"
                disabled={!previousSegment}
                onClick={seekPrevious}
              />
              <IconKey
                icon="jump-out"
                label="Next clip"
                disabled={!nextSegment}
                onClick={seekNext}
              />
              <MonitorFullscreenKey target=".sequence-monitor" />
              {activeView === 'song' && chosen && (
                <IconKey
                  icon={clipZoom ? 'zoom-out' : 'zoom-in'}
                  label="Clip Zoom"
                  aria-pressed={clipZoom}
                  onClick={() => setClipZoom(!clipZoom)}
                />
              )}
            </div>
          </div>
        </div>
        {activeView === 'song' && chosen && (
          <ReasonPanel
            bilingual={false}
            clipTime={Math.max(0, (position - chosen.start) / fps)}
            onStamp={index => {
              const current = player.current?.getCurrentFrame() ?? chosen.start;
              const clipFrame = Math.max(0, Math.min(chosen.durationFrames - 1, current - chosen.start));
              setClipReasonTiming(index, Math.round(clipFrame / fps * 10) / 10);
            }}
          />
        )}
      </div>
      <div className="full-inspector">
        <ColumnDivider side="sequence" />
        <div className="song-inspector">
          {activeView === 'intro' ? <IntroGlobalView embedded onPreview={frame => player.current?.seekTo(frame)} /> : (
            <StageFxView embedded compact draft={draft} onDraftChange={stagePreset?.onDraftChange}
              onSequencePreview={frame => {
                player.current?.pause();
                player.current?.seekTo(frame);
              }} fxDraft={fxDraft} onFxDraftChange={onFxDraftChange}>
            {chosen && (
              <Bay
                title={`CLIP ${activeClipIdx + 1} / ${activeClips.length}`}
                className="sequence-clip"
              >
                <strong>{chosen.song.title}</strong>
                {activeClips.length > 1 && (
                  <select
                    className="te-select"
                    aria-label="Selected clip"
                    value={activeClipIdx}
                    onChange={event => switchTrimClip(Number(event.target.value))}
                  >
                    {activeClips.map((clip, index) => (
                      <option key={index} value={index}>Clip {index + 1} · {clip.start}–{clip.end}</option>
                    ))}
                  </select>
                )}
                <dl className="sequence-clip-times">
                  <div><dt>Sequence</dt><dd>{fmtSec(chosen.start / fps)}–{fmtSec((chosen.start + chosen.durationFrames) / fps)}</dd></div>
                  <div><dt>Source</dt><dd>{chosen.clip.start}–{chosen.clip.end}</dd></div>
                </dl>
              </Bay>
            )}
            </StageFxView>
          )}
        </div>
      </div>
    </div>
  );
}
