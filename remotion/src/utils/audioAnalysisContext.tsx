import React, { createContext, useContext, useMemo } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import {
  useWindowedAudioData,
  visualizeAudio,
  type MediaUtilsAudioData,
} from '@remotion/media-utils';
import { canDecodeAudioUrl } from './audioSources';

export interface SpectrumRequest {
  frame?: number;
  numberOfSamples: number;
  optimizeFor?: 'accuracy' | 'speed';
  smoothing?: boolean;
}

export interface AudioAnalysisContextValue {
  audioSrc: string;
  startSec: number;
  audioFrame: number;
  fps: number;
  audioData: MediaUtilsAudioData | null;
  dataOffsetInSeconds: number;
  getSpectrum: (req: SpectrumRequest) => number[];
}

const AudioAnalysisContext = createContext<AudioAnalysisContextValue | null>(null);

export const useAudioAnalysisContext = (): AudioAnalysisContextValue | null =>
  useContext(AudioAnalysisContext);

export function createSpectrumGetter(
  audioData: MediaUtilsAudioData | null,
  dataOffsetInSeconds: number,
  fps: number,
  defaultAudioFrame: number,
): (req: SpectrumRequest) => number[] {
  const cache = new Map<string, number[]>();
  return ({
    frame = defaultAudioFrame,
    numberOfSamples,
    optimizeFor = 'speed',
    smoothing = true,
  }: SpectrumRequest): number[] => {
    if (!audioData) return [];
    const clampedFrame = Math.max(0, frame);
    const key = `${clampedFrame}:${numberOfSamples}:${optimizeFor}:${smoothing ? 1 : 0}`;
    const cached = cache.get(key);
    if (cached) return cached;
    const result = visualizeAudio({
      fps,
      frame: clampedFrame,
      audioData,
      numberOfSamples,
      optimizeFor,
      smoothing,
      dataOffsetInSeconds,
    });
    cache.set(key, result);
    return result;
  };
}

interface AudioAnalysisProviderProps {
  audioSrc?: string;
  startSec: number;
  windowInSeconds?: number;
  enabled?: boolean;
  children: React.ReactNode;
}

const ActiveAudioAnalysisProvider: React.FC<{
  audioSrc: string;
  startSec: number;
  windowInSeconds: number;
  children: React.ReactNode;
}> = ({ audioSrc, startSec, windowInSeconds, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const audioFrame = Math.max(0, frame + Math.round(startSec * fps));

  const { audioData, dataOffsetInSeconds } = useWindowedAudioData({
    src: audioSrc,
    frame: audioFrame,
    fps,
    windowInSeconds,
  });

  const value = useMemo<AudioAnalysisContextValue>(() => {
    const getSpectrum = createSpectrumGetter(
      audioData,
      dataOffsetInSeconds,
      fps,
      audioFrame,
    );
    return {
      audioSrc,
      startSec,
      audioFrame,
      fps,
      audioData,
      dataOffsetInSeconds,
      getSpectrum,
    };
  }, [audioSrc, startSec, audioFrame, fps, audioData, dataOffsetInSeconds]);

  return (
    <AudioAnalysisContext.Provider value={value}>
      {children}
    </AudioAnalysisContext.Provider>
  );
};

export const AudioAnalysisProvider: React.FC<AudioAnalysisProviderProps> = ({
  audioSrc,
  startSec,
  windowInSeconds = 30,
  enabled = true,
  children,
}) => {
  if (!enabled || !audioSrc || !canDecodeAudioUrl(audioSrc)) {
    return (
      <AudioAnalysisContext.Provider value={null}>
        {children}
      </AudioAnalysisContext.Provider>
    );
  }
  return (
    <ActiveAudioAnalysisProvider
      audioSrc={audioSrc}
      startSec={startSec}
      windowInSeconds={windowInSeconds}
    >
      {children}
    </ActiveAudioAnalysisProvider>
  );
};
