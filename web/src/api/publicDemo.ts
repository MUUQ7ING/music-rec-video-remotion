export const isPublicDemo = import.meta.env.VITE_MRV_PUBLIC_DEMO === '1';

const storageKey = 'mrv_public_demo_playlist';
const playlistUrl = `${import.meta.env.BASE_URL}playlist.json`;

async function readPlaylist() {
  const saved = localStorage.getItem(storageKey);
  return saved ? JSON.parse(saved) : (await fetch(playlistUrl)).json();
}

export async function publicDemoResponse(url: string, init?: RequestInit): Promise<Response> {
  const path = url.split('?')[0];
  const method = init?.method ?? 'GET';

  if (path === '/api/playlist') {
    if (method === 'GET') return Response.json(await readPlaylist());
    const { data } = JSON.parse(String(init?.body));
    localStorage.setItem(storageKey, JSON.stringify(data));
    return Response.json({ status: 'ok' });
  }

  if (method === 'GET') {
    if (path.startsWith('/api/lyrics/')) return Response.json({ lines: [] });
    if (path.startsWith('/api/beats/')) return Response.json({ detail: 'not found' }, { status: 404 });
    if (path === '/api/status') {
      return Response.json({
        is_downloading: false, is_rendering: false, queue_count: 0, current_song: '', logs: [], progress_percent: 0,
      });
    }
    if (path === '/api/projects') {
      const playlist = await readPlaylist();
      return Response.json({ active: 'demo', projects: [{ id: 'demo', name: playlist.output_sequence_name }] });
    }
    if (path === '/api/bilibili/status') {
      return Response.json({ logged_in: false, uname: '', is_vip: false, vip_label: '' });
    }
    if (path === '/api/netease/auth/status') {
      return Response.json({ logged_in: false, nickname: '', user_id: 0, vip_type: 0, vip_label: '' });
    }
    if (path === '/api/agent/config') {
      return Response.json({
        configured: false,
        provider_mode: 'api',
        cli_tool: 'auto',
        resolved_cli: '',
        cli_detected: { gemini: false, codex: false, claude: false },
        base_url: 'https://api.openai.com/v1',
        api_key_masked: '',
        model: 'gpt-4o-mini',
        vision_enabled: true,
        style_preference: 'official_first',
      });
    }
    if (path === '/api/netease_audio/config') {
      return Response.json({
        configured: false,
        lx_configured: false,
        netease_logged_in: false,
        source_priority: 'netease_first',
        api_url: '',
        api_key_masked: '',
        default_quality: '',
        qualities: [],
      });
    }
  }

  if (method === 'POST' && /^\/api\/beats\/\d+\/analyze$/.test(path)) {
    let body: { bpm?: number | null } = {};
    try {
      body = init?.body ? JSON.parse(String(init.body)) : {};
    } catch {
      body = {};
    }
    return Response.json({
      version: 1,
      source: '',
      source_mtime_ns: 0,
      source_size: 0,
      duration: 0,
      bpm: typeof body.bpm === 'number' && Number.isFinite(body.bpm) ? body.bpm : 0,
      bpm_confidence: 0,
      beats: [],
      downbeats: [],
      beats_per_bar: 4,
      strength: [],
      phrases: [],
      bar_energy: [],
      drops: [],
      breaks: [],
      highlights: [],
      key: null,
    });
  }

  if (path === '/api/logs/clear') return Response.json({ status: 'ok' });

  return Response.json({ detail: '此功能需要本地运行 MRV-02 服务。' }, { status: 501 });
}
