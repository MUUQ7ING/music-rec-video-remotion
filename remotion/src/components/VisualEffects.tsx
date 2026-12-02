import React, { useId } from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  random,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  useWindowedAudioData,
  visualizeAudio,
  type MediaUtilsAudioData,
} from '@remotion/media-utils';
import type { LyricsFile } from '../types';
import type { VisualParams } from '../types/generated';
import { defaultVisualParams, resolveVisualParams, type ResolvedVisualParams } from '../utils/visualParams';
import { AudioCoverStage } from './AudioCoverStage';
import { canDecodeAudioUrl } from '../utils/audioSources';
import { SpectrumTerrain } from './SpectrumTerrain';
import { BackgroundParticles } from './BackgroundParticles';
import { AuraWaveform, HudSpectrum, LedVuMatrix, NeonRibbons, RadialSpectrum } from './StageWaveforms';
import {
  FlowLyricsStage,
  buildWordsFromLine,
  clamp01,
  springStep,
} from './FlowLyricsStage';

export type VisualEffectType =
  | 'auto'
  | 'mv'
  | 'cover'
  | 'none'
  | 'beat_pulse'
  | 'ken_burns'
  | 'glitch'
  | 'vinyl_spin'
  | 'cyber_hud'
  | 'spectrum_terrain'
  | 'waveform_aura'
  | 'float_3d'
  | 'retro_crt'
  | 'lyric_stage'
  | 'flow_lyrics';

interface VisualEffectsProps {
  effect?: string;
  modifiers?: string[];
  visualParams?: VisualParams | null;
  audioSrc: string;
  startSec: number;
  coverUrl?: string;
  lyrics?: LyricsFile | null;
  currentMediaSec?: number;
  isCoverMode?: boolean;
  hasVideo?: boolean;
  children: React.ReactNode;
}

type AudioDrivenMode =
  | 'beat_pulse'
  | 'glitch'
  | 'vinyl_spin'
  | 'cyber_hud'
  | 'overlays'
  | 'waveform_aura';

const FullCoverBlurredBackdrop: React.FC<{
  coverUrl?: string;
  filter: string;
  transform: string;
  children: React.ReactNode;
}> = ({ coverUrl, filter, transform, children }) => (
  <>
    <AbsoluteFill style={{ opacity: 0, pointerEvents: 'none' }}>
      {children}
    </AbsoluteFill>
    {coverUrl ? (
      <AbsoluteFill
        style={{
          filter,
          transform,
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
  </>
);

interface AudioDrivenEffectProps {
  mode: AudioDrivenMode;
  audioSrc: string;
  startSec: number;
  coverUrl?: string;
  params?: ResolvedVisualParams;
  animateBeat?: boolean;
  float3d?: boolean;
  showWave?: boolean;
  showSpectrum?: boolean;
  showRadial?: boolean;
  showVu?: boolean;
  showRibbons?: boolean;
  children: React.ReactNode;
}

const AudioDrivenEffectInner: React.FC<AudioDrivenEffectProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const audioFrame = Math.max(0, frame + Math.round(props.startSec * fps));
  const audio = useWindowedAudioData({ src: props.audioSrc, frame: audioFrame, fps, windowInSeconds: 30 });
  return <AudioDrivenEffectLayers {...props} {...audio} />;
};

const AudioDrivenEffectLayers: React.FC<AudioDrivenEffectProps & {
  audioData: MediaUtilsAudioData | null;
  dataOffsetInSeconds: number;
}> = ({
  mode, startSec, coverUrl, children, audioData, dataOffsetInSeconds,
  params = defaultVisualParams, animateBeat = false, float3d = false, showWave = false, showSpectrum = false,
  showRadial = false, showVu = false, showRibbons = false,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const particleGradId = useId().replace(/:/g, '');
  const audioFrame = Math.max(0, frame + Math.round(startSec * fps));

  let bassEnergy = 0;
  let midEnergy = 0;
  let frequencies: number[] = [];

  if (audioData && mode !== 'glitch' && mode !== 'overlays') {
    frequencies = visualizeAudio({
      fps,
      frame: audioFrame,
      audioData,
      numberOfSamples: 128,
      optimizeFor: 'speed',
      smoothing: true,
      dataOffsetInSeconds,
    });
    const bassSlice = frequencies.slice(0, 6);
    const midSlice = frequencies.slice(6, 28);
    const bassAvg =
      bassSlice.reduce((sum, v) => sum + v, 0) / Math.max(1, bassSlice.length);
    const midAvg =
      midSlice.reduce((sum, v) => sum + v, 0) / Math.max(1, midSlice.length);
    bassEnergy = Math.min(1, Math.pow(bassAvg * 1.8, 0.75));
    midEnergy = Math.min(1, Math.pow(midAvg * 2.4, 0.75));
  }

  const waveform = audioData?.channelWaveforms[0];
  const waveformInput = (mode === 'waveform_aura' || showWave || showRibbons) && waveform && audioData ? {
    samples: waveform,
    sampleRate: audioData.sampleRate,
    time: audioFrame / fps - dataOffsetInSeconds,
  } : null;

  const spectrumSize = 2048;
  const needsHudSpectrum = mode === 'cyber_hud' || showSpectrum || showRadial || showVu || showRibbons;
  const hudSpectrum = needsHudSpectrum && audioData &&
    waveform && waveform.length >= spectrumSize * 2
    ? visualizeAudio({
        fps, frame: audioFrame, audioData, numberOfSamples: spectrumSize,
        optimizeFor: 'speed', smoothing: false, dataOffsetInSeconds,
      })
    : [];

  if (mode === 'overlays') {
    const amp = params.amplitude / 100;
    const glow = params.glow_intensity / 100;
    const t = frame / fps;
    const radialCenterX = width / 2 + width * params.cover_x / 100;
    const radialCenterY = 508 + height * params.cover_y / 100;
    return (
      <>
        {showRibbons && audioData && (
          <NeonRibbons spectrum={hudSpectrum} sampleRate={audioData.sampleRate} amplitude={amp} timeSec={t} width={width} waveform={waveformInput} speed={params.ribbon_speed / 100} glow={glow} />
        )}
        {showWave && waveformInput && (
          <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', paddingBottom: 64, pointerEvents: 'none' }}>
            <AuraWaveform source={waveformInput} width={width} amplitude={amp} glow={glow} />
          </AbsoluteFill>
        )}
        {showRadial && audioData && (
          <RadialSpectrum spectrum={hudSpectrum} sampleRate={audioData.sampleRate} amplitude={amp} timeSec={t} centerX={radialCenterX} centerY={radialCenterY} scale={params.cover_scale / 100} spinSpeed={params.vinyl_speed / 100} glow={glow} />
        )}
        {showSpectrum && audioData && <HudSpectrum spectrum={hudSpectrum} sampleRate={audioData.sampleRate} amplitude={amp} glow={glow} />}
        {showVu && audioData && <LedVuMatrix spectrum={hudSpectrum} sampleRate={audioData.sampleRate} amplitude={amp} columns={params.vu_columns} />}
      </>
    );
  }

  if (mode === 'beat_pulse') {
    const beat = bassEnergy * params.beat_strength / 100;
    const scale = 1.02 + beat * 0.12;
    const brightness = 1 + beat * 0.1;
    return (
      <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#000' }}>
        <AbsoluteFill
          style={{
            transform: `scale(${scale})`,
            filter: `brightness(${brightness})`,
            transformOrigin: 'center center',
            willChange: 'transform',
          }}
        >
          {children}
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  if (mode === 'glitch') {
    // True drum-beat onset detection: compare current sub-bass energy against
    // the previous 4 frames' baseline so glitches fire crisply on kick/snare transients
    // regardless of overall track loudness.
    const getBassAt = (f: number): number => {
      if (!audioData) return 0;
      const clampedF = Math.max(0, f);
      const fr = visualizeAudio({
        fps,
        frame: clampedF,
        audioData,
        numberOfSamples: 64,
        optimizeFor: 'speed',
        smoothing: false,
        dataOffsetInSeconds,
      });
      const slice = fr.slice(0, 4);
      const avg = slice.reduce((s, v) => s + v, 0) / Math.max(1, slice.length);
      return Math.min(1, Math.pow(avg * 1.8, 0.75));
    };

    const sens = Math.max(0.25, params.glitch_sensitivity / 100);
    const minLevel = 0.58 / sens;
    const minDelta = 0.25 / sens;
    const isRawTransient = (f: number): boolean => {
      const curr = getBassAt(f);
      if (curr < minLevel) return false;
      const prev = getBassAt(f - 1);
      if (curr < prev) return false;
      const baseline =
        (getBassAt(f - 3) + getBassAt(f - 4) + getBassAt(f - 5) + getBassAt(f - 6)) / 4;
      return curr - baseline > minDelta;
    };

    const isHitStart = (f: number): boolean => {
      if (!isRawTransient(f)) return false;
      for (let back = 1; back <= 18; back++) {
        if (isRawTransient(f - back)) return false;
      }
      return true;
    };

    let glitchIntensity = 0;
    if (isHitStart(audioFrame)) {
      glitchIntensity = 1.0;
    } else if (isHitStart(audioFrame - 1)) {
      glitchIntensity = 0.6;
    } else if (isHitStart(audioFrame - 2)) {
      glitchIntensity = 0.25;
    }
    glitchIntensity *= params.glitch_intensity / 100;
    const isGlitching = glitchIntensity > 0.01;

    const jitterX = isGlitching ? (random(`gx-${frame}`) - 0.5) * 20 * glitchIntensity : 0;
    const jitterY = isGlitching ? (random(`gy-${frame}`) - 0.5) * 8 * glitchIntensity : 0;
    const skewX = isGlitching ? (random(`sk-${frame}`) - 0.5) * 3.2 * glitchIntensity : 0;
    const barTop1 = Math.round(random(`b1-${frame}`) * 75);
    const barTop2 = Math.round(random(`b2-${frame}`) * 80);

    return (
      <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#000' }}>
        <AbsoluteFill
          data-testid="glitch-content"
          style={{
            transform: isGlitching
              ? `translate(${jitterX.toFixed(2)}px, ${jitterY.toFixed(2)}px) skewX(${skewX.toFixed(2)}deg)`
              : undefined,
            filter: isGlitching
              ? `contrast(${(1 + 0.22 * glitchIntensity).toFixed(2)}) saturate(${(1 + 0.5 * glitchIntensity).toFixed(2)}) drop-shadow(${(-5 * glitchIntensity).toFixed(1)}px 0 0 rgba(255,0,85,0.65)) drop-shadow(${(5 * glitchIntensity).toFixed(1)}px 0 0 rgba(0,240,255,0.65))`
              : undefined,
            transformOrigin: 'center center',
          }}
        >
          {children}
        </AbsoluteFill>

        {isGlitching ? (
          <>
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${barTop1}%`,
                height: Math.round(14 * glitchIntensity),
                backgroundColor: `rgba(0, 240, 255, ${(0.22 * glitchIntensity).toFixed(2)})`,
                mixBlendMode: 'screen',
                pointerEvents: 'none',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${barTop2}%`,
                height: Math.round(8 * glitchIntensity),
                backgroundColor: `rgba(255, 0, 100, ${(0.24 * glitchIntensity).toFixed(2)})`,
                mixBlendMode: 'screen',
                pointerEvents: 'none',
              }}
            />
            <AbsoluteFill
              style={{
                background:
                  `repeating-linear-gradient(0deg, rgba(255,255,255,${(0.06 * glitchIntensity).toFixed(3)}) 0px, rgba(255,255,255,${(0.06 * glitchIntensity).toFixed(3)}) 1px, transparent 1px, transparent 5px)`,
                pointerEvents: 'none',
              }}
            />
          </>
        ) : null}
      </AbsoluteFill>
    );
  }

  if (mode === 'vinyl_spin') {
    const deg = (frame / fps) * 24;
    const barCount = 48;
    const radius = 252;
    return (
      <AbsoluteFill style={{ backgroundColor: '#09090b', overflow: 'hidden' }}>
        <AbsoluteFill
          style={{
            filter: 'blur(38px) brightness(0.36)',
            transform: `scale(${1.12 + bassEnergy * 0.04})`,
          }}
        >
          {children}
        </AbsoluteFill>

        <AbsoluteFill
          style={{
            justifyContent: 'center',
            alignItems: 'center',
            paddingBottom: 130,
          }}
        >
          <div style={{ position: 'relative', width: 580, height: 580, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
            {/* Radial 48-bar circular audio spectrum */}
            <svg
              width={580}
              height={580}
              viewBox="0 0 580 580"
              style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
            >
              {Array.from({ length: barCount }).map((_, i) => {
                const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2;
                const bin = Math.min(frequencies.length - 1, Math.floor((i / barCount) * 44) + 1);
                const val = frequencies[bin] ?? 0;
                const len = 8 + Math.min(52, Math.pow(val * (1 + i * 0.02), 0.65) * 68);
                const x1 = 290 + Math.cos(angle) * radius;
                const y1 = 290 + Math.sin(angle) * radius;
                const x2 = 290 + Math.cos(angle) * (radius + len);
                const y2 = 290 + Math.sin(angle) * (radius + len);
                return (
                  <line
                    key={i}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="rgba(255, 255, 255, 0.72)"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                  />
                );
              })}
            </svg>

            {/* Spinning Vinyl Disc */}
            <div
              style={{
                width: 450,
                height: 450,
                borderRadius: '50%',
                padding: 28,
                background:
                  'radial-gradient(circle, #18181b 0%, #09090b 60%, #27272a 82%, #09090b 100%)',
                boxShadow: `0 24px 70px rgba(0, 0, 0, 0.8), 0 0 ${Math.round(24 + bassEnergy * 32)}px rgba(255, 255, 255, ${0.08 + bassEnergy * 0.16})`,
                transform: `rotate(${deg}deg)`,
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                position: 'relative',
              }}
            >
              {coverUrl ? (
                <Img
                  src={coverUrl}
                  style={{
                    width: '100%',
                    height: '100%',
                    borderRadius: '50%',
                    objectFit: 'cover',
                    border: '4px solid rgba(255, 255, 255, 0.14)',
                  }}
                />
              ) : null}
              {/* Center Spindle Hole */}
              <div
                style={{
                  position: 'absolute',
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  backgroundColor: '#09090b',
                  border: '3px solid rgba(255, 255, 255, 0.35)',
                }}
              />
            </div>
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  const timeSec = frame / fps;
  const coverOffset = `translate(${width * params.cover_x / 100}px, ${height * params.cover_y / 100 + (float3d ? Math.sin(timeSec * 1.1) * 10 : 0)}px)`;
  const coverTilt = float3d
    ? ` perspective(1200px) rotateX(${Math.cos(timeSec * 0.55) * 6}deg) rotateY(${Math.sin(timeSec * 0.7) * 9}deg)`
    : '';
  const coverBeat = animateBeat ? bassEnergy * 0.1 * params.beat_strength / 100 : 0;

  if (mode === 'waveform_aura') {
    const coverScale = params.cover_scale / 100 * (1 + bassEnergy * 0.045 + coverBeat);
    return (
      <AbsoluteFill style={{ backgroundColor: '#09090b', overflow: 'hidden' }}>
        <FullCoverBlurredBackdrop
          coverUrl={coverUrl}
          filter="blur(56px) brightness(0.38) saturate(1.4)"
          transform={`scale(${1.14 + midEnergy * 0.05})`}
        >
          {children}
        </FullCoverBlurredBackdrop>

        {waveformInput ? (
          <AbsoluteFill
            style={{
              justifyContent: 'center',
              alignItems: 'center',
              paddingBottom: 64,
              pointerEvents: 'none',
            }}
          >
            <AuraWaveform source={waveformInput} width={width} amplitude={params.amplitude / 100} />
          </AbsoluteFill>
        ) : null}

        {/* Floating 1:1 Cover Card (605x605, centered at y=508) */}
        <AbsoluteFill
          style={{
            justifyContent: 'center',
            alignItems: 'center',
            paddingBottom: 64,
          }}
        >
          {coverUrl ? (
            <div
              data-testid="aura-cover"
              style={{
                width: 605,
                height: 605,
                borderRadius: 24,
                overflow: 'hidden',
                transform: `${coverOffset}${coverTilt} scale(${coverScale})`,
                boxShadow: `0 28px 80px rgba(0, 0, 0, 0.78), 0 0 ${Math.round(20 + bassEnergy * 40)}px rgba(255, 255, 255, ${0.12 + bassEnergy * 0.2})`,
                border: '1px solid rgba(255, 255, 255, 0.22)',
              }}
            >
              <Img src={coverUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
          ) : null}
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  // mode === 'cyber_hud'
  const diamondScale = params.cover_scale / 100 * (1 + bassEnergy * 0.05 + coverBeat);
  const particleCount = 68;

  return (
    <AbsoluteFill style={{ backgroundColor: '#05080f', overflow: 'hidden' }}>
      <AbsoluteFill
        style={{
          filter: 'blur(36px) brightness(0.32) saturate(1.2)',
          transform: 'scale(1.12)',
        }}
      >
        {children}
      </AbsoluteFill>

      {/* Subtle Tech Grid */}
      <AbsoluteFill
        style={{
          backgroundImage:
            'linear-gradient(rgba(56, 189, 248, 0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(56, 189, 248, 0.06) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          pointerEvents: 'none',
        }}
      />

      {/* Audio-Reactive Cyber Particle Field */}
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        <svg width={width} height={900} viewBox={`0 0 ${width} 900`}>
          <defs>
            <radialGradient id={`hud-particle-${particleGradId}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(224, 242, 254, 1)" />
              <stop offset="45%" stopColor="rgba(56, 189, 248, 0.85)" />
              <stop offset="100%" stopColor="rgba(56, 189, 248, 0)" />
            </radialGradient>
          </defs>
          {Array.from({ length: particleCount }).map((_, i) => {
            const angle = random(`pa-${i}`) * Math.PI * 2;
            const speed = 0.08 + random(`ps-${i}`) * 0.16;
            const phase = (random(`pp-${i}`) + timeSec * speed) % 1;
            const bin = Math.min(frequencies.length - 1, (i % 40) + 1);
            const freqVal = frequencies[bin] ?? 0;
            const energy = Math.min(1, Math.pow(freqVal * 2.2, 0.7));

            // Radiate outward from the diamond center (960, 440)
            const dist = 190 + phase * 620 + bassEnergy * 38;
            const cx = width / 2 + Math.cos(angle) * dist * 1.35;
            const cy = 440 + Math.sin(angle) * dist * 0.72;
            const baseR = 3 + random(`pr-${i}`) * 5.5;
            const r = baseR * (0.75 + energy * 1.45 + bassEnergy * 0.45);
            const lifeAlpha = Math.sin(phase * Math.PI);
            const opacity = Math.min(0.95, lifeAlpha * (0.32 + energy * 0.68));

            return (
              <circle
                key={i}
                cx={cx}
                cy={cy}
                r={r}
                fill={`url(#hud-particle-${particleGradId})`}
                opacity={opacity}
              />
            );
          })}
        </svg>
      </AbsoluteFill>

      {audioData ? <HudSpectrum spectrum={hudSpectrum} sampleRate={audioData.sampleRate} amplitude={params.amplitude / 100} /> : null}

      {/* Center 45° Diamond Cover Frame */}
      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          paddingBottom: 215,
        }}
      >
        <div
          data-testid="hud-cover"
          style={{
            width: 408,
            height: 408,
            transform: `${coverOffset}${coverTilt} rotate(45deg) scale(${diamondScale})`,
            borderRadius: 20,
            overflow: 'hidden',
            border: '2px solid rgba(56, 189, 248, 0.65)',
            boxShadow: `0 0 ${Math.round(24 + bassEnergy * 42)}px rgba(56, 189, 248, ${0.35 + bassEnergy * 0.35})`,
            backgroundColor: '#0f172a',
          }}
        >
          {coverUrl ? (
            <Img
              src={coverUrl}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
          ) : null}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const AudioDrivenEffect: React.FC<AudioDrivenEffectProps> = (props) => {
  if (!canDecodeAudioUrl(props.audioSrc)) {
    if (props.mode === 'waveform_aura' || props.mode === 'cyber_hud') {
      return <AudioDrivenEffectLayers {...props} audioData={null} dataOffsetInSeconds={0} />;
    }
    return <AbsoluteFill>{props.children}</AbsoluteFill>;
  }
  return <AudioDrivenEffectInner {...props} />;
};

const RetroCrtOverlay: React.FC<{ intensity?: number; children: React.ReactNode }> = ({ intensity = 1, children }) => {
  const frame = useCurrentFrame();
  const clamped = Math.max(0, Math.min(2, intensity));
  const flicker = 1 - 0.04 * clamped + random(`crt-${Math.floor(frame / 2)}`) * 0.05 * clamped;
  const scanOpacity = Math.min(0.65, 0.22 * clamped);
  const vignetteOpacity = Math.min(0.92, 0.65 * clamped);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#000' }}>
      <AbsoluteFill
        style={{
          filter: `sepia(${(0.18 * clamped).toFixed(3)}) contrast(${(1 + 0.08 * clamped).toFixed(3)}) saturate(${(1 + 0.15 * clamped).toFixed(3)}) brightness(${flicker.toFixed(3)})`,
          transform: 'scale(1.02)',
        }}
      >
        {children}
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          background:
            `repeating-linear-gradient(0deg, rgba(0,0,0,${scanOpacity.toFixed(3)}) 0px, rgba(0,0,0,${scanOpacity.toFixed(3)}) 1px, transparent 1px, transparent 4px)`,
          pointerEvents: 'none',
        }}
      />
      <AbsoluteFill
        style={{
          background:
            `radial-gradient(circle at center, transparent 52%, rgba(0, 0, 0, ${vignetteOpacity.toFixed(3)}) 100%)`,
          pointerEvents: 'none',
        }}
      />
    </AbsoluteFill>
  );
};

export const VisualEffects: React.FC<VisualEffectsProps> = ({
  effect = 'auto',
  modifiers = [],
  visualParams,
  audioSrc,
  startSec,
  coverUrl,
  lyrics,
  currentMediaSec = 0,
  isCoverMode = false,
  hasVideo = false,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();
  const params = visualParams ? resolveVisualParams(visualParams) : defaultVisualParams;

  const activeModifiers = new Set(modifiers);
  const legacyModifierEffects = new Set(['beat_pulse', 'float_3d', 'glitch', 'retro_crt']);

  let resolvedEffect: VisualEffectType = 'none';
  if (!effect || effect === 'auto') {
    resolvedEffect = 'none';
    if (isCoverMode && activeModifiers.size === 0) {
      activeModifiers.add('beat_pulse');
    }
  } else if (legacyModifierEffects.has(effect)) {
    resolvedEffect = 'none';
    activeModifiers.add(effect);
  } else {
    resolvedEffect = effect as VisualEffectType;
  }

  const hasBeatPulse = activeModifiers.has('beat_pulse');
  const hasFloat3d = activeModifiers.has('float_3d');
  const hasGlitch = activeModifiers.has('glitch');
  const hasRetroCrt = activeModifiers.has('retro_crt');

  const showWave = activeModifiers.has('waveform_aura');
  const showSpectrum = activeModifiers.has('cyber_hud');
  const showRadial = activeModifiers.has('radial_spectrum');
  const showVu = activeModifiers.has('led_vu_matrix');
  const showRibbons = activeModifiers.has('neon_ribbons');
  const showAudioOverlays = showWave || showSpectrum || showRadial || showVu || showRibbons;
  const hasAudio = canDecodeAudioUrl(audioSrc);
  const hasBackdrop = showAudioOverlays || ['grid_background', 'background_particles', 'spectrum_terrain']
    .some(modifier => activeModifiers.has(modifier));
  const backdrop = (
    <>
      {activeModifiers.has('grid_background') && (() => {
        const step = Math.max(24, Math.round(params.grid_size));
        const lines: string[] = [];
        for (let x = step; x < width; x += step) lines.push(`M${x},0V${height}`);
        for (let y = step; y < height; y += step) lines.push(`M0,${y}H${width}`);
        return (
          <svg
            aria-hidden="true"
            data-testid="grid-background"
            viewBox={`0 0 ${width} ${height}`}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
          >
            <path d={lines.join('')} fill="none" stroke={`rgba(110, 195, 213, ${(params.grid_opacity / 100).toFixed(2)})`} strokeWidth={1.5} />
          </svg>
        );
      })()}
      {activeModifiers.has('background_particles') && (
        <BackgroundParticles density={params.particle_density / 100} speed={params.particle_speed / 100} />
      )}
      {activeModifiers.has('spectrum_terrain') && hasAudio && (
        <SpectrumTerrain key={audioSrc} audioSrc={audioSrc} startSec={startSec} amplitude={params.amplitude / 100} speed={params.terrain_speed / 100} />
      )}
      {hasAudio && showAudioOverlays && (
        <AudioDrivenEffect mode="overlays" audioSrc={audioSrc} startSec={startSec} params={params}
          showWave={showWave} showSpectrum={showSpectrum} showRadial={showRadial} showVu={showVu} showRibbons={showRibbons}>{null}</AudioDrivenEffect>
      )}
    </>
  );

  const flowLyrics = (
    <div data-testid="flow-lyrics-layer" style={{
      position: 'absolute', left: 160, right: 160, top: 193, height: 630, pointerEvents: 'none',
      transform: `translate(${width * params.lyrics_x / 100}px, ${height * params.lyrics_y / 100}px) scale(${params.lyrics_scale / 100})`,
    }}>
      <FlowLyricsStage lyrics={lyrics} currentMediaSec={currentMediaSec} />
    </div>
  );

  const wrapScreenModifiers = (node: React.ReactNode): React.ReactNode => {
    let wrapped = node;
    if (activeModifiers.has('flow_lyrics') && resolvedEffect !== 'flow_lyrics' && lyrics?.lines?.length) {
      wrapped = <AbsoluteFill>{wrapped}{flowLyrics}</AbsoluteFill>;
    }
    if (hasGlitch && audioSrc) {
      wrapped = (
        <AudioDrivenEffect
          mode="glitch"
          audioSrc={audioSrc}
          startSec={startSec}
          coverUrl={coverUrl}
          params={params}
        >
          {wrapped}
        </AudioDrivenEffect>
      );
    }
    if (hasRetroCrt) {
      wrapped = <RetroCrtOverlay intensity={params.crt_intensity / 100}>{wrapped}</RetroCrtOverlay>;
    }
    return wrapped;
  };

  if (resolvedEffect === 'cover' || (!hasVideo && (resolvedEffect === 'mv' || (resolvedEffect === 'none' && hasBackdrop)))) {
    return wrapScreenModifiers(
      <AudioCoverStage audioSrc={audioSrc} startSec={startSec} coverUrl={coverUrl} coverBrightness={1}
        animateBeat={hasBeatPulse} float3d={hasFloat3d} vinylSpin={showRadial} showParticles={false} backdropOverlay={backdrop}
        params={params}>{children}</AudioCoverStage>,
    );
  }

  if (resolvedEffect === 'mv') {
    const videoStage = <AbsoluteFill>{children}{backdrop}</AbsoluteFill>;
    return wrapScreenModifiers(hasBeatPulse && hasAudio
      ? <AudioDrivenEffect mode="beat_pulse" audioSrc={audioSrc} startSec={startSec} params={params}>{videoStage}</AudioDrivenEffect>
      : videoStage);
  }

  if (resolvedEffect === 'spectrum_terrain') {
    const terrain = canDecodeAudioUrl(audioSrc)
      ? <SpectrumTerrain key={audioSrc} audioSrc={audioSrc} startSec={startSec} amplitude={params.amplitude / 100} />
      : null;
    return wrapScreenModifiers(
      coverUrl ? (
        <AudioCoverStage
          audioSrc={audioSrc}
          startSec={startSec}
          coverUrl={coverUrl}
          coverBrightness={1}
          animateBeat={hasBeatPulse}
          float3d={hasFloat3d}
          showParticles={false}
          backdropOverlay={terrain}
          params={params}
        >
          {children}
        </AudioCoverStage>
      ) : hasBeatPulse && audioSrc ? (
        <AudioDrivenEffect mode="beat_pulse" audioSrc={audioSrc} startSec={startSec} params={params}>
          {children}
          {terrain}
        </AudioDrivenEffect>
      ) : (
        <AbsoluteFill>
          {children}
          {terrain}
        </AbsoluteFill>
      ),
    );
  }

  if (
    (resolvedEffect === 'vinyl_spin' && audioSrc) ||
    resolvedEffect === 'cyber_hud' ||
    resolvedEffect === 'waveform_aura'
  ) {
    return wrapScreenModifiers(
      <AudioDrivenEffect
        mode={resolvedEffect}
        audioSrc={audioSrc}
        startSec={startSec}
        coverUrl={coverUrl}
        params={params}
        animateBeat={hasBeatPulse}
        float3d={hasFloat3d}
      >
        {children}
      </AudioDrivenEffect>,
    );
  }

  if (resolvedEffect === 'ken_burns') {
    const progress = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [0, 1], {
      easing: Easing.inOut(Easing.sin),
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    // Pure centered cinema dolly-in (avoids 2D subpixel pan stepping on <video>)
    const scale = interpolate(progress, [0, 1], [1.0, 1.12]);
    return wrapScreenModifiers(
      <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#000' }}>
        <AbsoluteFill
          style={{
            transform: `scale(${scale.toFixed(5)})`,
            transformOrigin: '50% 45%',
            willChange: 'transform',
            backfaceVisibility: 'hidden',
          }}
        >
          {children}
        </AbsoluteFill>
        <AbsoluteFill
          style={{
            background:
              'radial-gradient(circle at center, transparent 60%, rgba(0, 0, 0, 0.35) 100%)',
            pointerEvents: 'none',
          }}
        />
      </AbsoluteFill>,
    );
  }

  if (resolvedEffect === 'lyric_stage') {
    const lines = lyrics?.lines || [];
    let activeIdx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].time <= currentMediaSec) {
        activeIdx = i;
      } else {
        break;
      }
    }
    const rowHeight = 122;
    const viewportH = 560;
    const anchorY = viewportH * 0.36 - rowHeight / 2;
    const lineStartSec = lines[activeIdx]?.time ?? 0;
    const elapsedSinceLine = Math.max(0, currentMediaSec - lineStartSec);
    const prevIdx = Math.max(0, activeIdx - 1);
    const prevOffset = -(prevIdx * rowHeight) + anchorY;
    const currOffset = -(activeIdx * rowHeight) + anchorY;
    const scrollSpring = activeIdx === 0 ? 1 : springStep(elapsedSinceLine * 1.35);
    const targetOffset = prevOffset + (currOffset - prevOffset) * scrollSpring;

    const t = frame / fps;
    const gentleRotY = 16 + Math.sin(t * 0.6) * 3;
    const gentleFloatY = Math.sin(t * 0.9) * 6;

    const standingStage = (
      <AbsoluteFill style={{ backgroundColor: '#09090b', overflow: 'hidden' }}>
        <AbsoluteFill
          style={{
            filter: 'blur(46px) brightness(0.34) saturate(1.4)',
            transform: 'scale(1.16)',
          }}
        >
          {children}
        </AbsoluteFill>

        {backdrop}

        {/* Left: 3D Angled Standing Album Cover */}
        <AbsoluteFill
          style={{
            left: 110 + width * params.cover_x / 100,
            top: 195 + height * params.cover_y / 100,
            width: 470,
            height: 470,
            perspective: 1200,
          }}
        >
          {coverUrl ? (
            <div
              style={{
                width: '100%',
                height: '100%',
                borderRadius: 22,
                overflow: 'hidden',
                transform: `translate3d(0, ${gentleFloatY.toFixed(2)}px, 0) rotateY(${gentleRotY.toFixed(2)}deg) rotateX(2deg) scale(${params.cover_scale / 100})`,
                boxShadow:
                  '-18px 28px 75px rgba(0, 0, 0, 0.85), 0 0 0 1px rgba(255, 255, 255, 0.22)',
                willChange: 'transform',
              }}
            >
              <Img
                src={coverUrl}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          ) : null}
        </AbsoluteFill>

        {/* Right: Mygo-Music Style Word-Alpha Scrolling Bilingual Lyrics */}
        <div
          style={{
            position: 'absolute',
            left: 720,
            right: 140,
            top: 185,
            height: viewportH,
            overflow: 'hidden',
            maskImage:
              'linear-gradient(to bottom, transparent 0%, black 16%, black 82%, transparent 100%)',
            WebkitMaskImage:
              'linear-gradient(to bottom, transparent 0%, black 16%, black 82%, transparent 100%)',
          }}
        >
          {lines.length > 0 ? (
            <div
              style={{
                transform: `translate3d(0, ${targetOffset.toFixed(2)}px, 0)`,
                willChange: 'transform',
              }}
            >
              {lines.map((ln, lIdx) => {
                const dist = Math.abs(lIdx - activeIdx);
                const isActive = lIdx === activeIdx;
                const rowScale = isActive
                  ? 0.94 + 0.06 * springStep(elapsedSinceLine)
                  : 0.94;
                const rowOpacity = isActive
                  ? 0.36 + 0.64 * clamp01(elapsedSinceLine / 0.38)
                  : dist === 1
                    ? 0.34
                    : dist === 2
                      ? 0.22
                      : 0.14;
                const blurPx = isActive ? 0 : dist === 1 ? 0.35 : 1.05;
                const nextLineTime = lines[lIdx + 1]?.time ?? ln.time + 4.5;
                const activeWords = isActive
                  ? buildWordsFromLine(ln, nextLineTime)
                  : null;

                return (
                  <div
                    key={lIdx}
                    style={{
                      height: rowHeight,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      alignItems: 'flex-start',
                      textAlign: 'left',
                      opacity: rowOpacity,
                      filter: blurPx > 0 ? `blur(${blurPx}px)` : undefined,
                      transform: `scale(${rowScale.toFixed(4)})`,
                      transformOrigin: 'left center',
                    }}
                  >
                    {isActive && activeWords ? (
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'baseline',
                          fontFamily:
                            '"Noto Serif SC", "Source Han Serif SC", "Songti SC", sans-serif',
                          fontSize: 38,
                          fontWeight: 700,
                          lineHeight: 1.28,
                          textShadow: '0 2px 14px rgba(0, 0, 0, 0.78)',
                        }}
                      >
                        {activeWords.map((w, wIdx) => {
                          const lit = clamp01(
                            (currentMediaSec - w.startSec) /
                              Math.max(0.06, w.endSec - w.startSec)
                          );
                          const alpha = (0.36 + 0.64 * lit).toFixed(3);
                          return (
                            <span
                              key={wIdx}
                              style={{
                                display: 'inline-block',
                                marginRight: w.hasTrailingSpace ? '0.28em' : '0.01em',
                                color: `rgba(255, 255, 255, ${alpha})`,
                              }}
                            >
                              {w.text}
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <div
                        style={{
                          maxWidth: '100%',
                          fontFamily:
                            '"Noto Serif SC", "Source Han Serif SC", "Songti SC", sans-serif',
                          fontSize: 34,
                          fontWeight: 600,
                          lineHeight: 1.28,
                          color: 'rgba(255, 255, 255, 0.92)',
                          textShadow: '0 2px 12px rgba(0, 0, 0, 0.72)',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {ln.orig}
                      </div>
                    )}
                    {ln.trans ? (
                      <div
                        style={{
                          maxWidth: '100%',
                          fontFamily:
                            '"Noto Serif SC", "Source Han Serif SC", "Songti SC", sans-serif',
                          fontSize: isActive ? 22 : 19,
                          fontWeight: 400,
                          lineHeight: 1.32,
                          color: isActive
                            ? 'rgba(241, 245, 249, 0.92)'
                            : 'rgba(226, 232, 240, 0.82)',
                          marginTop: 5,
                          textShadow: '0 2px 10px rgba(0, 0, 0, 0.7)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {ln.trans}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              style={{
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'rgba(255, 255, 255, 0.45)',
                fontSize: 28,
                fontFamily: '"Noto Serif SC", serif',
              }}
            >
              纯音乐 / 暂无歌词
            </div>
          )}
        </div>
      </AbsoluteFill>
    );
    return wrapScreenModifiers(hasBeatPulse && hasAudio
      ? <AudioDrivenEffect mode="beat_pulse" audioSrc={audioSrc} startSec={startSec} params={params}>{standingStage}</AudioDrivenEffect>
      : standingStage);
  }

  if (resolvedEffect === 'flow_lyrics') {
    return wrapScreenModifiers(
      <AbsoluteFill style={{ backgroundColor: '#07070a', overflow: 'hidden' }}>
        <AudioCoverStage
          audioSrc={audioSrc}
          startSec={startSec}
          coverUrl={coverUrl}
          coverBrightness={0.52}
          animateBeat={hasBeatPulse}
          float3d={hasFloat3d}
          vinylSpin={showRadial}
          showParticles={!activeModifiers.has('background_particles')}
          backdropOverlay={backdrop}
          params={params}
        >
          {children}
        </AudioCoverStage>

        {flowLyrics}
      </AbsoluteFill>,
    );
  }

  if (isCoverMode && (hasBeatPulse || hasFloat3d || showRadial)) {
    return wrapScreenModifiers(
      <AudioCoverStage
        audioSrc={audioSrc}
        startSec={startSec}
        coverUrl={coverUrl}
        coverBrightness={1}
        animateBeat={hasBeatPulse}
        float3d={hasFloat3d}
        vinylSpin={showRadial}
        showParticles={false}
        backdropOverlay={backdrop}
        params={params}
      >
        {children}
      </AudioCoverStage>,
    );
  }

  if (hasBeatPulse && audioSrc) {
    return wrapScreenModifiers(
      <AudioDrivenEffect
        mode="beat_pulse"
        audioSrc={audioSrc}
        startSec={startSec}
        coverUrl={coverUrl}
        params={params}
      >
        {children}
        {backdrop}
      </AudioDrivenEffect>,
    );
  }

  if (hasFloat3d) {
    return wrapScreenModifiers(
      <AudioCoverStage
        audioSrc={audioSrc}
        startSec={startSec}
        coverUrl={coverUrl}
        coverBrightness={1}
        animateBeat={false}
        float3d={true}
        showParticles={false}
        backdropOverlay={backdrop}
        params={params}
      >
        {children}
      </AudioCoverStage>,
    );
  }

  return wrapScreenModifiers(<AbsoluteFill>{children}{backdrop}</AbsoluteFill>);
};
