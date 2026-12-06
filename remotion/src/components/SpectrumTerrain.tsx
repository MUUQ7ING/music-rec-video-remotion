import React, { useLayoutEffect, useRef } from 'react';
import { useCurrentFrame, useDelayRender, useVideoConfig } from 'remotion';
import {
  useWindowedAudioData,
  visualizeAudio,
  type MediaUtilsAudioData,
} from '@remotion/media-utils';
import { useAudioAnalysisContext } from '../utils/audioAnalysisContext';

const ROW_COUNT = 22;
const BAND_COUNT = 30;
const SPECTRUM_SIZE = 1024;
const ROW_FFT_CACHE_MAX = 32;
const BAND_EDGES_HZ = Array.from({ length: BAND_COUNT + 1 }, (_, index) =>
  45 * Math.pow(6000 / 45, index / BAND_COUNT),
);

function pathFrom(points: string[]) {
  return 'M' + points.join('L');
}

interface SpectrumTerrainProps {
  audioSrc: string;
  startSec: number;
  amplitude: number;
  speed?: number;
}

const SpectrumTerrainView: React.FC<
  SpectrumTerrainProps & {
    audioData: MediaUtilsAudioData | null;
    dataOffsetInSeconds: number;
  }
> = ({
  audioSrc,
  startSec,
  amplitude,
  speed = 1,
  audioData,
  dataOffsetInSeconds,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const audioFrame = Math.max(0, frame + Math.round(startSec * fps));
  const rowStep = Math.max(1, Math.round(fps / Math.max(4, 18 * speed)));
  const rowPhase = (audioFrame % rowStep) / rowStep;
  const latestRowFrame = audioFrame - audioFrame % rowStep;
  const oldestRowFrame = Math.max(0, latestRowFrame - (ROW_COUNT - 1) * rowStep);

  const { delayRender, continueRender } = useDelayRender();
  const historyPending = Boolean(audioData && dataOffsetInSeconds > oldestRowFrame / fps);

  useLayoutEffect(() => {
    if (!historyPending) return;
    const handle = delayRender('Loading spectrum terrain audio history');
    return () => continueRender(handle);
  }, [historyPending, delayRender, continueRender]);

  const cacheRef = useRef<{
    audioSrc: string;
    fps: number;
    sampleRate: number;
    rows: Map<number, number[]>;
  }>({
    audioSrc,
    fps,
    sampleRate: audioData?.sampleRate ?? 0,
    rows: new Map(),
  });

  if (
    cacheRef.current.audioSrc !== audioSrc ||
    cacheRef.current.fps !== fps ||
    (audioData && cacheRef.current.sampleRate !== audioData.sampleRate)
  ) {
    cacheRef.current.audioSrc = audioSrc;
    cacheRef.current.fps = fps;
    cacheRef.current.sampleRate = audioData?.sampleRate ?? 0;
    cacheRef.current.rows.clear();
  }

  const canReadSpectrum = audioData && audioData.channelWaveforms[0].length >= SPECTRUM_SIZE * 2;
  const binsPerHz = audioData ? SPECTRUM_SIZE * 2 / audioData.sampleRate : 0;
  const rowCache = cacheRef.current.rows;

  const getRowSpectrum = (rowFrame: number): number[] => {
    if (!canReadSpectrum || rowFrame / fps < dataOffsetInSeconds) {
      return [];
    }
    const cached = rowCache.get(rowFrame);
    if (cached) {
      return cached;
    }
    const computed = visualizeAudio({
      audioData,
      frame: rowFrame,
      fps,
      numberOfSamples: SPECTRUM_SIZE,
      optimizeFor: 'speed',
      smoothing: false,
      dataOffsetInSeconds,
    });
    if (rowCache.size >= ROW_FFT_CACHE_MAX) {
      const oldestKey = rowCache.keys().next().value;
      if (oldestKey !== undefined) {
        rowCache.delete(oldestKey);
      }
    }
    rowCache.set(rowFrame, computed);
    return computed;
  };

  const rows = Array.from({ length: ROW_COUNT }, (_, index) => {
    const rowFrame = latestRowFrame - index * rowStep;
    const depth = (index + rowPhase) / (ROW_COUNT - 1);
    const perspective = Math.max(0, 1 - depth) ** 1.65;
    const halfWidth = width * (0.29 + perspective * 0.37);
    const baseline = height * (0.57 + perspective * 0.36);
    const peakHeight = height * (0.09 + perspective * 0.18);
    const spectrum = getRowSpectrum(rowFrame);
    const points = Array.from({ length: BAND_COUNT }, (_, band) => {
      const firstBin = Math.max(1, Math.floor(BAND_EDGES_HZ[band] * binsPerHz));
      const endBin = Math.max(firstBin + 1, Math.ceil(BAND_EDGES_HZ[band + 1] * binsPerHz));
      let magnitude = 0;
      for (let bin = firstBin; bin < Math.min(endBin, spectrum.length); bin++) {
        magnitude = Math.max(magnitude, spectrum[bin]);
      }
      const energy = Math.min(1, Math.pow(magnitude * (6 + band * 0.24), 0.64));
      const x = width / 2 + (2 * band / (BAND_COUNT - 1) - 1) * halfWidth;
      const y = baseline - energy * peakHeight * amplitude;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return { points, perspective };
  }).reverse();

  const columns = Array.from({ length: BAND_COUNT }, (_, band) =>
    pathFrom(rows.map(row => row.points[band])),
  ).join('');
  const lineWidth = Math.min(width, height) / 720;

  return (
    <svg
      aria-hidden="true"
      data-testid="spectrum-terrain"
      viewBox={`0 0 ${width} ${height}`}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        background: 'linear-gradient(transparent 53%, rgba(8, 17, 19, 0.34) 78%, rgba(8, 17, 19, 0.65))',
      }}
      fill="none"
      strokeLinejoin="round"
    >
      <path d={columns} stroke="#91b9b0" opacity={0.42} strokeWidth={lineWidth} />
      {rows.map(({ points, perspective }, index) => (
        <path
          key={index}
          d={pathFrom(points)}
          stroke={index === rows.length - 1 ? '#ffbf79' : '#b7d6c9'}
          strokeWidth={lineWidth * (0.55 + perspective * 0.65)}
          opacity={0.18 + perspective * 0.65}
        />
      ))}
    </svg>
  );
};

const SpectrumTerrainStandalone: React.FC<SpectrumTerrainProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const audioFrame = Math.max(0, frame + Math.round(props.startSec * fps));
  const { audioData, dataOffsetInSeconds } = useWindowedAudioData({
    src: props.audioSrc,
    frame: audioFrame,
    fps,
    windowInSeconds: 8,
  });
  return (
    <SpectrumTerrainView
      {...props}
      audioData={audioData}
      dataOffsetInSeconds={dataOffsetInSeconds}
    />
  );
};

export const SpectrumTerrain: React.FC<SpectrumTerrainProps> = (props) => {
  const ctx = useAudioAnalysisContext();
  if (ctx && ctx.audioSrc === props.audioSrc && ctx.startSec === props.startSec) {
    return (
      <SpectrumTerrainView
        {...props}
        audioData={ctx.audioData}
        dataOffsetInSeconds={ctx.dataOffsetInSeconds}
      />
    );
  }
  return <SpectrumTerrainStandalone {...props} />;
};
