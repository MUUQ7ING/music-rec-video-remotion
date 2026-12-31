import { type HudStyleParams, type PlaylistConfig, type SongItem } from '../types/studio';
import { getClipToken, transferClipToken } from '../utils/time';
import type { HudScope } from './hudPreset';
import { type FxSelection } from './fxPreset';

function matchSongsByPriority(sourceSongs: SongItem[], targetSongs: SongItem[]): Array<SongItem | null> {
  const matches: Array<SongItem | null> = new Array(sourceSongs.length).fill(null);
  const used = new Set<SongItem>();
  const bySongId = new Map(targetSongs.map((song) => [song.song_id, song]));

  for (let idx = 0; idx < sourceSongs.length; idx++) {
    const id = sourceSongs[idx].song_id;
    const match = id ? bySongId.get(id) : undefined;
    if (match) {
      matches[idx] = match;
      used.add(match);
    }
  }

  for (let idx = 0; idx < sourceSongs.length; idx++) {
    const src = sourceSongs[idx];
    if (matches[idx] || src.song_id || !src.netease_id) continue;
    const byId = targetSongs.find((s) => !used.has(s) && s.netease_id && s.netease_id === src.netease_id);
    if (byId) {
      matches[idx] = byId;
      used.add(byId);
    }
  }

  for (let idx = 0; idx < sourceSongs.length; idx++) {
    if (matches[idx] || sourceSongs[idx].song_id) continue;
    const src = sourceSongs[idx];
    const sameIdx = targetSongs[idx];
    if (sameIdx && !used.has(sameIdx) && sameIdx.title === src.title && sameIdx.artist === src.artist) {
      matches[idx] = sameIdx;
      used.add(sameIdx);
    }
  }

  for (let idx = 0; idx < sourceSongs.length; idx++) {
    if (matches[idx] || sourceSongs[idx].song_id) continue;
    const src = sourceSongs[idx];
    const byTitle = targetSongs.find((s) => !used.has(s) && s.title === src.title && s.artist === src.artist);
    if (byTitle) {
      matches[idx] = byTitle;
      used.add(byTitle);
    }
  }

  for (let idx = 0; idx < sourceSongs.length; idx++) {
    if (matches[idx] || sourceSongs[idx].song_id) continue;
    const sameIdx = targetSongs[idx];
    if (sameIdx && !used.has(sameIdx)) {
      matches[idx] = sameIdx;
      used.add(sameIdx);
    }
  }

  return matches;
}

const songTokenMap = new WeakMap<SongItem, symbol>();

export function getSongToken(song: SongItem): symbol {
  let tok = songTokenMap.get(song);
  if (!tok) {
    tok = Symbol('song');
    songTokenMap.set(song, tok);
  }
  return tok;
}

export function transferSongToken(fromSong: SongItem, toSong: SongItem): SongItem {
  if (fromSong !== toSong) {
    const tok = getSongToken(fromSong);
    songTokenMap.set(toSong, tok);
  }
  return toSong;
}

export function findSongIndexByToken(songs: SongItem[], token: symbol): number {
  return songs.findIndex((s) => getSongToken(s) === token);
}

export function editSongByToken(
  current: PlaylistConfig,
  selection: FxSelection,
  update: (song: SongItem, clipIndex: number | null) => SongItem,
): PlaylistConfig | null {
  const index = findSongIndexByToken(current.songs, selection.song);
  const song = current.songs[index];
  if (!song) return null;
  const clipIndex =
    selection.clip === null ? null : song.clips.findIndex((clip) => getClipToken(clip) === selection.clip);
  if (clipIndex === -1) return null;
  const songs = [...current.songs];
  songs[index] = transferSongToken(song, update(song, clipIndex));
  return { ...current, songs };
}

export function patchHud(
  current: PlaylistConfig,
  scope: HudScope,
  style: HudStyleParams | undefined,
  token: symbol | null,
) {
  if (scope === 'global') return { ...current, hud_style: style };
  return token === null
    ? null
    : editSongByToken(current, { song: token, clip: null }, (song) => ({ ...song, hud_style: style }));
}

export function transferMatchedTokens(prevSongs: SongItem[], nextSongs: SongItem[]): Map<number, number> {
  const matches = matchSongsByPriority(prevSongs, nextSongs);
  const nextIndexBySong = new Map<SongItem, number>();
  nextSongs.forEach((song, idx) => {
    nextIndexBySong.set(song, idx);
  });
  const indexMap = new Map<number, number>();
  prevSongs.forEach((prevSong, idx) => {
    const matched = matches[idx];
    if (matched) {
      transferSongToken(prevSong, matched);
      const prevClips = prevSong.clips || [];
      const nextClips = matched.clips || [];
      const byId = new Map(prevClips.map((clip) => [clip.clip_id, clip]));
      nextClips.forEach((clip, index) => {
        const previous = clip.clip_id ? byId.get(clip.clip_id) : prevClips[index];
        if (previous) transferClipToken(previous, clip);
      });
      const nextIdx = nextIndexBySong.get(matched);
      if (nextIdx !== undefined) {
        indexMap.set(idx, nextIdx);
      }
    }
  });
  return indexMap;
}

export function remapIndexRecordByIndexMap<T>(
  rec: Record<number, T>,
  indexMap: Map<number, number>,
): Record<number, T> {
  const next: Record<number, T> = {};
  for (const [rawKey, val] of Object.entries(rec)) {
    const k = Number(rawKey);
    if (!Number.isInteger(k)) continue;
    const mapped = indexMap.get(k);
    if (mapped !== undefined) {
      next[mapped] = val;
    }
  }
  return next;
}

export function remapIndexRecordOnDelete<T>(rec: Record<number, T>, deletedIdx: number): Record<number, T> {
  const next: Record<number, T> = {};
  for (const [rawKey, val] of Object.entries(rec)) {
    const k = Number(rawKey);
    if (!Number.isInteger(k) || k === deletedIdx) continue;
    next[k > deletedIdx ? k - 1 : k] = val;
  }
  return next;
}

// Focus follows a surviving clip across history restores and remote refreshes.
export function restoredClipIndex(previous: SongItem, next: SongItem, index: number): number {
  const clips = next.clips ?? [];
  const id = previous.clips?.[index]?.clip_id ?? (!previous.clips?.length ? previous.main_clip_id ?? `${previous.song_id}-main` : null);
  const match = id ? clips.findIndex(clip => clip.clip_id === id) : -1;
  return match >= 0 ? match : Math.max(0, Math.min(index, clips.length - 1));
}
