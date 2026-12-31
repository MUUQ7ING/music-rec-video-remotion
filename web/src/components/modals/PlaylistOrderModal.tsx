import { ArrowRight, Check, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { suggestPlaylistOrderApi, type PlaylistOrderSuggestion } from '../../api/client';
import { useStudioStore } from '../../state/useStudioStore';
import { TactileButton } from '../ui/TactileButton';

export function PlaylistOrderModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { playlist, applyPlaylistOrder, notifyError } = useStudioStore();
  const [loading, setLoading] = useState(false);
  const [suggestion, setSuggestion] = useState<PlaylistOrderSuggestion | null>(null);
  const [applying, setApplying] = useState(false);
  const onCloseRef = useRef(onClose);
  const notifyErrorRef = useRef(notifyError);
  onCloseRef.current = onClose;
  notifyErrorRef.current = notifyError;

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setSuggestion(null);
    suggestPlaylistOrderApi()
      .then((res) => {
        if (active) setSuggestion(res);
      })
      .catch((err) => {
        if (active) notifyErrorRef.current(err instanceof Error ? err.message : '生成排歌建议失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const songs = playlist.songs || [];
  const stale = suggestion !== null && (
    suggestion.project_id !== (playlist.project_id ?? 'default') ||
    suggestion.base_order.length !== songs.length ||
    songs.some((song, index) => song.song_id !== suggestion.base_order[index])
  );
  const handleApply = async () => {
    if (!suggestion || stale || applying) return;
    setApplying(true);
    try {
      if (await applyPlaylistOrder(suggestion)) onClose();
    } finally {
      setApplying(false);
    }
  };

  return createPortal(
    <div
      className="modal-mask"
      data-testid="modal-playlist-order"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-box playlist-order-modal"
        role="dialog"
        aria-modal="true"
        aria-label="AI 智能排歌建议"
      >
        <div className="modal-head">
          <span className="modal-title">
            <Sparkles size={13} strokeWidth={2} aria-hidden="true" />
            <span>AI PLAYLIST ORDER</span>
          </span>
          <TactileButton
            variant="ghost"
            size="xs"
            data-testid="modal-close-btn"
            title="关闭排歌建议弹窗"
            onClick={onClose}
          >
            ESC
          </TactileButton>
        </div>

        <div className="modal-body">
          {loading ? (
            <div className="playlist-order-loading">正在综合 BPM、Camelot 调性与曲风情绪曲线排歌…</div>
          ) : stale ? (
            <p className="playlist-order-rationale">歌单已经变化，请关闭窗口后重新生成排歌建议。</p>
          ) : suggestion ? (
            <>
              <p className="playlist-order-rationale">{suggestion.rationale}</p>
              <ol className="playlist-order-list">
                {suggestion.ordered_indices.map((origIdx, newPos) => {
                  const s = songs[origIdx];
                  if (!s) return null;
                  const note = suggestion.transitions[newPos] || '';
                  return (
                    <li key={`${origIdx}-${newPos}`} className="playlist-order-row">
                      <span className="mono playlist-order-pos">
                        {String(newPos + 1).padStart(2, '0')}
                      </span>
                      <span className="mono playlist-order-orig">
                        #{String(origIdx + 1).padStart(2, '0')}
                        <ArrowRight size={10} strokeWidth={2} aria-hidden="true" />
                      </span>
                      <span className="playlist-order-song">
                        <strong>{s.title}</strong>
                        {s.artist ? <span className="playlist-order-artist"> · {s.artist}</span> : null}
                      </span>
                      {note ? <span className="playlist-order-note mono">{note}</span> : null}
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            <div className="playlist-order-loading">未能生成排序建议，请稍后重试。</div>
          )}
        </div>

        <div className="modal-foot">
          <TactileButton size="sm" title="取消并关闭" onClick={onClose}>
            CANCEL
          </TactileButton>
          <TactileButton
            size="sm"
            variant="accent"
            data-testid="playlist-order-apply-btn"
            disabled={!suggestion || stale || loading || applying}
            title="应用此排序到当前歌单（支持 ⌘/Ctrl + Z 撤销）"
            onClick={() => void handleApply()}
          >
            <Check size={13} strokeWidth={2.2} aria-hidden="true" />
            <span>{applying ? 'APPLYING' : 'APPLY ORDER'}</span>
          </TactileButton>
        </div>
      </div>
    </div>,
    document.body,
  );
}
