import { createCandidateStore } from './candidateStore';
import { remapIndexRecordByIndexMap } from './editorIdentity';
import { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { scoutCandidatesApi, searchCandidatesApi } from '../api/client';
import { type CandidatePlatform } from '../types/studio';
import { getDirectVideoUrl, songSearchQuery } from '../utils/songSearch';

import { getSongToken, findSongIndexByToken } from './editorIdentity';
import type { StudioActions } from './studioActions';

export function useCandidateCache() {
  const [candidateStore] = useState(createCandidateStore);
  const autoSearchedTokensRef = useRef<Set<symbol>>(new Set());
  const searchEpochByTokenRef = useRef<Map<symbol, number>>(new Map());
  const remapCandidateCaches = useCallback(
    (indexMap: Map<number, number>) => {
      candidateStore.remap((record) => remapIndexRecordByIndexMap(record, indexMap));
    },
    [candidateStore],
  );

  return { candidateStore, autoSearchedTokensRef, searchEpochByTokenRef, remapCandidateCaches };
}

type Dependencies = Pick<
  StudioActions,
  | 'activeIdx'
  | 'fullEdit'
  | 'activeTab'
  | 'activeView'
  | 'activeIdxRef'
  | 'candidateStore'
  | 'playlistRef'
  | 'autoSearchedTokensRef'
  | 'searchEpochByTokenRef'
  | 'setSourceGalleryOpen'
  | 'notifyError'
  | 'notify'
  | 'activeSong'
  | 'activeSourceMode'
  | 'sourceGalleryOpen'
  | 'activeMediaUrl'
>;

export function useCandidateSearch({
  activeIdx,
  fullEdit,
  activeTab,
  activeView,
  activeIdxRef,
  candidateStore,
  playlistRef,
  autoSearchedTokensRef,
  searchEpochByTokenRef,
  setSourceGalleryOpen,
  notifyError,
  notify,
  activeSong,
  activeSourceMode,
  sourceGalleryOpen,
  activeMediaUrl,
}: Dependencies) {
  const setCustomQuery = useCallback(
    (q: string) => {
      const idx = activeIdxRef.current;
      candidateStore.setEntry('queries', idx, q);
    },
    [candidateStore],
  );

  const searchCandidates = useCallback(
    async (idx = activeIdxRef.current) => {
      const song = (playlistRef.current.songs || [])[idx];
      if (!song) return;
      const query = (candidateStore.getSnapshot().queries[idx] ?? songSearchQuery(song)).trim();
      if (!query || getDirectVideoUrl(query)) return;
      const songToken = getSongToken(song);
      autoSearchedTokensRef.current.add(songToken);
      const epoch = (searchEpochByTokenRef.current.get(songToken) || 0) + 1;
      searchEpochByTokenRef.current.set(songToken, epoch);
      setSourceGalleryOpen(true);
      const platform = candidateStore.getSnapshot().platforms[idx] || 'all';
      candidateStore.setEntry('queries', idx, query);
      candidateStore.setEntry('loading', idx, true);
      try {
        const data = await searchCandidatesApi(query, platform, 12);
        const currentIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
        if (currentIdx >= 0 && searchEpochByTokenRef.current.get(songToken) === epoch) {
          candidateStore.setEntry('candidates', currentIdx, data.candidates || []);
        }
      } catch {
        const currentIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
        if (currentIdx >= 0 && searchEpochByTokenRef.current.get(songToken) === epoch) {
          notifyError('候选检索失败');
        }
      } finally {
        const currentIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
        if (currentIdx >= 0 && searchEpochByTokenRef.current.get(songToken) === epoch) {
          candidateStore.setEntry('loading', currentIdx, false);
        }
      }
    },
    [candidateStore, notifyError],
  );

  const scoutCandidates = useCallback(
    async (idx = activeIdxRef.current) => {
      const song = (playlistRef.current.songs || [])[idx];
      if (!song) return;
      const rawQuery = (candidateStore.getSnapshot().queries[idx] ?? '').trim();
      const customQuery = getDirectVideoUrl(rawQuery) ? '' : rawQuery;
      const songToken = getSongToken(song);
      autoSearchedTokensRef.current.add(songToken);
      const epoch = (searchEpochByTokenRef.current.get(songToken) || 0) + 1;
      searchEpochByTokenRef.current.set(songToken, epoch);
      setSourceGalleryOpen(true);
      const platform = candidateStore.getSnapshot().platforms[idx] || 'all';
      candidateStore.setEntry('loading', idx, true);
      try {
        const data = await scoutCandidatesApi({
          index: idx,
          title: song.title,
          artist: song.artist,
          query: customQuery,
          platform,
          limit: 10,
        });
        const currentIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
        if (currentIdx >= 0 && searchEpochByTokenRef.current.get(songToken) === epoch) {
          candidateStore.setEntry('candidates', currentIdx, data.candidates || []);
          const modeLabel = data.mode?.startsWith('cli_')
            ? `本地订阅 CLI (${data.mode.replace('cli_', '').replace('_vlm', ' 视觉总览')}) 核验完成`
            : data.mode === 'agent_vlm'
              ? 'VLM 导播总览图视觉核验完成'
              : data.mode === 'agent_llm'
                ? 'LLM 智能排序完成'
                : '快照动态度与规则核验完成';
          notify(`AI 寻片：${modeLabel}`, 'success');
        }
      } catch (err) {
        const currentIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
        if (currentIdx >= 0 && searchEpochByTokenRef.current.get(songToken) === epoch) {
          notifyError(err instanceof Error ? err.message : 'AI 寻片失败');
        }
      } finally {
        const currentIdx = findSongIndexByToken(playlistRef.current.songs || [], songToken);
        if (currentIdx >= 0 && searchEpochByTokenRef.current.get(songToken) === epoch) {
          candidateStore.setEntry('loading', currentIdx, false);
        }
      }
    },
    [candidateStore, notify, notifyError],
  );

  const openCandidateGallery = useCallback(() => {
    setSourceGalleryOpen(true);
    const idx = activeIdxRef.current;
    if (
      idx >= 0 &&
      candidateStore.getSnapshot().candidates[idx] === undefined &&
      !candidateStore.getSnapshot().loading[idx]
    ) {
      searchCandidates(idx);
    }
  }, [candidateStore, searchCandidates]);

  const setPlatform = useCallback(
    (platform: CandidatePlatform) => {
      const idx = activeIdxRef.current;
      if (!playlistRef.current.songs[idx]) return;
      candidateStore.setEntry('platforms', idx, platform);
      setSourceGalleryOpen(true);
      void searchCandidates(idx);
    },
    [candidateStore, searchCandidates],
  );

  const showCandidateGallery = useMemo(() => {
    if (!activeSong || activeSourceMode !== 'video_url') return false;
    if (sourceGalleryOpen) return true;
    return !activeSong.youtube_url && !activeSong.has_file;
  }, [activeSong, activeSourceMode, sourceGalleryOpen]);

  const sourceCanPlayVideo = useMemo(() => {
    if (!activeSong || !activeMediaUrl) return false;
    const downloadedUrl = activeSong.media_by_source?.video_url?.source_url;
    return (
      activeSourceMode !== 'video_url' || downloadedUrl == null || downloadedUrl === activeSong.youtube_url
    );
  }, [activeMediaUrl, activeSong, activeSourceMode]);

  useEffect(() => {
    if (
      !fullEdit &&
      activeView === 'song' &&
      activeTab === 'source' &&
      activeIdx >= 0 &&
      activeSourceMode === 'video_url' &&
      activeSong &&
      songSearchQuery(activeSong) &&
      !activeSong.youtube_url &&
      !activeSong.has_file
    ) {
      const songToken = getSongToken(activeSong);
      if (
        !autoSearchedTokensRef.current.has(songToken) &&
        candidateStore.getSnapshot().candidates[activeIdx] === undefined &&
        !candidateStore.getSnapshot().loading[activeIdx]
      ) {
        searchCandidates(activeIdx);
      }
    }
  }, [
    activeIdx,
    activeSong,
    activeSourceMode,
    activeTab,
    activeView,
    candidateStore,
    fullEdit,
    searchCandidates,
  ]);

  return {
    searchCandidates,
    setCustomQuery,
    openCandidateGallery,
    setPlatform,
    scoutCandidates,
    showCandidateGallery,
    sourceCanPlayVideo,
  };
}
