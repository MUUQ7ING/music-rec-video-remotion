import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHistoryStore } from '../web/src/state/historyStore';
import { diffPlaylist, rebasePlaylist } from '../web/src/state/playlistChanges';
import { createCandidateStore } from '../web/src/state/candidateStore';
import { restoredClipIndex, transferMatchedTokens, remapIndexRecordByIndexMap } from '../web/src/state/editorIdentity';
import { getEffectiveClips, getClipToken, applyClipsToSong } from '../web/src/utils/time';

const base = { songs: [{ song_id: 'a', title: 'A', reason: 'initial' }] };
const remote = { songs: [{ ...base.songs[0], title: 'renamed' }] };
const edited = { songs: [{ ...base.songs[0], reason: 'draft' }] };

test('background sync during a draft gesture creates no undo step', () => {
  const history = createHistoryStore();
  history.replacePresent(base);
  history.beginTransaction();
  history.replacePresent(remote);
  history.commitTransaction();
  assert.equal(history.canUndo, false);
  history.beginTransaction();
  history.pushSnapshot(base);
  history.pushSnapshot(edited);
  history.commitTransaction();
  assert.deepEqual(history.undo(), remote);
  assert.equal(history.canUndo, false);
  assert.deepEqual(history.redo(), edited);
});

test('refresh merges independent fields and preserves conflicting drafts', () => {
  const changes = diffPlaylist(base, edited);
  assert.deepEqual(changes.previous_songs, { a: { reason: 'initial' } });
  assert.deepEqual(rebasePlaylist(changes, edited, remote).songs[0], {
    song_id: 'a', title: 'renamed', reason: 'draft',
  });
  assert.equal(rebasePlaylist(changes, edited, { songs: [{ ...base.songs[0], reason: 'other' }] }), null);
  assert.equal(rebasePlaylist(changes, edited, { songs: [] }), null);
  assert.deepEqual(rebasePlaylist(changes, edited, edited), edited);
});

test('reordered identical tracks retain candidate caches and clip identity', () => {
  const songs = [
    { song_id: 'a', title: 'same', clips: [{ clip_id: 'one' }, { clip_id: 'two' }] },
    { song_id: 'b', title: 'same', clips: [] },
  ];
  const next = structuredClone(songs).reverse();
  next[1].clips.reverse();
  const token = getClipToken(songs[0].clips[1]);
  const mapping = transferMatchedTokens(songs, next);
  assert.equal(restoredClipIndex(songs[0], next[1], 1), 0);
  assert.equal(getClipToken(next[1].clips[0]), token);
  const flattened = applyClipsToSong(next[1], [next[1].clips[0]]);
  assert.deepEqual(flattened.clips, []);
  assert.equal(getEffectiveClips(flattened)[0].clip_id, 'two');
  const cache = createCandidateStore();
  cache.setEntry('queries', 0, 'find a');
  cache.setEntry('loading', 1, true);
  cache.remap(record => remapIndexRecordByIndexMap(record, mapping));
  assert.deepEqual(cache.getSnapshot().queries, { 1: 'find a' });
  assert.deepEqual(cache.getSnapshot().loading, { 0: true });
});
