import { useCallback } from 'react';
import { type MusicSongMatch, type MusicSearchProvider, type SongClip, type SongItem } from '../types/studio';
import { applyClipsToSong, getEffectiveClips, transferClipToken } from '../utils/time';
import { songSearchQuery } from '../utils/songSearch';

import { getSongToken } from './editorIdentity';
import type { StudioActions } from './studioActions';

type Dependencies = Pick<
  StudioActions,
  | 'activeIdxRef'
  | 'activeClipIdx'
  | 'updateSongAt'
  | 'activeViewRef'
  | 'playlistRef'
  | 'autoSearchedTokensRef'
  | 'mediaSyncEpochRef'
  | 'lyricsEpochRef'
  | 'pendingLyricsReloadRef'
  | 'setLyricsLines'
  | 'setLoadingLyrics'
  | 'savePlaylist'
>;
export function useTrackEdits({
  activeIdxRef,
  activeClipIdx,
  updateSongAt,
  activeViewRef,
  playlistRef,
  autoSearchedTokensRef,
  mediaSyncEpochRef,
  lyricsEpochRef,
  pendingLyricsReloadRef,
  setLyricsLines,
  setLoadingLyrics,
  savePlaylist,
}: Dependencies) {
  const updateActiveClip = useCallback(
    (updater: (clip: SongClip, allClips: SongClip[]) => SongClip) => {
      const idx = activeIdxRef.current;
      return updateSongAt(idx, (song) => {
        const clips = getEffectiveClips(song);
        const cIdx = Math.max(0, Math.min(activeClipIdx, clips.length - 1));
        const updated = clips.map((c, i) => (i === cIdx ? transferClipToken(c, updater(c, clips)) : c));
        return applyClipsToSong(song, updated);
      });
    },
    [activeClipIdx, updateSongAt],
  );

  const updateActiveSongField = useCallback(
    <K extends keyof SongItem>(key: K, value: SongItem[K]) => {
      if (key === 'start' || key === 'end') {
        updateActiveClip((clip) => ({ ...clip, [key]: value }));
        return;
      }
      updateSongAt(activeIdxRef.current, (song) => ({ ...song, [key]: value }));
    },
    [updateActiveClip, updateSongAt],
  );

  const bindMusicSong = useCallback(
    async (provider: MusicSearchProvider, match: MusicSongMatch, expectedSong: SongItem) => {
      const idx = activeIdxRef.current;
      const song = playlistRef.current.songs[idx];
      if (activeViewRef.current !== 'song' || !song || getSongToken(song) !== getSongToken(expectedSong))
        return false;

      if (!songSearchQuery(song)) autoSearchedTokensRef.current.add(getSongToken(song));
      mediaSyncEpochRef.current += 1;
      const sameBinding =
        provider === 'qq_music'
          ? song.qq_music_id === match.id
          : !song.qq_music_id && song.netease_id === match.id;
      if (!sameBinding) {
        lyricsEpochRef.current += 1;
        pendingLyricsReloadRef.current = true;
        setLyricsLines([]);
        setLoadingLyrics(false);
      }
      updateSongAt(idx, (current) => ({
        ...current,
        netease_id: provider === 'netease' ? match.id : sameBinding ? current.netease_id : '',
        qq_music_id: provider === 'qq_music' ? match.id : undefined,
        title: match.title,
        artist: match.artist,
        album: match.album,
        cover_url: match.cover_url || (sameBinding ? current.cover_url : ''),
        cover_path: sameBinding ? current.cover_path : '',
        has_cover: sameBinding && current.has_cover,
        ...(!sameBinding
          ? {
              audio_path: '',
              audio_size_mb: 0,
              lyrics_path: '',
              has_audio: false,
              has_lyrics: false,
            }
          : {}),
      }));
      return savePlaylist({ successMessage: '已绑定歌曲' });
    },
    [savePlaylist, updateSongAt],
  );

  const updateClipOverlays = useCallback(
    (update: (layers: NonNullable<SongClip['overlays']>) => NonNullable<SongClip['overlays']>) => {
      updateActiveClip((clip) => ({ ...clip, overlays: update(clip.overlays ?? []) }));
    },
    [updateActiveClip],
  );

  return { updateActiveClip, updateActiveSongField, bindMusicSong, updateClipOverlays };
}
