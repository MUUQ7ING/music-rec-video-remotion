import { TrackDetailsCover } from './TrackDetailsCover';
import { IconKey } from './ui/IconKey';
import { TactileButton } from './ui/TactileButton';
import { useStudioStore } from '../state/useStudioStore';
import { fmtSec } from '../utils/time';

export function TrackDeleteKey() {
  const { activeIdx, deleteSong } = useStudioStore();
  return (
    <IconKey
      icon="trash"
      label="删除此曲"
      variant="danger"
      size="xs"
      data-testid="meta-delete-btn"
      onClick={() => deleteSong(activeIdx)}
    />
  );
}

export function TrackDetailsFields({ testId }: { testId?: string } = {}) {
  const {
    activeSong,
    activeClip,
    activeBeatMap,
    analyzingBeats,
    beginHistoryTransaction,
    commitHistoryTransaction,
    updateActiveSongField,
    reanalyzeBeats,
  } = useStudioStore();
  if (!activeSong) return null;

  const detectedBpm = activeBeatMap && activeBeatMap.bpm > 0 ? activeBeatMap.bpm : null;
  const effectiveBpm = activeSong.bpm ?? detectedBpm;
  const confidencePct = activeBeatMap && activeBeatMap.bpm > 0 && Number.isFinite(activeBeatMap.bpm_confidence)
    ? Math.round(Math.max(0, Math.min(1, activeBeatMap.bpm_confidence)) * 100)
    : null;
  const halfBeatActive = Math.abs(activeSong.beat_shift || 0) >= 0.25;

  const scaleBpm = (factor: number) => {
    if (!effectiveBpm) return;
    const next = Math.round(effectiveBpm * factor * 10) / 10;
    if (next < 40 || next > 240) return;
    updateActiveSongField('bpm', next);
    void reanalyzeBeats({ bpm: next, beat_shift: activeSong.beat_shift || 0 });
  };

  const toggleHalfBeat = () => {
    const nextShift = halfBeatActive ? 0 : 0.5;
    updateActiveSongField('beat_shift', nextShift);
    void reanalyzeBeats({ bpm: activeSong.bpm ?? null, beat_shift: nextShift });
  };

  const triggerReanalyze = () => {
    const manualBpm = activeSong.bpm;
    const validBpm = typeof manualBpm === 'number' && manualBpm >= 40 && manualBpm <= 240 ? manualBpm : null;
    void reanalyzeBeats({ bpm: validBpm, beat_shift: activeSong.beat_shift || 0 });
  };

  const highlights = activeBeatMap?.highlights ?? [];
  const applyHighlight = (indexStr: string) => {
    const idx = Number(indexStr);
    const picked = Number.isInteger(idx) ? highlights[idx] : undefined;
    if (!picked || !Number.isFinite(picked.start) || !Number.isFinite(picked.end) || picked.end <= picked.start) {
      return;
    }
    beginHistoryTransaction();
    try {
      updateActiveSongField('start', fmtSec(picked.start));
      updateActiveSongField('end', fmtSec(picked.end));
    } finally {
      commitHistoryTransaction();
    }
  };

  return (
    <div className="track-metadata" data-testid={testId}>
      <div className="cover-row">
        <div className="cover-box">
          <TrackDetailsCover song={activeSong} />
        </div>
        <div className="track-meta-primary">
          {(['title', 'artist', 'album'] as const).map(field => (
            <label className="field" key={field}>
              <span className="field-label">{field.toUpperCase()}</span>
              <input
                type="text"
                className="te-input"
                data-testid={`meta-${field}-input`}
                value={activeSong[field] || ''}
                onChange={(e) => updateActiveSongField(field, e.target.value)}
              />
            </label>
          ))}
        </div>
      </div>

      <div className="field-grid-3">
        {(['start', 'end'] as const).map(field => (
          <label className="field" key={field}>
            <span className="field-label">{field.toUpperCase()}</span>
            <input
              type="text"
              className="te-input mono"
              data-testid={`meta-${field}-input`}
              value={activeClip?.[field] ?? activeSong[field]}
              onChange={(e) => updateActiveSongField(field, e.target.value)}
            />
          </label>
        ))}
        <label className="field">
          <span className="field-label">INDEX</span>
          <input
            type="number"
            className="te-input mono"
            value={activeSong.display_index ?? ''}
            onChange={(e) => {
              const raw = e.target.value.trim();
              updateActiveSongField('display_index', raw ? Number(raw) : null);
            }}
            placeholder="AUTO"
          />
        </label>
      </div>

      <div className="beat-meta-row" data-testid="beat-meta-row">
        <label className="field beat-bpm-field">
          <span className="field-label">BPM</span>
          <input
            type="number"
            className="te-input mono"
            data-testid="meta-bpm-input"
            min={40}
            max={240}
            step={0.1}
            value={activeSong.bpm ?? ''}
            placeholder={detectedBpm ? detectedBpm.toFixed(1) : 'AUTO'}
            onChange={(e) => {
              const raw = e.target.value.trim();
              if (!raw) {
                updateActiveSongField('bpm', null);
                return;
              }
              const parsed = Number(raw);
              if (Number.isFinite(parsed)) {
                updateActiveSongField('bpm', parsed);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                triggerReanalyze();
              }
            }}
          />
        </label>
        {confidencePct !== null && (
          <span className="beat-confidence mono" data-testid="beat-confidence" title="BPM 置信度">
            {confidencePct}%
          </span>
        )}
        {activeBeatMap?.key?.camelot && (
          <span
            className="beat-confidence mono"
            data-testid="beat-key-badge"
            title={`调性：${activeBeatMap.key.tonic} ${activeBeatMap.key.mode} (${Math.round(activeBeatMap.key.confidence * 100)}%)`}
          >
            {activeBeatMap.key.camelot}
          </span>
        )}
        <div className="beat-meta-actions">
          <TactileButton
            size="xs"
            data-testid="beat-half-btn"
            title="半速 (÷2)"
            disabled={analyzingBeats || !effectiveBpm || effectiveBpm / 2 < 40}
            onClick={() => scaleBpm(0.5)}
          >
            ÷2
          </TactileButton>
          <TactileButton
            size="xs"
            data-testid="beat-double-btn"
            title="倍速 (×2)"
            disabled={analyzingBeats || !effectiveBpm || effectiveBpm * 2 > 240}
            onClick={() => scaleBpm(2)}
          >
            ×2
          </TactileButton>
          <TactileButton
            size="xs"
            data-testid="beat-shift-btn"
            title="半拍偏移 (+0.5)"
            active={halfBeatActive}
            aria-pressed={halfBeatActive}
            disabled={analyzingBeats}
            onClick={toggleHalfBeat}
          >
            +0.5
          </TactileButton>
          <TactileButton
            size="xs"
            data-testid="beat-reanalyze-btn"
            title="重新分析节拍网格"
            disabled={analyzingBeats}
            onClick={triggerReanalyze}
          >
            {analyzingBeats ? '分析中…' : '重新分析'}
          </TactileButton>
        </div>
      </div>

      {highlights.length > 0 && (
        <div className="beat-highlights-row" data-testid="beat-highlights-row" style={{ marginTop: 6 }}>
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <span className="field-label" style={{ whiteSpace: 'nowrap' }}>建议片段</span>
            <select
              className="te-input mono"
              data-testid="beat-highlights-select"
              aria-label="建议片段"
              value=""
              onChange={(e) => applyHighlight(e.target.value)}
              style={{ flex: 1, minWidth: 0, fontSize: 11 }}
            >
              <option value="" disabled>
                选择高潮片段 ({highlights.length})…
              </option>
              {highlights.map((h, i) => (
                <option key={`${h.start}-${h.end}-${i}`} value={String(i)}>
                  #{i + 1} {fmtSec(h.start)}–{fmtSec(h.end)} ({Math.round(Math.max(0, Math.min(1, h.score)) * 100)}%)
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
