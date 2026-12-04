import React, { useEffect, useMemo, useState } from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  continueRender,
  delayRender,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { HudStyleParams, IntroConfig, LyricsFile, SongClip, SongItem } from '../types';
import {
  computeReasonTimeline,
  pad2,
  parseTime,
  resolveAssetUrl,
  visualWidth,
} from '../utils/time';
import { AudioSpectrum } from './AudioSpectrum';
import { BackgroundBlur, IntroCard, PagedCopy } from './IntroCard';
import { MediaLayers, WakeOverlay, WarningOverlay, computeWakeEnvelope, isActiveSpan, spanFade, type WakeStyle } from './SegmentOverlays';
import { getIntroFrames, type TimedOverlay, type TimedOutro, type TimedWarning } from '../utils/segments';
import { LyricGlowTransition, lyricGlowEnvelope } from './LyricGlowTransition';
import { VisualEffects } from './VisualEffects';
import { resolveHudStyle, type HudStyleConfig } from '../utils/hudStyle';

interface SongSegmentProps {
  song: SongItem;
  index: number;
  clipOverride?: SongClip;
  intro?: IntroConfig;
  overlays?: TimedOverlay[];
  outro?: TimedOutro;
  warning?: TimedWarning;
  wakeStyle?: WakeStyle;
  lyricGlowFrames?: number;
  playlistHud?: HudStyleParams | null;
  audioInFrames?: number;
  audioOutFrames?: number;
  mediaBaseUrl?: string;
  meterMix?: boolean;
  hudOverrides?: Partial<HudStyleConfig>;
}

export const SongSegment: React.FC<SongSegmentProps> = ({
  song,
  index,
  clipOverride,
  intro,
  overlays = [],
  outro,
  warning,
  wakeStyle,
  lyricGlowFrames = 0,
  playlistHud,
  audioInFrames = 24,
  audioOutFrames = 48,
  mediaBaseUrl,
  meterMix,
  hudOverrides,
}) => {
  const hud = resolveHudStyle(song, playlistHud, hudOverrides);
  const SERIF_FONT = hud.fontFamily;
  const frame = useCurrentFrame();
  const { fps, height, durationInFrames } = useVideoConfig();
  const reasonLineHeight = hud.reasonFontSize * 1.4;
  const reasonBoxHeight = hud.reasonHeightPct > 0
    ? Math.max(reasonLineHeight, height * hud.reasonHeightPct / 100)
    : undefined;

  const [lyrics, setLyrics] = useState<LyricsFile | null>(null);
  const lyricsUrl = useMemo(
    () =>
      song.lyrics_enabled !== false && song.lyrics_path
        ? resolveAssetUrl(song.lyrics_path, mediaBaseUrl)
        : '',
    [song.lyrics_enabled, song.lyrics_path, mediaBaseUrl],
  );

  useEffect(() => {
    if (!lyricsUrl) {
      setLyrics(null);
      return;
    }
    const handle = delayRender(`Loading lyrics for ${song.title}`);
    let cancelled = false;
    fetch(lyricsUrl)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: LyricsFile | null) => {
        if (!cancelled) {
          setLyrics(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLyrics(null);
        }
      })
      .finally(() => {
        continueRender(handle);
      });
    return () => {
      cancelled = true;
    };
  }, [lyricsUrl, song.title]);

  const activeStart = clipOverride ? clipOverride.start : song.start;
  const activeReason =
    clipOverride && clipOverride.reason && clipOverride.reason.trim()
      ? clipOverride.reason
      : song.reason;
  const activeReasonMode =
    clipOverride && clipOverride.reason && clipOverride.reason.trim()
      ? clipOverride.reason_mode ?? song.reason_mode
      : song.reason_mode;
  const activeReasonTimings =
    clipOverride && clipOverride.reason && clipOverride.reason.trim()
      ? clipOverride.reason_timings ?? song.reason_timings
      : song.reason_timings;
  const startSec = parseTime(activeStart);
  const startFrom = Math.max(0, Math.round(startSec * fps));

  const visualEffect = clipOverride?.visual_effect ?? song.visual_effect;
  const visualModifiers = clipOverride?.visual_modifiers ?? song.visual_modifiers;
  const videoPath = song.normalized_path || song.file_path;
  const videoUrl = resolveAssetUrl(videoPath, mediaBaseUrl);
  const audioUrl = resolveAssetUrl(song.audio_path, mediaBaseUrl);
  const mediaAudioUrl = videoUrl || audioUrl;
  const coverUrl = resolveAssetUrl(song.cover_path, mediaBaseUrl) || song.cover_url || '';

  const introFrames = getIntroFrames(intro, durationInFrames, fps);
  const uiStartFrame = Math.max(0, introFrames - Math.round(0.25 * fps));
  const lyricGlowOpacity = lyricGlowEnvelope(frame, lyricGlowFrames, fps);
  const outroFadeFrames = Math.round(0.6 * fps);
  const outroOpacity = outro ? spanFade(outro, frame, outroFadeFrames) : 0;
  const outroHudHide = outro
    ? interpolate(frame, [outro.from, outro.from + Math.max(1, outroFadeFrames)], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0;
  const blurFadeFrames = Math.round(0.25 * fps);
  const blurEnvelope = (effect: TimedOverlay) => {
    const touchesStart = effect.from <= 2;
    const touchesEnd = effect.to >= durationInFrames - 2;
    if (frame < (touchesStart ? 0 : effect.from) || frame >= (touchesEnd ? durationInFrames : effect.to)) {
      return 0;
    }
    const fade = Math.min(blurFadeFrames, Math.floor((effect.to - effect.from - 1) / 3));
    const enter = touchesStart || !fade ? 1 : Math.min(1, (frame - effect.from) / fade);
    const exit = touchesEnd || !fade ? 1 : Math.min(1, (effect.to - 1 - frame) / fade);
    return Math.max(0, Math.min(1, enter, exit));
  };
  const blurOverlayFade = overlays.reduce((fade, effect) =>
    effect.layer.kind === 'blur'
      ? Math.max(fade, blurEnvelope(effect))
      : fade,
  0);
  const blurTextFade = overlays.reduce((fade, effect) =>
    effect.layer.kind === 'blur' && effect.layer.text?.trim()
      ? Math.max(fade, blurEnvelope(effect))
      : fade,
  0);
  const wake = computeWakeEnvelope(wakeStyle, frame, fps);
  const blurStrength = overlays.reduce((strength, effect) =>
    effect.layer.kind === 'blur'
      ? Math.max(strength, (effect.layer.blur ?? 32) * blurEnvelope(effect))
      : strength,
  Math.max(32 * outroOpacity, wake.blur));
  const uiElapsed = Math.max(0, frame - uiStartFrame);
  const uiDuration = Math.max(1, durationInFrames - uiStartFrame - 1);

  const fadeFrames = Math.round(0.35 * fps);
  const rawOpacity = interpolate(frame, [uiStartFrame, uiStartFrame + fadeFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const uiOpacity = hud.textMotion === 'none' ? 1 : rawOpacity;
  const barTranslateY =
    hud.textMotion === 'slide_up'
      ? interpolate(frame, [uiStartFrame, uiStartFrame + fadeFrames], [18, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0;
  const uiBlurPx =
    hud.textMotion === 'blur_in'
      ? interpolate(frame, [uiStartFrame, uiStartFrame + fadeFrames], [10, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0;
  const uiBlurFilter = uiBlurPx > 0.05 ? `blur(${uiBlurPx.toFixed(2)}px)` : undefined;

  const displayNum = song.display_index ?? index + 1;
  const indexText = `#${pad2(displayNum)}`;
  const progressPct = Math.min(100, Math.max(0, (uiElapsed / uiDuration) * 100));

  const reasonSlices = useMemo(
    () =>
      computeReasonTimeline(
        activeReason,
        activeReasonMode,
        activeReasonTimings,
        uiDuration,
        fps,
      ),
    [activeReason, activeReasonMode, activeReasonTimings, uiDuration, fps],
  );

  let currentReasonText = '';
  let reasonOpacity = uiOpacity;
  let reasonTranslateY = 0;
  let reasonBlurPx = uiBlurPx;
  if (reasonSlices.length === 1) {
    currentReasonText = reasonSlices[0].text;
  } else if (reasonSlices.length > 1) {
    let activeSlice = reasonSlices[reasonSlices.length - 1];
    for (let i = 0; i < reasonSlices.length; i++) {
      if (uiElapsed < reasonSlices[i].startFrame + reasonSlices[i].lengthFrames) {
        activeSlice = reasonSlices[i];
        break;
      }
    }
    if (uiElapsed >= activeSlice.startFrame) {
      currentReasonText = activeSlice.text;
      const localF = uiElapsed - activeSlice.startFrame;
      const inF = Math.min(Math.round(0.4 * fps), Math.floor(activeSlice.lengthFrames / 3));
      const outF = Math.min(Math.round(0.35 * fps), Math.floor(activeSlice.lengthFrames / 3));
      const isLastSlice = activeSlice === reasonSlices[reasonSlices.length - 1];
      const localAlpha =
        hud.textMotion === 'none'
          ? 1
          : isLastSlice
            ? interpolate(localF, [0, inF], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
            : interpolate(
                localF,
                [0, inF, activeSlice.lengthFrames - outF, activeSlice.lengthFrames],
                [0, 1, 1, 0],
                { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
              );
      reasonOpacity = uiOpacity * localAlpha;
      reasonTranslateY =
        hud.textMotion === 'slide_up'
          ? interpolate(localF, [0, inF], [10, 0], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            })
          : 0;
      reasonBlurPx =
        hud.textMotion === 'blur_in'
          ? interpolate(localF, [0, inF], [10, 0], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            })
          : 0;
    } else {
      reasonOpacity = 0;
    }
  }
  const reasonBlurFilter = reasonBlurPx > 0.05 ? `blur(${reasonBlurPx.toFixed(2)}px)` : undefined;

  // Title marquee when title is long
  const isLongTitle = visualWidth(song.title) > 34;
  const titleContainerW = 880;
  const estimatedTitleW = visualWidth(song.title) * 23;
  const overflowPx = Math.max(0, estimatedTitleW - titleContainerW + 40);
  const marqueeOffset =
    isLongTitle && overflowPx > 0
      ? interpolate(
          uiElapsed,
          [Math.round(1.8 * fps), Math.max(Math.round(2.5 * fps), uiDuration - Math.round(1.8 * fps))],
          [0, -overflowPx],
          { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
        )
      : 0;

  // Active lyric lookup
  const currentMediaSec = startSec + frame / fps - (song.lyrics_offset ?? 0);
  const lyricIndex = useMemo(() => {
    if (!lyrics?.lines?.length) return -1;
    let current = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (lyrics.lines[i].time <= currentMediaSec) {
        current = i;
      } else {
        break;
      }
    }
    return current;
  }, [lyrics, currentMediaSec]);
  const activeLyric = lyrics?.lines?.[lyricIndex] ?? null;

  // Constant-power (sin/cos) audio fade-in & fade-out for seamless crossfades
  const computeVolume = (f: number): number => {
    let gain = 1;
    if (audioInFrames > 0 && f < audioInFrames) {
      const t = Math.max(0, Math.min(1, f / audioInFrames));
      gain *= Math.sin((t * Math.PI) / 2);
    }
    const remaining = durationInFrames - 1 - f;
    if (audioOutFrames > 0 && remaining < audioOutFrames) {
      const t = Math.max(0, Math.min(1, remaining / audioOutFrames));
      gain *= Math.sin((t * Math.PI) / 2);
    }
    return gain;
  };

  return (
    <AbsoluteFill style={{ backgroundColor: '#000000', isolation: 'isolate', overflow: 'hidden' }}>
      {/* V1: Base MV Video (wrapped in optional cover/beat/glitch visual effect) */}
      <BackgroundBlur strength={frame >= introFrames ? blurStrength : 0} dim={Math.max(outroOpacity * 0.48, blurTextFade * 0.42, wake.dim)}>
        <AbsoluteFill style={wake.scale !== 1 ? { transform: `scale(${wake.scale.toFixed(4)})` } : undefined}>
        <VisualEffects
          effect={visualEffect}
          modifiers={visualModifiers}
          visualParams={clipOverride?.visual_params ?? song.visual_params}
          audioSrc={mediaAudioUrl}
          startSec={startSec}
          coverUrl={coverUrl}
          lyrics={lyrics}
          currentMediaSec={currentMediaSec}
          isCoverMode={song.media_source === 'netease_cover' || Boolean(!videoUrl && audioUrl)}
          hasVideo={Boolean(videoUrl) && song.media_source !== 'netease_cover'}
        >
          {videoUrl ? (
            <OffthreadVideo
              src={videoUrl}
              startFrom={startFrom}
              volume={computeVolume}
              useWebAudioApi={meterMix}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : coverUrl ? (
            <Img
              src={coverUrl}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : null}
        </VisualEffects>
        </AbsoluteFill>
      </BackgroundBlur>

      {/* Audio-only fallback when no MV video is present */}
      {!videoUrl && audioUrl ? (
        <Audio
          src={audioUrl}
          startFrom={startFrom}
          volume={computeVolume}
          useWebAudioApi={meterMix}
        />
      ) : null}

      {/* Optional Intro overlay over the continuously playing first song */}
      <MediaLayers overlays={overlays} frame={frame} mediaBaseUrl={mediaBaseUrl} />
      {introFrames > 0 && intro ? (
        <IntroCard
          intro={intro}
          introFrames={introFrames}
          mediaBaseUrl={mediaBaseUrl}
        />
      ) : null}

      <AbsoluteFill style={{ opacity: 1 - Math.max(outroHudHide, lyricGlowOpacity, blurOverlayFade), pointerEvents: 'none' }}>
        {hud.showIndex ? (
          <div
            data-hud-part="index"
            style={{
              position: 'absolute',
              left: 34,
              top: 30,
              fontFamily: hud.fontFamily,
              fontSize: hud.indexFontSize,
              fontWeight: 600,
              lineHeight: 1.05,
              color: hud.indexColor,
              letterSpacing: '0.02em',
              textShadow: hud.indexShadow,
              opacity: uiOpacity,
              filter: uiBlurFilter,
            }}
          >
            {indexText}
          </div>
        ) : null}

        {hud.showReason && currentReasonText ? (
          <div
            data-hud-part="reason"
            style={{
              position: 'absolute',
              top: 38,
              ...(hud.reasonWidthPct > 0 || hud.reasonAlign === 'left'
                ? { right: '1.875%', width: `${hud.reasonWidthPct || 62.5}%`, overflowWrap: 'anywhere' }
                : { right: 36, maxWidth: 1200 }),
              height: reasonBoxHeight,
              overflow: reasonBoxHeight === undefined ? undefined : 'hidden',
              fontFamily: hud.fontFamily,
              fontSize: hud.reasonFontSize,
              fontWeight: 600,
              lineHeight: 1.4,
              color: hud.reasonColor,
              textAlign: hud.reasonAlign,
              whiteSpace: 'pre-wrap',
              letterSpacing: '0.02em',
              textShadow: hud.reasonShadow,
              opacity: reasonOpacity,
              transform: `translateY(${reasonTranslateY}px)`,
              filter: reasonBlurFilter,
            }}
          >
            {reasonBoxHeight === undefined ? currentReasonText : (
              <div style={{
                display: '-webkit-box',
                WebkitBoxOrient: 'vertical',
                WebkitLineClamp: Math.floor(reasonBoxHeight / reasonLineHeight),
                overflow: 'hidden',
              }}>
                {currentReasonText}
              </div>
            )}
          </div>
        ) : null}

        {hud.showBottomBar && hud.layout === 'wide_bar' ? (
          <div
            data-hud-part="card"
            data-hud-layout="wide_bar"
            data-hud-preset={hud.cardPreset}
            style={{
              position: 'absolute',
              left: 28,
              bottom: hud.barMarginBottom,
              width: 1864,
              height: 186,
              borderRadius: hud.barRadius,
              overflow: 'hidden',
              backgroundColor: hud.barBackground,
              backdropFilter:
                hud.barBlurPx > 0 ? `blur(${hud.barBlurPx}px) saturate(${hud.barSaturatePct}%)` : undefined,
              WebkitBackdropFilter:
                hud.barBlurPx > 0 ? `blur(${hud.barBlurPx}px) saturate(${hud.barSaturatePct}%)` : undefined,
              border: `1px solid ${hud.barBorderColor}`,
              boxShadow: hud.barShadow,
              opacity: uiOpacity,
              transform: `translateY(${barTranslateY}px)`,
              filter: uiBlurFilter,
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: 186,
                height: 186,
                backgroundColor: '#18181b',
                overflow: 'hidden',
              }}
            >
              {coverUrl ? (
                <Img
                  src={coverUrl}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : null}
              {hud.showSpectrum && mediaAudioUrl ? (
                <div style={{ position: 'absolute', left: 0, bottom: 0, width: 186, height: 68 }}>
                  <AudioSpectrum audioSrc={mediaAudioUrl} startSec={startSec} width={186} height={68} />
                </div>
              ) : null}
            </div>

            <div
              style={{
                position: 'absolute',
                left: 214,
                top: 22,
                width: titleContainerW,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div
                style={{
                  width: titleContainerW,
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                  paddingBottom: 6,
                  maskImage:
                    isLongTitle && overflowPx > 0
                      ? 'linear-gradient(to right, black 0%, black 93%, transparent 100%)'
                      : undefined,
                  WebkitMaskImage:
                    isLongTitle && overflowPx > 0
                      ? 'linear-gradient(to right, black 0%, black 93%, transparent 100%)'
                      : undefined,
                }}
              >
                <div
                  style={{
                    display: 'inline-block',
                    fontFamily: SERIF_FONT,
                    fontSize: hud.titleFontSize,
                    fontWeight: 600,
                    lineHeight: 1.2,
                    color: hud.barTextColor,
                    letterSpacing: '0.015em',
                    textShadow: hud.barTextShadow,
                    transform: `translateX(${marqueeOffset}px)`,
                  }}
                >
                  {song.title}
                </div>
              </div>

              {hud.showAlbum && song.album ? (
                <div
                  style={{
                    fontFamily: SERIF_FONT,
                    fontSize: 26,
                    fontWeight: 500,
                    lineHeight: 1.25,
                    color: hud.barSecondaryColor,
                    letterSpacing: '0.02em',
                    textShadow: hud.barTextShadow,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    paddingBottom: 6,
                  }}
                >
                  {song.album}
                </div>
              ) : null}

              <div
                style={{
                  fontFamily: SERIF_FONT,
                  fontSize: 24,
                  fontWeight: 500,
                  lineHeight: 1.25,
                  color: hud.barTertiaryColor,
                  letterSpacing: '0.025em',
                  textShadow: hud.barTextShadow,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  paddingBottom: 6,
                }}
              >
                {song.artist}
              </div>
            </div>

            {hud.showLyrics && activeLyric && visualEffect !== 'lyric_stage' ? (
              <div
                style={{
                  position: 'absolute',
                  right: 28,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  maxWidth: 740,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-end',
                  gap: 6,
                }}
              >
                <div
                  style={{
                    fontFamily: SERIF_FONT,
                    fontSize: Math.round(34 * hud.lyricScale),
                    fontWeight: 500,
                    lineHeight: 1.25,
                    color: hud.barTextColor,
                    textAlign: 'right',
                    textShadow: hud.barTextShadow,
                  }}
                >
                  {activeLyric.orig}
                </div>
                {activeLyric.trans ? (
                  <div
                    style={{
                      fontFamily: SERIF_FONT,
                      fontSize: Math.round(27 * hud.lyricScale),
                      fontWeight: 400,
                      lineHeight: 1.25,
                      color: hud.barSecondaryColor,
                      textAlign: 'right',
                      textShadow: hud.barTextShadow,
                    }}
                  >
                    {activeLyric.trans}
                  </div>
                ) : null}
              </div>
            ) : null}

            {hud.showProgressBar ? (
              <div
                style={{
                  position: 'absolute',
                  left: 186,
                  right: 0,
                  bottom: 0,
                  height: 4,
                  backgroundColor: hud.progressTrackColor,
                }}
              >
                <div
                  style={{
                    width: `${progressPct}%`,
                    height: '100%',
                    backgroundColor: hud.progressFillColor,
                    boxShadow: '0 0 8px rgba(255, 255, 255, 0.55)',
                  }}
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {hud.showBottomBar && hud.layout === 'compact_float' ? (
          <>
            <div
              data-hud-part="card"
              data-hud-layout="compact_float"
              data-hud-preset={hud.cardPreset}
              style={{
                position: 'absolute',
                left: 34,
                bottom: hud.barMarginBottom,
                width: 780,
                height: 156,
                borderRadius: hud.barRadius,
                overflow: 'hidden',
                backgroundColor: hud.barBackground,
                backdropFilter:
                  hud.barBlurPx > 0 ? `blur(${hud.barBlurPx}px) saturate(${hud.barSaturatePct}%)` : undefined,
                WebkitBackdropFilter:
                  hud.barBlurPx > 0 ? `blur(${hud.barBlurPx}px) saturate(${hud.barSaturatePct}%)` : undefined,
                border: `1px solid ${hud.barBorderColor}`,
                boxShadow: hud.barShadow,
                opacity: uiOpacity,
                transform: `translateY(${barTranslateY}px)`,
                filter: uiBlurFilter,
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: 156,
                  height: 156,
                  backgroundColor: '#18181b',
                  overflow: 'hidden',
                }}
              >
                {coverUrl ? (
                  <Img
                    src={coverUrl}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : null}
                {hud.showSpectrum && mediaAudioUrl ? (
                  <div style={{ position: 'absolute', left: 0, bottom: 0, width: 156, height: 56 }}>
                    <AudioSpectrum audioSrc={mediaAudioUrl} startSec={startSec} width={156} height={56} barCount={20} />
                  </div>
                ) : null}
              </div>

              <div
                style={{
                  position: 'absolute',
                  left: 178,
                  right: 24,
                  top: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div
                  style={{
                    fontFamily: SERIF_FONT,
                    fontSize: Math.min(48, Math.round(hud.titleFontSize * 0.9)),
                    fontWeight: 600,
                    lineHeight: 1.2,
                    color: hud.barTextColor,
                    letterSpacing: '0.015em',
                    textShadow: hud.barTextShadow,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {song.title}
                </div>
                {hud.showAlbum && song.album ? (
                  <div
                    style={{
                      fontFamily: SERIF_FONT,
                      fontSize: 22,
                      fontWeight: 500,
                      lineHeight: 1.25,
                      color: hud.barSecondaryColor,
                      textShadow: hud.barTextShadow,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {song.album}
                  </div>
                ) : null}
                <div
                  style={{
                    fontFamily: SERIF_FONT,
                    fontSize: 21,
                    fontWeight: 500,
                    lineHeight: 1.25,
                    color: hud.barTertiaryColor,
                    textShadow: hud.barTextShadow,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {song.artist}
                </div>
              </div>

              {hud.showProgressBar ? (
                <div
                  style={{
                    position: 'absolute',
                    left: 156,
                    right: 0,
                    bottom: 0,
                    height: 4,
                    backgroundColor: hud.progressTrackColor,
                  }}
                >
                  <div
                    style={{
                      width: `${progressPct}%`,
                      height: '100%',
                      backgroundColor: hud.progressFillColor,
                      boxShadow: '0 0 8px rgba(255, 255, 255, 0.55)',
                    }}
                  />
                </div>
              ) : null}
            </div>

            {hud.showLyrics && activeLyric && visualEffect !== 'lyric_stage' ? (
              <div
                style={{
                  position: 'absolute',
                  right: 36,
                  bottom: hud.barMarginBottom + 18,
                  maxWidth: 960,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-end',
                  gap: 6,
                  opacity: uiOpacity,
                  transform: `translateY(${barTranslateY}px)`,
                  filter: uiBlurFilter,
                }}
              >
                <div
                  style={{
                    fontFamily: SERIF_FONT,
                    fontSize: Math.round(36 * hud.lyricScale),
                    fontWeight: 500,
                    lineHeight: 1.25,
                    color: '#ffffff',
                    textAlign: 'right',
                    textShadow: hud.reasonShadow,
                  }}
                >
                  {activeLyric.orig}
                </div>
                {activeLyric.trans ? (
                  <div
                    style={{
                      fontFamily: SERIF_FONT,
                      fontSize: Math.round(28 * hud.lyricScale),
                      fontWeight: 400,
                      lineHeight: 1.25,
                      color: 'rgba(235, 240, 250, 0.9)',
                      textAlign: 'right',
                      textShadow: hud.reasonShadow,
                    }}
                  >
                    {activeLyric.trans}
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}

        {hud.showBottomBar && hud.layout === 'minimal_center' ? (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              bottom: hud.barMarginBottom,
              transform: `translate(-50%, ${barTranslateY}px)`,
              width: 1080,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 14,
              opacity: uiOpacity,
              filter: uiBlurFilter,
            }}
          >
            {hud.showLyrics && activeLyric && visualEffect !== 'lyric_stage' ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 4,
                  maxWidth: 1040,
                }}
              >
                <div
                  style={{
                    fontFamily: SERIF_FONT,
                    fontSize: Math.round(34 * hud.lyricScale),
                    fontWeight: 500,
                    lineHeight: 1.25,
                    color: '#ffffff',
                    textAlign: 'center',
                    textShadow: hud.reasonShadow,
                  }}
                >
                  {activeLyric.orig}
                </div>
                {activeLyric.trans ? (
                  <div
                    style={{
                      fontFamily: SERIF_FONT,
                      fontSize: Math.round(26 * hud.lyricScale),
                      fontWeight: 400,
                      lineHeight: 1.25,
                      color: 'rgba(235, 240, 250, 0.88)',
                      textAlign: 'center',
                      textShadow: hud.reasonShadow,
                    }}
                  >
                    {activeLyric.trans}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div
              data-hud-part="card"
              data-hud-layout="minimal_center"
              data-hud-preset={hud.cardPreset}
              style={{
                position: 'relative',
                width: 960,
                minHeight: 112,
                padding: '14px 24px 18px',
                boxSizing: 'border-box',
                borderRadius: hud.barRadius,
                overflow: 'hidden',
                backgroundColor: hud.barBackground,
                backdropFilter:
                  hud.barBlurPx > 0 ? `blur(${hud.barBlurPx}px) saturate(${hud.barSaturatePct}%)` : undefined,
                WebkitBackdropFilter:
                  hud.barBlurPx > 0 ? `blur(${hud.barBlurPx}px) saturate(${hud.barSaturatePct}%)` : undefined,
                border: `1px solid ${hud.barBorderColor}`,
                boxShadow: hud.barShadow,
                display: 'flex',
                alignItems: 'center',
                gap: 20,
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: 84,
                  height: 84,
                  flex: 'none',
                  borderRadius: Math.max(4, Math.round(hud.barRadius * 0.6)),
                  backgroundColor: '#18181b',
                  overflow: 'hidden',
                }}
              >
                {coverUrl ? (
                  <Img
                    src={coverUrl}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : null}
                {hud.showSpectrum && mediaAudioUrl ? (
                  <div style={{ position: 'absolute', left: 0, bottom: 0, width: 84, height: 34 }}>
                    <AudioSpectrum audioSrc={mediaAudioUrl} startSec={startSec} width={84} height={34} barCount={12} />
                  </div>
                ) : null}
              </div>

              <div
                style={{
                  flex: '1 1 auto',
                  minWidth: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 4,
                  paddingRight: 84,
                }}
              >
                <div
                  style={{
                    maxWidth: '100%',
                    fontFamily: SERIF_FONT,
                    fontSize: Math.min(48, Math.round(hud.titleFontSize * 0.88)),
                    fontWeight: 600,
                    lineHeight: 1.2,
                    color: hud.barTextColor,
                    textAlign: 'center',
                    textShadow: hud.barTextShadow,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {song.title}
                </div>
                <div
                  style={{
                    maxWidth: '100%',
                    fontFamily: SERIF_FONT,
                    fontSize: 22,
                    fontWeight: 500,
                    lineHeight: 1.25,
                    color: hud.barSecondaryColor,
                    textAlign: 'center',
                    textShadow: hud.barTextShadow,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {hud.showAlbum && song.album ? `${song.artist} · ${song.album}` : song.artist}
                </div>
              </div>

              {hud.showProgressBar ? (
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: 4,
                    backgroundColor: hud.progressTrackColor,
                  }}
                >
                  <div
                    style={{
                      width: `${progressPct}%`,
                      height: '100%',
                      backgroundColor: hud.progressFillColor,
                      boxShadow: '0 0 8px rgba(255, 255, 255, 0.55)',
                    }}
                  />
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </AbsoluteFill>
      {lyricGlowOpacity > 0 && <LyricGlowTransition frame={frame} frames={lyricGlowFrames} opacity={lyricGlowOpacity}
        sourceSec={currentMediaSec} lineIndex={lyricIndex} lines={lyrics?.lines} />}
      {warning && <WarningOverlay effect={warning} frame={frame} fps={fps} />}
      <WakeOverlay style={wakeStyle} frame={frame} fps={fps} />
      {overlays.map((effect, idx) =>
        effect.layer.kind === 'blur' && effect.layer.text?.trim() && isActiveSpan(effect, frame) ? (
          <PagedCopy
            key={`blur-copy-${idx}`}
            text={effect.layer.text}
            frame={frame - effect.from}
            frames={effect.to - effect.from}
            mode={effect.layer.text_mode === 'manual' ? 'manual' : 'auto'}
            timings={effect.layer.text_timings ?? undefined}
          />
        ) : null,
      )}
      {outro && isActiveSpan(outro, frame) && (
        <PagedCopy text={outro.outro.text} frame={frame - outro.from} frames={outro.to - outro.from} />
      )}
    </AbsoluteFill>
  );
};
