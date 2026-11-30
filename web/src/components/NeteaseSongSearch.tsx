import { useEffect, useRef, useState } from 'react';
import { searchNeteaseSongs } from '../api/client';
import { useStudioStore } from '../state/useStudioStore';
import type { NeteaseSongMatch, SongItem } from '../types/studio';
import { songSearchQuery } from '../utils/songSearch';
import { Bay } from './ui/Bay';
import { TactileButton } from './ui/TactileButton';

export function NeteaseSongSearch({ song }: { song: SongItem }) {
  const { bindNeteaseSong } = useStudioStore();
  const [query, setQuery] = useState<string>();
  const [result, setResult] = useState<{ song: SongItem; matches: NeteaseSongMatch[] }>();
  const [loading, setLoading] = useState(false);
  const [binding, setBinding] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const keyword = query ?? songSearchQuery(song).slice(0, 160);

  useEffect(() => () => request.current?.abort(), []);

  const search = async () => {
    const text = keyword.trim();
    if (!text) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setResult(undefined);
    setError('');
    setLoading(true);
    try {
      const { songs } = await searchNeteaseSongs(text, controller.signal);
      if (!controller.signal.aborted) setResult({ song, matches: songs });
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '网易云搜索失败');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const bind = async (match: NeteaseSongMatch) => {
    if (!result || binding) return;
    setBinding(true);
    const saved = await bindNeteaseSong(match, result.song);
    if (saved) setResult(undefined);
    setBinding(false);
  };

  return (
    <Bay title="网易云搜歌" className="netease-search-bay" right={
      <span className="te-tag" role="status">{song.netease_id ? `ID ${song.netease_id}` : '未绑定'}</span>
    }>
      <form className="netease-search-form" onSubmit={event => { event.preventDefault(); void search(); }}>
        <input
          type="search"
          className="te-input"
          aria-label="网易云搜索关键词"
          placeholder="歌名或艺人"
          value={keyword}
          maxLength={160}
          onChange={event => setQuery(event.target.value)}
        />
        <TactileButton size="xs" type="submit" disabled={loading || binding || !keyword.trim()}>
          搜索
        </TactileButton>
      </form>
      {loading && <p className="netease-search-message" role="status">正在搜索…</p>}
      {error && <p className="netease-search-message" role="alert">{error}</p>}
      {result && (result.matches.length ? (
        <ul className="netease-search-results" aria-label="网易云搜索结果">
          {result.matches.map(match => (
            <li key={match.id}>
              <div className="netease-result-meta">
                <strong>{match.title}</strong>
                <span>{[match.artist, match.album, `ID ${match.id}`].filter(Boolean).join(' · ')}</span>
              </div>
              <TactileButton
                size="xs"
                aria-label={`绑定 ${match.title} · ${match.id}`}
                disabled={binding || match.id === song.netease_id}
                onClick={() => void bind(match)}
              >
                {match.id === song.netease_id ? '已绑定' : '绑定'}
              </TactileButton>
            </li>
          ))}
        </ul>
      ) : <p className="netease-search-message" role="status">没有找到匹配歌曲，试试加上艺人名。</p>)}
    </Bay>
  );
}
