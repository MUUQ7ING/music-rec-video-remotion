import React from 'react';
import { createSmoothSvgPath } from '@remotion/media-utils';

interface WaveformSource {
  samples: Float32Array;
  sampleRate: number;
  time: number;
}

function waveformGain({ samples, sampleRate, time }: WaveformSource, window: number) {
  const start = Math.max(0, Math.floor((time - window / 2) * sampleRate));
  const end = Math.min(samples.length, Math.ceil((time + window / 2) * sampleRate));
  let sumOfSquares = 0;
  let count = 0;
  for (let index = start; index < end; index += 8) {
    sumOfSquares += samples[index] ** 2;
    count++;
  }
  const rms = Math.sqrt(sumOfSquares / Math.max(1, count));
  return 1 / Math.max(0.085, rms * 1.65);
}

export const AuraWaveform: React.FC<{ source: WaveformSource; width: number }> = ({
  source,
  width,
}) => {
  const height = 310;
  const center = height / 2;
  const gain = waveformGain(source, 0.32);
  const sampleCount = 192;
  const points = Array.from({ length: sampleCount }, (_, index) => {
    const progress = index / (sampleCount - 1);
    const sampleIndex = (source.time + (progress - 0.5) * 0.062) * source.sampleRate;
    const base = Math.floor(sampleIndex);
    const fraction = sampleIndex - base;
    const sample = (source.samples[base] ?? 0) * (1 - fraction) +
      (source.samples[base + 1] ?? 0) * fraction;
    const taper = 0.58 + 0.42 * Math.sin(progress * Math.PI);
    return {
      x: progress * width,
      y: center - Math.tanh(sample * gain * 1.35) * 137 * taper,
    };
  });
  const path = createSmoothSvgPath({ points });

  return (
    <svg aria-hidden="true" data-testid="aura-waveform" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <path d={path} fill="none" stroke="#87c6ff" strokeWidth={16} opacity={0.48} style={{ filter: 'blur(10px)' }} />
      <path d={path} fill="none" stroke="#a5dbe9" strokeWidth={5} opacity={0.64} strokeLinejoin="round" />
      <path d={path} fill="none" stroke="#f0ffff" strokeWidth={2.4} strokeLinejoin="round" />
    </svg>
  );
};

export const HudSpectrum: React.FC<{ spectrum: number[]; sampleRate: number }> = ({
  spectrum,
  sampleRate,
}) => {
  const width = 1200;
  const height = 224;
  const center = height / 2;
  const barCount = 46;
  const lowestHz = 45;
  const highestHz = Math.min(12000, sampleRate / 2);
  const binsPerHz = spectrum.length * 2 / sampleRate;
  const bars = Array.from({ length: barCount }, (_, index) => {
    const start = lowestHz * (highestHz / lowestHz) ** (index / barCount);
    const end = lowestHz * (highestHz / lowestHz) ** ((index + 1) / barCount);
    const first = Math.max(1, Math.round(start * binsPerHz));
    const last = Math.min(spectrum.length, Math.max(first + 1, Math.round(end * binsPerHz)));
    let peak = 0;
    for (let bin = first; bin < last; bin++) {
      peak = Math.max(peak, spectrum[bin]);
    }
    const tilt = 1 + index / (barCount - 1) * 1.4;
    const drive = Math.max(0, peak * tilt - 0.002) * 20;
    const level = drive / (1 + drive);
    return { x: (index + 0.5) * width / barCount, extent: 2 + level * (center - 10) };
  });
  const upper = bars.map(({ x, extent }) => `M${x},${center - 3}V${(center - 3 - extent).toFixed(1)}`).join('');
  const lower = bars.map(({ x, extent }) => `M${x},${center + 3}V${(center + 3 + extent).toFixed(1)}`).join('');

  return (
    <svg
      aria-hidden="true"
      data-testid="hud-spectrum"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ position: 'absolute', left: '50%', bottom: 218, transform: 'translateX(-50%)', pointerEvents: 'none' }}
    >
      <path d={`M0,44H${width}M0,${center}H${width}M0,180H${width}`} stroke="#38bdf8" strokeOpacity={0.34} strokeDasharray="4 8" />
      <path d={upper + lower} fill="none" stroke="#38bdf8" strokeWidth={10} opacity={0.35} style={{ filter: 'blur(7px)' }} />
      <path d={upper} fill="none" stroke="#7fe9ff" strokeWidth={5} opacity={0.9} />
      <path d={lower} fill="none" stroke="#749fff" strokeWidth={5} opacity={0.67} />
    </svg>
  );
};
