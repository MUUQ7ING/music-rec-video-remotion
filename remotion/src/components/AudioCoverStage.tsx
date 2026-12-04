import React from 'react';
import {
  AbsoluteFill,
  Img,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { useWindowedAudioData, visualizeAudio } from '@remotion/media-utils';
import { defaultVisualParams, type ResolvedVisualParams } from '../utils/visualParams';
import { canDecodeAudioUrl } from '../utils/audioSources';
import { BackgroundParticles } from './BackgroundParticles';

interface AudioCoverStageProps {
  audioSrc?: string;
  startSec: number;
  coverUrl?: string;
  coverBrightness?: number;
  animateBeat?: boolean;
  float3d?: boolean;
  vinylSpin?: boolean;
  vinylSleeve?: boolean;
  hasVideo?: boolean;
  showParticles?: boolean;
  backdropOverlay?: React.ReactNode;
  params?: ResolvedVisualParams;
  children?: React.ReactNode;
}

interface StageRenderProps extends AudioCoverStageProps {
  bassEnergy: number;
  midEnergy: number;
  highEnergy: number;
}

const AudioCoverStageBase: React.FC<StageRenderProps> = ({
  coverUrl = '',
  coverBrightness = 0.52,
  animateBeat = false,
  float3d = false,
  vinylSpin = false,
  vinylSleeve = false,
  hasVideo = false,
  showParticles = true,
  backdropOverlay,
  params = defaultVisualParams,
  bassEnergy,
  midEnergy,
  highEnergy,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;

  const beat = animateBeat ? bassEnergy * params.beat_strength / 100 : 0;
  const bgScale = 1.1 + beat * 0.055;
  const bgBrightness = params.bg_brightness / 100 + beat * 0.12;
  const useMvBackdrop = Boolean(children) && hasVideo && Math.round(params.bg_source) === 2;

  const coverScale = params.cover_scale / 100 * (1 + beat * 0.1);
  const auraScale = animateBeat ? 1 + beat * 0.18 + midEnergy * 0.06 * params.beat_strength / 100 : 1;
  const auraOpacity = animateBeat ? Math.min(1, 0.28 + beat * 0.42) : 0.22;

  const floatFactor = params.float_intensity / 100;
  const floatY = float3d ? Math.sin(t * 1.1) * 10 * floatFactor : 0;
  const rotX = float3d ? Math.cos(t * 0.55) * 6 * floatFactor : 0;
  const rotY = float3d ? Math.sin(t * 0.7) * 9 * floatFactor : 0;
  const bgBlurPx = 36 * params.bg_blur / 100;
  const vinylDeg = t * 24 * params.vinyl_speed / 100;

  const coverSize = 605;
  const coverCenterX = width / 2 + width * params.cover_x / 100;
  const coverCenterY = 508 + height * params.cover_y / 100;

  const coverTransform = float3d
    ? `translate3d(-50%, calc(-50% + ${floatY.toFixed(2)}px), 0) perspective(1200px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${coverScale.toFixed(4)})`
    : `translate3d(-50%, -50%, 0) scale(${coverScale.toFixed(4)})`;

  return (
    <AbsoluteFill style={{ backgroundColor: '#07070a', overflow: 'hidden' }}>
      {children && !useMvBackdrop ? (
        <AbsoluteFill style={{ opacity: 0, pointerEvents: 'none' }}>
          {children}
        </AbsoluteFill>
      ) : null}

      {useMvBackdrop ? (
        <AbsoluteFill
          data-testid="audio-stage-mv-backdrop"
          style={{
            transform: `scale(${bgScale.toFixed(4)})`,
            filter: `blur(${bgBlurPx.toFixed(1)}px) brightness(${bgBrightness.toFixed(3)}) saturate(1.15)`,
            transformOrigin: 'center center',
            willChange: 'transform, filter',
          }}
        >
          {children}
        </AbsoluteFill>
      ) : coverUrl ? (
        <AbsoluteFill
          data-testid="audio-stage-cover-backdrop"
          style={{
            transform: `scale(${bgScale.toFixed(4)})`,
            filter: `blur(${bgBlurPx.toFixed(1)}px) brightness(${bgBrightness.toFixed(3)}) saturate(1.15)`,
            transformOrigin: 'center center',
            willChange: 'transform, filter',
          }}
        >
          <Img
            src={coverUrl}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </AbsoluteFill>
      ) : null}

      {coverBrightness < 1 ? (
        <AbsoluteFill
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(10, 12, 20, 0.12) 0%, rgba(5, 6, 10, 0.54) 68%, rgba(0, 0, 0, 0.76) 100%)',
            pointerEvents: 'none',
          }}
        />
      ) : null}

      {backdropOverlay}

      {showParticles ? (
        <BackgroundParticles
          midEnergy={midEnergy}
          highEnergy={highEnergy}
          density={params.particle_density / 100}
          speed={params.particle_speed / 100}
        />
      ) : null}

      {/* Layer 3: Radial Halo */}
      <div
        style={{
          position: 'absolute',
          left: coverCenterX,
          top: coverCenterY,
          width: coverSize + 190,
          height: coverSize + 190,
          borderRadius: '50%',
          transform: `translate3d(-50%, -50%, 0) scale(${auraScale.toFixed(4)})`,
          background:
            'radial-gradient(circle, rgba(255, 255, 255, 0.22) 0%, rgba(160, 200, 255, 0.14) 45%, rgba(0, 0, 0, 0) 72%)',
          opacity: auraOpacity,
          filter: 'blur(22px)',
          pointerEvents: 'none',
        }}
      />

      {coverUrl && vinylSleeve ? (
        <div
          data-testid="audio-stage-cover"
          data-vinyl-sleeve="true"
          data-vinyl-spinning={params.vinyl_speed > 0 ? 'true' : 'false'}
          style={{
            position: 'absolute',
            left: coverCenterX,
            top: coverCenterY,
            width: 800,
            height: 540,
            transform: coverTransform,
            filter: `brightness(${coverBrightness}) saturate(1.08)`,
            pointerEvents: 'none',
            willChange: 'transform',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 280,
              top: 12,
              width: 516,
              height: 516,
              borderRadius: '50%',
              overflow: 'hidden',
              background:
                'radial-gradient(circle, #141418 0%, #09090c 54%, #1d1d24 64%, #0b0b0e 76%, #1b1b22 88%, #08080a 100%)',
              boxShadow: `0 24px 68px rgba(0, 0, 0, 0.8), 0 0 ${Math.round(16 + beat * 32)}px rgba(255, 255, 255, ${(0.08 + beat * 0.18).toFixed(2)}), 0 0 0 2px rgba(255, 255, 255, 0.14)`,
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: '50%',
                background:
                  'repeating-radial-gradient(circle at center, rgba(255, 255, 255, 0.05) 0px, rgba(255, 255, 255, 0.05) 1px, transparent 1px, transparent 5px)',
                transform: `rotate(${vinylDeg.toFixed(2)}deg)`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  width: '38%',
                  height: '38%',
                  borderRadius: '50%',
                  overflow: 'hidden',
                  boxShadow: '0 0 0 4px rgba(10, 10, 14, 0.92), 0 0 0 6px rgba(255, 255, 255, 0.18)',
                }}
              >
                <Img
                  src={coverUrl}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </div>
            </div>
            <div
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: '50%',
                background:
                  'conic-gradient(from 32deg, transparent 0deg, rgba(255, 255, 255, 0.12) 26deg, transparent 56deg, transparent 182deg, rgba(255, 255, 255, 0.08) 212deg, transparent 244deg)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: 24,
                height: 24,
                borderRadius: '50%',
                transform: 'translate(-50%, -50%)',
                backgroundColor: '#09090b',
                border: '3px solid rgba(255, 255, 255, 0.36)',
                boxShadow: 'inset 0 2px 5px rgba(0, 0, 0, 0.9)',
              }}
            />
          </div>

          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: 540,
              height: 540,
              borderRadius: 14,
              overflow: 'hidden',
              boxShadow: `16px 26px 72px rgba(0, 0, 0, 0.84), 0 0 ${Math.round(18 + beat * 34)}px rgba(255, 255, 255, ${(0.1 + beat * 0.2).toFixed(2)}), 0 0 0 1px rgba(255, 255, 255, 0.22)`,
            }}
          >
            <Img
              src={coverUrl}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'linear-gradient(90deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.04) 2.5%, rgba(0, 0, 0, 0.18) 4%, transparent 8%, transparent 94%, rgba(0, 0, 0, 0.26) 100%)',
              }}
            />
          </div>
        </div>
      ) : coverUrl ? (
        <div
          data-testid="audio-stage-cover"
          data-vinyl={vinylSpin ? 'true' : undefined}
          style={{
            position: 'absolute',
            left: coverCenterX,
            top: coverCenterY,
            width: coverSize,
            height: coverSize,
            borderRadius: vinylSpin ? '50%' : 24,
            overflow: 'hidden',
            transform: coverTransform,
            filter: `brightness(${coverBrightness}) saturate(1.08)`,
            boxShadow: `0 28px 80px rgba(0, 0, 0, 0.78), 0 0 ${Math.round(18 + beat * 38)}px rgba(255, 255, 255, ${(0.12 + beat * 0.22).toFixed(2)}), 0 0 0 ${vinylSpin ? 2 : 1}px rgba(255, 255, 255, ${vinylSpin ? 0.16 : 0.22})`,
            background: vinylSpin
              ? 'radial-gradient(circle, #141418 0%, #09090c 56%, #1c1c22 66%, #0b0b0e 78%, #1a1a20 88%, #09090b 100%)'
              : undefined,
            pointerEvents: 'none',
            willChange: 'transform',
          }}
        >
          {vinylSpin ? (
            <>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '50%',
                  background:
                    'repeating-radial-gradient(circle at center, rgba(255, 255, 255, 0.045) 0px, rgba(255, 255, 255, 0.045) 1px, transparent 1px, transparent 5px)',
                  transform: `rotate(${vinylDeg.toFixed(2)}deg)`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <div
                  style={{
                    width: '66%',
                    height: '66%',
                    borderRadius: '50%',
                    overflow: 'hidden',
                    boxShadow: '0 0 0 4px rgba(10, 10, 14, 0.9), 0 0 0 6px rgba(255, 255, 255, 0.16)',
                  }}
                >
                  <Img
                    src={coverUrl}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </div>
              </div>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '50%',
                  background:
                    'conic-gradient(from 35deg, transparent 0deg, rgba(255, 255, 255, 0.1) 28deg, transparent 58deg, transparent 180deg, rgba(255, 255, 255, 0.08) 210deg, transparent 242deg)',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  transform: 'translate(-50%, -50%)',
                  backgroundColor: '#09090b',
                  border: '3px solid rgba(255, 255, 255, 0.34)',
                  boxShadow: 'inset 0 2px 6px rgba(0, 0, 0, 0.9)',
                }}
              />
            </>
          ) : (
            <Img
              src={coverUrl}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          )}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

const AudioCoverStageWithAudio: React.FC<AudioCoverStageProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const audioFrame = Math.max(0, frame + Math.round(props.startSec * fps));

  const { audioData, dataOffsetInSeconds } = useWindowedAudioData({
    src: props.audioSrc || '',
    frame: audioFrame,
    fps,
    windowInSeconds: 30,
  });

  let bassEnergy = 0;
  let midEnergy = 0;
  let highEnergy = 0;

  if (audioData) {
    const frequencies = visualizeAudio({
      fps,
      frame: audioFrame,
      audioData,
      numberOfSamples: 128,
      optimizeFor: 'speed',
      smoothing: true,
      dataOffsetInSeconds,
    });

    const avgRange = (from: number, to: number) => {
      const slice = frequencies.slice(from, to);
      if (slice.length === 0) return 0;
      return slice.reduce((acc, v) => acc + v, 0) / slice.length;
    };

    bassEnergy = Math.min(1, Math.pow(avgRange(0, 6) * 1.9, 0.72));
    midEnergy = Math.min(1, Math.pow(avgRange(6, 28) * 2.4, 0.72));
    highEnergy = Math.min(1, Math.pow(avgRange(28, 72) * 3.2, 0.75));
  }

  return (
    <AudioCoverStageBase
      {...props}
      bassEnergy={bassEnergy}
      midEnergy={midEnergy}
      highEnergy={highEnergy}
    />
  );
};

export const AudioCoverStage: React.FC<AudioCoverStageProps> = (props) => {
  const shouldReadAudio = Boolean(
    canDecodeAudioUrl(props.audioSrc) && (props.animateBeat || props.showParticles)
  );
  if (shouldReadAudio) {
    return <AudioCoverStageWithAudio {...props} />;
  }
  return (
    <AudioCoverStageBase
      {...props}
      bassEnergy={0}
      midEnergy={0}
      highEnergy={0}
    />
  );
};
