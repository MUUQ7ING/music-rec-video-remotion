import React from 'react';
import { Img, interpolate } from 'remotion';
import type { LyricLine, SongItem } from '../types';
import type { HudStyleConfig } from '../utils/hudStyle';
import { visualWidth } from '../utils/time';
import { AudioSpectrum } from './AudioSpectrum';

export interface HudBarProps {
  hud: HudStyleConfig;
  song: SongItem;
  coverUrl: string;
  mediaAudioUrl: string;
  startSec: number;
  visualEffect?: string;
  activeLyric: LyricLine | null;
  progressPct: number;
  uiOpacity: number;
  barTranslateY: number;
  uiBlurFilter?: string;
  uiElapsed: number;
  uiDuration: number;
  fps: number;
}

export const HudBar: React.FC<HudBarProps> = ({
  hud,
  song,
  coverUrl,
  mediaAudioUrl,
  startSec,
  visualEffect,
  activeLyric,
  progressPct,
  uiOpacity,
  barTranslateY,
  uiBlurFilter,
  uiElapsed,
  uiDuration,
  fps,
}) => {
  if (!hud.showBottomBar) {
    return null;
  }

  const SERIF_FONT = hud.fontFamily;
  const backdropFilter =
    hud.barBlurPx > 0 ? `blur(${hud.barBlurPx}px) saturate(${hud.barSaturatePct}%)` : undefined;
  const showLyrics = Boolean(hud.showLyrics && activeLyric && visualEffect !== 'lyric_stage');

  if (hud.layout === 'wide_bar') {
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

    return (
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
          backdropFilter,
          WebkitBackdropFilter: backdropFilter,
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

        {showLyrics && activeLyric ? (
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
    );
  }

  if (hud.layout === 'compact_float') {
    return (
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
            backdropFilter,
            WebkitBackdropFilter: backdropFilter,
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

        {showLyrics && activeLyric ? (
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
    );
  }

  if (hud.layout === 'minimal_center') {
    return (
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
        {showLyrics && activeLyric ? (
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
            backdropFilter,
            WebkitBackdropFilter: backdropFilter,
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
    );
  }

  return null;
};
