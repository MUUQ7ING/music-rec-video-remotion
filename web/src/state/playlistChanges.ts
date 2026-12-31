import type { PlaylistConfig, SongItem } from '../types/studio';

export interface PlaylistChanges {
  project_id: string;
  fields: Record<string, unknown>;
  songs: Record<string, Record<string, unknown>>;
  previous_fields: Record<string, unknown>;
  previous_songs: Record<string, Record<string, unknown>>;
  previous_order?: string[];
  order?: string[];
}

export function equalPlaylistValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length
      && a.every((item, index) => equalPlaylistValue(item, b[index]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const leftKeys = Object.keys(left).filter(key => left[key] !== undefined);
  const rightKeys = Object.keys(right).filter(key => right[key] !== undefined);
  return leftKeys.length === rightKeys.length && leftKeys.every(
    key => right[key] !== undefined && equalPlaylistValue(left[key], right[key]),
  );
}

function changedFields(before: Record<string, unknown>, after: Record<string, unknown>) {
  return Object.fromEntries(Array.from(new Set([...Object.keys(before), ...Object.keys(after)]))
    .filter(key => (before[key] !== undefined || after[key] !== undefined) && !equalPlaylistValue(before[key], after[key]))
    .map(key => [key, after[key] ?? null]));
}

function baseline(before: Record<string, unknown>, changes: Record<string, unknown>) {
  return Object.fromEntries(Object.keys(changes).map(key => [key, before[key] ?? null]));
}

export function diffPlaylist(before: PlaylistConfig, after: PlaylistConfig): PlaylistChanges {
  const { songs: previousSongs, ...previousFields } = before;
  const { songs, ...fields } = after;
  const previousById = new Map(previousSongs.map(song => [song.song_id!, song]));
  const order = songs.map(song => song.song_id!);
  const previousOrder = previousSongs.map(song => song.song_id!);
  const changedSongs = songs.flatMap(song => {
    const { song_id, ...current } = song;
    const { song_id: previousId, ...previous } = previousById.get(song_id!) ?? {};
    const changed = changedFields(previous, current);
    return Object.keys(changed).length ? [[song_id!, changed] as const] : [];
  });
  const fieldChanges = changedFields(previousFields, fields);
  const previous_songs: PlaylistChanges['previous_songs'] = {};
  for (const [id, patch] of changedSongs) {
    const original = previousById.get(id);
    if (original) previous_songs[id] = baseline(original, patch);
  }
  const remaining = new Set(order);
  for (const [id, song] of previousById) {
    if (!remaining.has(id)) previous_songs[id] = song;
  }
  return {
    previous_fields: baseline(previousFields, fieldChanges),
    previous_songs,
    project_id: String(after.project_id ?? 'default'),
    fields: fieldChanges,
    songs: Object.fromEntries(changedSongs),
    ...(!equalPlaylistValue(previousOrder, order) ? { previous_order: previousOrder, order } : {}),
  };
}

export function rebasePlaylist(changes: PlaylistChanges, local: PlaylistConfig, remote: PlaylistConfig) {
  const remoteOrder = remote.songs.map(song => song.song_id!);
  if (changes.order && !equalPlaylistValue(changes.previous_order, remoteOrder) &&
      !equalPlaylistValue(changes.order, remoteOrder)) return null;
  const order = changes.order ?? remoteOrder;
  const remoteById = new Map(remote.songs.map(song => [song.song_id!, song]));
  const localById = new Map((local.songs as SongItem[]).map(song => [song.song_id!, song]));
  if (Object.keys(changes.songs).some(id => !order.includes(id))) return null;
  // Never advance the saved baseline past an unresolved edit on the same field.
  const overlaps = (before: Record<string, unknown>, patch: Record<string, unknown>, latest: Record<string, unknown>) =>
    Object.keys(before).some(key => !equalPlaylistValue(before[key], latest[key] ?? null) &&
      !equalPlaylistValue(patch[key], latest[key] ?? null));
  if (overlaps(changes.previous_fields, changes.fields, remote)) return null;
  for (const [id, before] of Object.entries(changes.previous_songs)) {
    const latest = remoteById.get(id);
    if (latest && overlaps(before, changes.songs[id] ?? {}, latest)) return null;
  }
  const songs = order.map(id => {
    const remoteSong = remoteById.get(id);
    const localSong = localById.get(id);
    if (!remoteSong) return localSong!;
    const merged = { ...remoteSong, ...changes.songs[id] } as SongItem;
    if (localSong?.clips && equalPlaylistValue(localSong.clips, merged.clips)) merged.clips = localSong.clips;
    if (localSong && Object.hasOwn(changes.songs[id] ?? {}, 'media_source')) {
      merged.has_file = localSong.has_file;
      merged.has_normalized = localSong.has_normalized;
    }
    return equalPlaylistValue(localSong, merged) ? localSong! : merged;
  });
  return { ...remote, ...changes.fields, songs };
}
