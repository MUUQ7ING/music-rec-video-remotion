import React, { useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import {
  TransitionSeries,
  type TransitionPresentation,
  linearTiming,
  springTiming,
} from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { flip } from '@remotion/transitions/flip';
import type { PlaylistVideoProps } from '../types';
import {
  cssBlurSlide,
  cssCrossZoom,
  cssCurtainSplit,
  cssDipToBlack,
  cssFlashWhite,
  cssWhipPan,
  cssZoomBlur,
} from '../utils/customTransitions';
import { expandPlaylistSegments } from '../utils/segments';
import { LightLeakOverlay } from './LightLeakOverlay';
import { PagedCopy } from './IntroCard';
import { SongSegment } from './SongSegment';

const BlackInterlude: React.FC<{ text?: string; fadeFrames: number; holdFrames: number }> = ({
  text,
  fadeFrames,
  holdFrames,
}) => {
  const frame = useCurrentFrame();
  const hasText = Boolean(text && text.trim());
  const localFrame = frame - fadeFrames;
  return (
    <AbsoluteFill data-testid="black-interlude" style={{ backgroundColor: '#000000' }}>
      {hasText && localFrame >= 0 && localFrame < holdFrames ? (
        <PagedCopy text={text!} frame={localFrame} frames={holdFrames} />
      ) : null}
    </AbsoluteFill>
  );
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolvePresentation(style: string): TransitionPresentation<any> {
  switch (style) {
    case 'whip_pan':
      return cssWhipPan();
    case 'curtain_split':
      return cssCurtainSplit();
    case 'blur_slide':
      return cssBlurSlide();
    case 'zoom_blur':
      return cssZoomBlur();
    case 'cross_zoom':
      return cssCrossZoom();
    case 'dip_to_black':
      return cssDipToBlack();
    case 'flash_white':
      return cssFlashWhite();
    case 'flip':
      return flip({ direction: 'from-right' });
    case 'cross_dissolve':
    default:
      return fade();
  }
}

function resolveTiming(style: string, durationInFrames: number) {
  const springStyles = new Set([
    'whip_pan',
    'curtain_split',
    'blur_slide',
    'flip',
  ]);
  if (springStyles.has(style)) {
    return springTiming({
      config: { damping: 200 },
      durationInFrames,
    });
  }
  return linearTiming({ durationInFrames });
}

export const PlaylistVideo: React.FC<PlaylistVideoProps> = ({
  playlist,
  mediaBaseUrl,
  meterMix,
}) => {
  const { fps } = useVideoConfig();
  const intro = playlist.intro;
  const hasIntro = Boolean(intro?.enabled && intro?.text?.trim());
  const segments = useMemo(
    () => expandPlaylistSegments(playlist, fps),
    [playlist, fps],
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#000000',
      }}
    >
      <TransitionSeries>
        {segments.map((seg, flatIdx) => (
          <React.Fragment
            key={`${seg.song.netease_id || seg.song.title}-${seg.songIndex}-${seg.clipIndex}`}
          >
            <TransitionSeries.Sequence durationInFrames={seg.durationFrames}>
              <SongSegment
                song={seg.song}
                index={seg.songIndex}
                clipOverride={seg.clip}
                intro={flatIdx === 0 && hasIntro ? intro : undefined}
                overlays={seg.overlays}
                outro={seg.outro}
                warning={seg.warning}
                wakeStyle={seg.wakeStyle}
                lyricGlowFrames={seg.lyricGlowFrames}
                playlistHud={playlist.hud_style}
                audioInFrames={seg.audioInFrames}
                audioOutFrames={seg.audioOutFrames}
                mediaBaseUrl={mediaBaseUrl}
                meterMix={meterMix}
              />
            </TransitionSeries.Sequence>
            {seg.blackAfterFrames > 0 ? (
              <>
                {seg.blackAfterFadeFrames > 0 ? (
                  <TransitionSeries.Transition
                    presentation={fade()}
                    timing={linearTiming({ durationInFrames: seg.blackAfterFadeFrames })}
                  />
                ) : null}
                <TransitionSeries.Sequence durationInFrames={seg.blackAfterFrames + seg.blackAfterFadeFrames * 2}>
                  <BlackInterlude
                    text={seg.blackAfterText}
                    fadeFrames={seg.blackAfterFadeFrames}
                    holdFrames={seg.blackAfterFrames}
                  />
                </TransitionSeries.Sequence>
                {seg.blackAfterFadeFrames > 0 ? (
                  <TransitionSeries.Transition
                    presentation={fade()}
                    timing={linearTiming({ durationInFrames: seg.blackAfterFadeFrames })}
                  />
                ) : null}
              </>
            ) : seg.transitionAfterFrames > 0 ? (
              <TransitionSeries.Transition
                presentation={resolvePresentation(seg.transitionAfterStyle)}
                timing={resolveTiming(
                  seg.transitionAfterStyle,
                  seg.transitionAfterFrames,
                )}
              />
            ) : seg.overlayAfterFrames > 0 ? (
              <TransitionSeries.Overlay durationInFrames={seg.overlayAfterFrames}>
                <LightLeakOverlay
                  seed={seg.overlayAfterStyle === 'light_leak_neon' ? 5 : 2}
                  hueShift={seg.overlayAfterStyle === 'light_leak_neon' ? 240 : 0}
                />
              </TransitionSeries.Overlay>
            ) : null}
          </React.Fragment>
        ))}
      </TransitionSeries>
    </AbsoluteFill>
  );
};
