/**
 * Convert a Bilibili or YouTube candidate URL into a safe official iframe embed URL.
 * Strictly validates hostnames and video IDs so arbitrary URLs are never embedded.
 */
export interface EmbedVideoInfo {
  platform: 'bilibili' | 'youtube';
  embedUrl: string;
  watchUrl: string;
}

const BVID_RE = /\b(BV[0-9A-Za-z]{10})\b/;
const AVID_RE = /\bav(\d{1,12})\b/i;
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function resolveCandidateEmbed(rawUrl: string): EmbedVideoInfo | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();

  // Bilibili
  if (host === 'bilibili.com' || host.endsWith('.bilibili.com')) {
    const bvMatch = BVID_RE.exec(parsed.pathname) || BVID_RE.exec(parsed.search);
    if (bvMatch) {
      const bvid = bvMatch[1];
      const pageParam = parsed.searchParams.get('p');
      const p = pageParam && /^\d+$/.test(pageParam) ? `&page=${pageParam}` : '';
      return {
        platform: 'bilibili',
        embedUrl: `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bvid)}${p}&high_quality=1&danmaku=0&autoplay=1`,
        watchUrl: `https://www.bilibili.com/video/${bvid}`,
      };
    }
    const avMatch = AVID_RE.exec(parsed.pathname);
    if (avMatch) {
      const aid = avMatch[1];
      return {
        platform: 'bilibili',
        embedUrl: `https://player.bilibili.com/player.html?aid=${encodeURIComponent(aid)}&high_quality=1&danmaku=0&autoplay=1`,
        watchUrl: `https://www.bilibili.com/video/av${aid}`,
      };
    }
    return null;
  }

  // YouTube
  if (
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube-nocookie.com')
  ) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
    } else if (parsed.pathname.startsWith('/watch')) {
      videoId = parsed.searchParams.get('v') || '';
    } else if (parsed.pathname.startsWith('/embed/') || parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.split('/')[2] || '';
    }
    if (YT_ID_RE.test(videoId)) {
      return {
        platform: 'youtube',
        embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0&modestbranding=1`,
        watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
      };
    }
  }

  return null;
}
