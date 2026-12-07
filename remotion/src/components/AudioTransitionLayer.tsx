import React, { useEffect, useMemo, useState } from 'react';
import { Audio, Sequence, continueRender, delayRender } from 'remotion';
import type { PlaylistConfig } from '../types';
import type { ExpandedSegment } from '../utils/segments';
import {
  getAudioTransitionWindowSec,
  getSongJunctionEndSec,
  getSongJunctionStartSec,
  junctionCacheKey,
  resolveAudioTransitionMode,
  stemIdForSong,
  type AudioTransitionManifest,
  type AudioTransitionManifestEntry,
  type AudioTransitionMode,
  type SegmentAudioTransitionCue,
} from '../utils/audioTransitions';
import { resolveAssetUrl } from '../utils/time';

export interface ResolvedAudioJunction {
  key: string;
  outgoingSegmentIndex: number;
  incomingSegmentIndex: number;
  mode: AudioTransitionMode;
  from: number;
  durationInFrames: number;
  revealFrame: number;
  asset?: AudioTransitionManifestEntry;
  assetUrl?: string;
}

export function useAudioTransitionManifest(mediaBaseUrl?: string, enabled = true): AudioTransitionManifest | null {
  const [manifest, setManifest] = useState<AudioTransitionManifest | null>(null);
  const manifestUrl = useMemo(
    () => (enabled ? resolveAssetUrl('processed/audio_transitions/manifest.json', mediaBaseUrl) : ''),
    [enabled, mediaBaseUrl],
  );

  useEffect(() => {
    if (!manifestUrl) {
      setManifest(null);
      return;
    }
    let cancelled = false;
    const handle = delayRender(`load-audio-transitions-manifest`);
    fetch(manifestUrl)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AudioTransitionManifest | null) => {
        if (!cancelled) {
          setManifest(data && typeof data === 'object' && data.entries ? data : null);
        }
      })
      .catch(() => {
        if (!cancelled) setManifest(null);
      })
      .finally(() => {
        continueRender(handle);
      });
    return () => {
      cancelled = true;
    };
  }, [manifestUrl]);

  return manifest;
}

export function resolvePlaylistAudioJunctions(
  segments: ExpandedSegment[],
  playlist: PlaylistConfig,
  fps: number,
  manifest: AudioTransitionManifest | null,
  mediaBaseUrl?: string,
): {
  junctions: ResolvedAudioJunction[];
  cuesBySegment: Map<number, SegmentAudioTransitionCue>;
} {
  const safeFps = Math.max(1, fps);
  const globalAudioStyle = playlist.transition?.audio_style ?? 'equal_power';
  const legacyBassSwap = Boolean(playlist.transition?.bass_swap);
  const junctions: ResolvedAudioJunction[] = [];
  const cuesBySegment = new Map<number, SegmentAudioTransitionCue>();

  const ensureCue = (segIdx: number): SegmentAudioTransitionCue => {
    let cue = cuesBySegment.get(segIdx);
    if (!cue) {
      cue = {};
      cuesBySegment.set(segIdx, cue);
    }
    return cue;
  };

  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    const next = segments[i + 1];
    if (!next || next.songIndex === seg.songIndex) continue;
    if (seg.blackAfterFrames > 0) continue;

    const requestedRaw = next.song.audio_transition && next.song.audio_transition !== 'inherit'
      ? next.song.audio_transition
      : globalAudioStyle;

    let mode = resolveAudioTransitionMode(
      next.song.audio_transition,
      globalAudioStyle,
      {
        outBpm: seg.song.bpm ?? null,
        inBpm: next.song.bpm ?? null,
        legacyBassSwap,
      },
    );

    const outEndSec = getSongJunctionEndSec(seg.song);
    const inStartSec = getSongJunctionStartSec(next.song);
    const windowSec = getAudioTransitionWindowSec(playlist, seg.song, safeFps);
    const revealFrame =
      seg.revealFrame !== null
        ? Math.max(0, Math.round(seg.revealFrame))
        : Math.max(0, Math.round(seg.startFrame + seg.durationFrames - seg.transitionAfterFrames / 2));

    const outSid = stemIdForSong(seg.song);
    const inSid = stemIdForSong(next.song);
    let key = junctionCacheKey(outSid, inSid, outEndSec, inStartSec, mode, windowSec);
    let asset = manifest?.entries?.[key];
    if (!asset && requestedRaw === 'auto' && manifest?.entries) {
      const prefix = `${outSid}__${inSid}__${Math.round(outEndSec * 1000)}__${Math.round(inStartSec * 1000)}__`;
      const matchedKey = Object.keys(manifest.entries).find((k) => k.startsWith(prefix));
      if (matchedKey) {
        key = matchedKey;
        asset = manifest.entries[matchedKey];
        mode = asset.mode;
      }
    }
    const assetUrl = asset ? resolveAssetUrl(asset.path, mediaBaseUrl) : undefined;
    const hasAsset = Boolean(asset && assetUrl);

    if (mode === 'beat_cut') {
      const outCue = ensureCue(i);
      outCue.outMode = 'beat_cut';
      outCue.outDryEndFrame = Math.max(0, revealFrame - seg.startFrame);
      const inCue = ensureCue(i + 1);
      inCue.inMode = 'beat_cut';
      inCue.inDryStartFrame = Math.max(0, revealFrame - next.startFrame);
    } else if (mode === 'echo_out' && hasAsset && asset) {
      const tailFrames = Math.max(1, Math.round(asset.duration_sec * safeFps));
      const outCue = ensureCue(i);
      outCue.outMode = 'echo_out';
      outCue.outHasAsset = true;
      outCue.outDryEndFrame = Math.max(0, revealFrame - seg.startFrame);
      const inCue = ensureCue(i + 1);
      inCue.inMode = 'echo_out';
      inCue.inHasAsset = true;
      inCue.inDryStartFrame = Math.max(0, revealFrame - next.startFrame);
      junctions.push({
        key,
        outgoingSegmentIndex: i,
        incomingSegmentIndex: i + 1,
        mode,
        from: revealFrame,
        durationInFrames: tailFrames,
        revealFrame,
        asset,
        assetUrl,
      });
    } else if ((mode === 'filter_sweep' || mode === 'bass_swap') && hasAsset && asset) {
      const bridgeFrames = Math.max(1, Math.round(asset.duration_sec * safeFps));
      const bridgeStart = Math.max(0, seg.startFrame + seg.durationFrames - bridgeFrames);
      const bridgeEnd = bridgeStart + bridgeFrames;
      const outCue = ensureCue(i);
      outCue.outMode = mode;
      outCue.outHasAsset = true;
      outCue.outDryEndFrame = Math.max(0, bridgeStart - seg.startFrame);
      const inCue = ensureCue(i + 1);
      inCue.inMode = mode;
      inCue.inHasAsset = true;
      inCue.inDryStartFrame = Math.max(0, bridgeEnd - next.startFrame);
      junctions.push({
        key,
        outgoingSegmentIndex: i,
        incomingSegmentIndex: i + 1,
        mode,
        from: bridgeStart,
        durationInFrames: bridgeFrames,
        revealFrame,
        asset,
        assetUrl,
      });
    }
  }

  return { junctions, cuesBySegment };
}

export const AudioTransitionLayer: React.FC<{
  junctions: ResolvedAudioJunction[];
  fps: number;
  meterMix?: boolean;
}> = ({ junctions, fps, meterMix }) => {
  if (junctions.length === 0) return null;
  const microFade = Math.max(1, Math.round(0.015 * Math.max(1, fps)));

  return (
    <>
      {junctions.map((j) => {
        if (!j.assetUrl) return null;
        const makeVolume = (frame: number): number => {
          let gain = 1;
          if (j.asset?.kind === 'bridge') {
            if (frame < microFade) {
              gain *= Math.sin(((frame / microFade) * Math.PI) / 2);
            }
            const rem = j.durationInFrames - 1 - frame;
            if (rem < microFade) {
              gain *= Math.sin(((Math.max(0, rem) / microFade) * Math.PI) / 2);
            }
          }
          return gain;
        };
        return (
          <Sequence
            key={j.key}
            from={j.from}
            durationInFrames={j.durationInFrames}
            layout="none"
          >
            <Audio src={j.assetUrl} volume={makeVolume} useWebAudioApi={meterMix} />
          </Sequence>
        );
      })}
    </>
  );
};
