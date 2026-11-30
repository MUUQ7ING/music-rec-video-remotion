import { Icon } from '@andeus/ui';
import { useEffect, useRef, useState } from 'react';
import { fetchNeteaseCoverApi, resolveMusicLinkApi, searchMusicSongs } from '../api/client';
import { useStudioStore } from '../state/useStudioStore';
import type { MusicSearchProvider, MusicSongMatch, SongItem } from '../types/studio';
import { getDirectVideoUrl, songSearchQuery } from '../utils/songSearch';
import { Segmented } from './ui/Segmented';
import { TactileButton } from './ui/TactileButton';

export function MusicSearch({ song }: { song: SongItem }) {
  const { bindMusicSong } = useStudioStore();
  const [provider, setProvider] = useState<MusicSearchProvider>('netease');
  const [query, setQuery] = useState<string>();
  const [result, setResult] = useState<{ song: SongItem; matches: MusicSongMatch[]; provider: MusicSearchProvider }>();
  const [loading, setLoading] = useState(false);
  const [binding, setBinding] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const keyword = query ?? songSearchQuery(song).slice(0, 160);

  const musicUrl = getDirectVideoUrl(keyword);

  useEffect(() => () => request.current?.abort(), []);

  const search = async () => {
    const text = keyword.trim();
    if (!text || binding) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setResult(undefined);
    setError('');
    setLoading(true);
    try {
      if (musicUrl) {
        const resolved = await resolveMusicLinkApi(musicUrl, controller.signal);
        if (!controller.signal.aborted) {
          setProvider(resolved.provider);
          setResult({ song, matches: [resolved.song], provider: resolved.provider });
        }
      } else {
        if (text.length > 160) throw new Error('搜索关键词请控制在 160 字以内');
        const { songs } = await searchMusicSongs(provider, text, controller.signal);
        if (!controller.signal.aborted) setResult({ song, matches: songs, provider });
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '歌曲搜索失败');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const bind = async (match: MusicSongMatch) => {
    if (!result || binding) return;
    setBinding(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const coverUrl = match.cover_url || (result.provider === 'netease' ? (await fetchNeteaseCoverApi(match.id, controller.signal).catch(() => null))?.cover_url : undefined);
      if (controller.signal.aborted) return;
      const saved = await bindMusicSong(result.provider, { ...match, cover_url: coverUrl }, result.song);
      if (saved) setResult(undefined);
    } finally {
      if (!controller.signal.aborted) setBinding(false);
    }
  };

  return (
    <div className="music-search" data-testid="music-search">
      <Segmented<MusicSearchProvider>
        value={provider}
        options={[{ value: 'netease', label: '网易云音乐' }, { value: 'qq_music', label: 'QQ 音乐' }]}
        onChange={next => {
          if (binding || next === provider) return;
          request.current?.abort();
          setProvider(next);
          setResult(undefined);
          setError('');
          setLoading(false);
        }}
      />
      <form className="netease-search-form" onSubmit={event => { event.preventDefault(); void search(); }}>
        <input
          type="search"
          className="te-input"
          aria-label="音乐搜索关键词"
          placeholder="歌名或艺人"
          value={keyword}
          maxLength={160}
          onChange={event => setQuery(event.target.value)}
        />
        <TactileButton size="xs" type="submit" disabled={loading || binding || !keyword.trim()}>
          <Icon name={musicUrl ? 'link' : 'search'} size={16} aria-hidden="true" />
          {musicUrl ? '解析链接' : '搜索'}
        </TactileButton>
      </form>
      {loading && <p className="netease-search-message" role="status">正在搜索…</p>}
      {error && <p className="netease-search-message" role="alert">{error}</p>}
      {result && (result.matches.length ? (
        <ul className="netease-search-results" aria-label="音乐搜索结果">
          {result.matches.map(match => (
            <li key={match.id}>
              <div className="netease-result-meta">
                <strong>{match.title}</strong>
                <span>{[match.artist, match.album, `ID ${match.id}`].filter(Boolean).join(' · ')}</span>
              </div>
              <TactileButton
                size="xs"
                aria-label={`绑定 ${match.title} · ${match.id}`}
                disabled={binding}
                onClick={() => void bind(match)}
              >
                绑定
              </TactileButton>
            </li>
          ))}
        </ul>
      ) : <p className="netease-search-message" role="status">没有找到匹配歌曲，试试加上艺人名。</p>)}
    </div>
  );
}
