import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analyzeBeats, getBeats } from '../api/client';
import { type BeatMap, type SongClip } from '../types/studio';
import { applyClipsToSong, getEffectiveClips, parseSec, transferClipToken } from '../utils/time';
import { alignJunction } from '../../../remotion/src/utils/beatAlign';
import { expandPlaylistSegments } from '../../../remotion/src/utils/segments';

import { getSongToken, transferSongToken, findSongIndexByToken } from './editorIdentity';
import type { StudioActions } from './studioActions';

type Dependencies = Pick<
  StudioActions,
  | 'activeView'
  | 'activeSong'
  | 'activeIdx'
  | 'playlist'
  | 'activeIdxRef'
  | 'playlistRef'
  | 'mediaSyncEpochRef'
  | 'committedMediaSyncEpochRef'
  | 'executeSave'
  | 'savedPlaylistRef'
  | 'updateSongAt'
  | 'notify'
  | 'notifyError'
  | 'saveChainRef'
  | 'formatClipSec'
  | 'commitPlaylist'
  | 'historyStore'
>;

export function useBeatAlignment({
  activeView,
  activeSong,
  activeIdx,
  playlist,
  activeIdxRef,
  playlistRef,
  mediaSyncEpochRef,
  committedMediaSyncEpochRef,
  executeSave,
  savedPlaylistRef,
  updateSongAt,
  notify,
  notifyError,
  saveChainRef,
  formatClipSec,
  commitPlaylist,
  historyStore,
}: Dependencies) {
  const [beatMapState, setBeatMapState] = useState<{ key: string; map: BeatMap | null }>({
    key: '',
    map: null,
  });
  const [beatVersion, setBeatVersion] = useState(0);
  const [analyzingBeats, setAnalyzingBeats] = useState(false);
  const beatMapCacheRef = useRef<Map<string, BeatMap | null>>(new Map());
  const activeBeatKey = useMemo(() => {
    if (activeView !== 'song' || !activeSong || activeIdx < 0) return '';
    const projectId = String(playlist.project_id ?? 'default');
    const songKey = activeSong.song_id || String(activeIdx);
    return `${projectId}:${songKey}:${activeSong.beat_path || ''}:${activeSong.has_beat ? 1 : 0}:${activeSong.bpm ?? ''}:${activeSong.beat_shift || 0}:${beatVersion}`;
  }, [activeIdx, activeSong, activeView, beatVersion, playlist.project_id]);

  const activeBeatMap = activeBeatKey && beatMapState.key === activeBeatKey ? beatMapState.map : null;

  useEffect(() => {
    if (!activeBeatKey || !activeSong || activeIdx < 0) return;
    if (!activeSong.has_beat && !activeSong.beat_path) {
      setBeatMapState({ key: activeBeatKey, map: null });
      return;
    }
    if (beatMapCacheRef.current.has(activeBeatKey)) {
      setBeatMapState({ key: activeBeatKey, map: beatMapCacheRef.current.get(activeBeatKey) ?? null });
      return;
    }
    const controller = new AbortController();
    getBeats(activeIdx, controller.signal)
      .then((map) => {
        if (controller.signal.aborted) return;
        beatMapCacheRef.current.set(activeBeatKey, map);
        setBeatMapState({ key: activeBeatKey, map });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setBeatMapState({ key: activeBeatKey, map: null });
      });
    return () => controller.abort();
  }, [activeBeatKey, activeIdx, activeSong]);

  const reanalyzeBeats = useCallback(
    async (opts?: { bpm?: number | null; beat_shift?: number }): Promise<BeatMap | null> => {
      const idx = activeIdxRef.current;
      const targetSong = (playlistRef.current.songs || [])[idx];
      if (idx < 0 || !targetSong) return null;
      const projectId = String(playlistRef.current.project_id ?? 'default');
      const songToken = getSongToken(targetSong);
      setAnalyzingBeats(true);
      let result: BeatMap | null = null;
      const runAnalyze = async () => {
        try {
          if (
            mediaSyncEpochRef.current > committedMediaSyncEpochRef.current &&
            !(await executeSave({ silent: true }))
          )
            return;
          const syncedIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
          const boundSong = playlistRef.current.songs[syncedIdx];
          if (!boundSong || String(playlistRef.current.project_id ?? 'default') !== projectId) return;
          const data = await analyzeBeats(syncedIdx, opts);
          result = data;
          const currentIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
          const currentSong = playlistRef.current.songs[currentIdx];
          if (!currentSong || String(playlistRef.current.project_id ?? 'default') !== projectId) return;
          const nextBpm =
            opts?.bpm !== undefined ? opts.bpm : data.bpm > 0 ? data.bpm : (currentSong.bpm ?? null);
          const nextShift = opts?.beat_shift !== undefined ? opts.beat_shift : currentSong.beat_shift || 0;
          const nextHasBeat = data.beats.length > 0 || Boolean(currentSong.has_beat);
          const saved = savedPlaylistRef.current;
          if (saved && String(saved.project_id ?? 'default') === projectId) {
            savedPlaylistRef.current = {
              ...saved,
              songs: saved.songs.map((song, sIdx) =>
                (currentSong.song_id ? song.song_id === currentSong.song_id : sIdx === currentIdx)
                  ? { ...song, bpm: nextBpm, beat_shift: nextShift }
                  : song,
              ),
            };
          }
          updateSongAt(
            currentIdx,
            (song) => ({
              ...song,
              bpm: nextBpm,
              beat_shift: nextShift,
              has_beat: nextHasBeat,
            }),
            false,
          );
          beatMapCacheRef.current.clear();
          setBeatVersion((v) => {
            const nextVersion = v + 1;
            const songKey = currentSong.song_id || String(currentIdx);
            const nextKey = `${projectId}:${songKey}:${currentSong.beat_path || ''}:${nextHasBeat ? 1 : 0}:${nextBpm ?? ''}:${nextShift}:${nextVersion}`;
            beatMapCacheRef.current.set(nextKey, data);
            if (activeIdxRef.current === currentIdx) {
              setBeatMapState({ key: nextKey, map: data });
            }
            return nextVersion;
          });
          if (data.bpm > 0) {
            notify(`节拍分析完成 · ${data.bpm.toFixed(1)} BPM`, 'success');
          } else {
            notify('节拍分析完成', 'success');
          }
        } catch (err) {
          notifyError(err instanceof Error ? err.message : '节拍分析失败');
        } finally {
          setAnalyzingBeats(false);
        }
      };
      const queued = saveChainRef.current.then(runAnalyze, runAnalyze);
      saveChainRef.current = queued;
      await queued;
      return result;
    },
    [executeSave, notify, notifyError, updateSongAt],
  );

  const loadSongBeatMap = useCallback(
    async (songIndex: number): Promise<BeatMap | null> => {
      const current = playlistRef.current;
      const song = (current.songs || [])[songIndex];
      if (!song || (!song.has_beat && !song.beat_path)) return null;
      const projectId = String(current.project_id ?? 'default');
      const songKey = song.song_id || String(songIndex);
      const cacheKey = `${projectId}:${songKey}:${song.beat_path || ''}:${song.has_beat ? 1 : 0}:${song.bpm ?? ''}:${song.beat_shift || 0}:${beatVersion}`;
      if (beatMapCacheRef.current.has(cacheKey)) {
        return beatMapCacheRef.current.get(cacheKey) ?? null;
      }
      try {
        const map = await getBeats(songIndex);
        beatMapCacheRef.current.set(cacheKey, map);
        return map;
      } catch {
        return null;
      }
    },
    [beatVersion],
  );

  const alignSegmentJunction = useCallback(
    async (junctionSegmentIndex: number): Promise<boolean> => {
      const current = playlistRef.current;
      const fps = current.fps || 60;
      const segments = expandPlaylistSegments(current, fps);
      const segA = segments[junctionSegmentIndex];
      const segB = segments[junctionSegmentIndex + 1];
      if (!segA || !segB || segA.blackAfterFrames > 0) return false;

      const [beatMapA, beatMapB] = await Promise.all([
        loadSongBeatMap(segA.songIndex),
        segB.songIndex === segA.songIndex ? loadSongBeatMap(segA.songIndex) : loadSongBeatMap(segB.songIndex),
      ]);
      if (!beatMapA && !beatMapB) {
        notify('当前交接曲目暂无节拍地图');
        return false;
      }

      const latest = playlistRef.current;
      if (latest !== current) {
        notify('歌单已更新，请重新对拍');
        return false;
      }
      const songs = latest.songs || [];
      const songA = songs[segA.songIndex];
      const songB = songs[segB.songIndex];
      if (!songA || !songB) return false;

      const clipsA = getEffectiveClips(songA);
      const clipsB = segB.songIndex === segA.songIndex ? clipsA : getEffectiveClips(songB);
      const clipA = clipsA[segA.clipIndex];
      const clipB = clipsB[segB.clipIndex];
      if (!clipA || !clipB) return false;

      const style = segA.overlayAfterFrames > 0 ? segA.overlayAfterStyle : segA.transitionAfterStyle;
      const { aEnd, bStart } = alignJunction(
        clipA,
        clipB,
        beatMapA,
        beatMapB,
        style,
        segA.transitionAfterFrames,
        fps,
      );

      const prevAEnd = parseSec(clipA.end);
      const prevBStart = parseSec(clipB.start);
      const nextAEnd = formatClipSec(aEnd);
      const nextBStart = formatClipSec(bStart);
      if (clipA.end === nextAEnd && clipB.start === nextBStart) {
        notify('该交接点已对齐强拍');
        return true;
      }

      const nextSongs = songs.map((song, idx) => {
        if (idx === segA.songIndex && idx === segB.songIndex) {
          const updated = clipsA.map((c, cIdx) => {
            if (cIdx === segA.clipIndex) return transferClipToken(c, { ...c, end: nextAEnd });
            if (cIdx === segB.clipIndex) return transferClipToken(c, { ...c, start: nextBStart });
            return c;
          });
          return transferSongToken(song, applyClipsToSong(song, updated));
        }
        if (idx === segA.songIndex) {
          const updated = clipsA.map((c, cIdx) =>
            cIdx === segA.clipIndex ? transferClipToken(c, { ...c, end: nextAEnd }) : c,
          );
          return transferSongToken(song, applyClipsToSong(song, updated));
        }
        if (idx === segB.songIndex) {
          const updated = clipsB.map((c, cIdx) =>
            cIdx === segB.clipIndex ? transferClipToken(c, { ...c, start: nextBStart }) : c,
          );
          return transferSongToken(song, applyClipsToSong(song, updated));
        }
        return song;
      });

      const fmtDelta = (d: number) => `${d >= 0 ? '+' : ''}${d.toFixed(2)}s`;
      commitPlaylist({ ...latest, songs: nextSongs }, true);
      notify(
        `已对拍：${songA.title} → ${songB.title}（A尾 ${fmtDelta(aEnd - prevAEnd)} · B头 ${fmtDelta(bStart - prevBStart)}）`,
        'success',
      );
      return true;
    },
    [commitPlaylist, formatClipSec, loadSongBeatMap, notify],
  );

  const alignAllJunctions = useCallback(async (): Promise<number> => {
    const initial = playlistRef.current;
    const fps = initial.fps || 60;
    const segments = expandPlaylistSegments(initial, fps);
    if (segments.length < 2) return 0;

    const uniqueSongIndices = Array.from(new Set(segments.map((s) => s.songIndex)));
    const loadedMaps = await Promise.all(
      uniqueSongIndices.map(async (songIdx) => [songIdx, await loadSongBeatMap(songIdx)] as const),
    );
    const beatMaps = new Map<number, BeatMap | null>(loadedMaps);

    const latest = playlistRef.current;
    const songs = latest.songs || [];
    if (latest !== initial) {
      notify('歌单已更新，请重新对拍');
      return 0;
    }
    const clipsBySong = new Map<number, SongClip[]>();
    const getSongClips = (songIdx: number): SongClip[] => {
      let list = clipsBySong.get(songIdx);
      if (!list) {
        list = getEffectiveClips(songs[songIdx]);
        clipsBySong.set(songIdx, list);
      }
      return list;
    };

    let alignedCount = 0;
    let changed = false;

    for (let i = 0; i < segments.length - 1; i++) {
      const segA = segments[i];
      const segB = segments[i + 1];
      if (!segA || !segB || segA.blackAfterFrames > 0) continue;
      const beatMapA = beatMaps.get(segA.songIndex) ?? null;
      const beatMapB = beatMaps.get(segB.songIndex) ?? null;
      if (!beatMapA && !beatMapB) continue;

      const clipsA = getSongClips(segA.songIndex);
      const clipsB = getSongClips(segB.songIndex);
      const clipA = clipsA[segA.clipIndex];
      const clipB = clipsB[segB.clipIndex];
      if (!clipA || !clipB) continue;

      const style = segA.overlayAfterFrames > 0 ? segA.overlayAfterStyle : segA.transitionAfterStyle;
      const { aEnd, bStart } = alignJunction(
        clipA,
        clipB,
        beatMapA,
        beatMapB,
        style,
        segA.transitionAfterFrames,
        fps,
      );

      const nextAEnd = formatClipSec(aEnd);
      const nextBStart = formatClipSec(bStart);
      alignedCount += 1;
      if (clipA.end !== nextAEnd) {
        clipsA[segA.clipIndex] = transferClipToken(clipA, { ...clipA, end: nextAEnd });
        changed = true;
      }
      if (clipB.start !== nextBStart) {
        clipsB[segB.clipIndex] = transferClipToken(clipB, { ...clipB, start: nextBStart });
        changed = true;
      }
    }

    if (alignedCount === 0) {
      notify('没有可对拍的交接（请先确保曲目已生成节拍地图）');
      return 0;
    }

    if (changed) {
      const nextSongs = songs.map((song, idx) => {
        const updatedClips = clipsBySong.get(idx);
        return updatedClips ? transferSongToken(song, applyClipsToSong(song, updatedClips)) : song;
      });
      historyStore.beginTransaction();
      commitPlaylist({ ...latest, songs: nextSongs }, true);
      historyStore.commitTransaction();
    }

    notify(`已完成 ${alignedCount} 处交接对拍`, 'success');
    return alignedCount;
  }, [commitPlaylist, formatClipSec, historyStore, loadSongBeatMap, notify]);

  return {
    activeBeatMap,
    reanalyzeBeats,
    alignSegmentJunction,
    alignAllJunctions,
    beatVersion,
    analyzingBeats,
  };
}
