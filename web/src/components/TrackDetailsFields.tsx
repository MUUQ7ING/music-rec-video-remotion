import { TrackDetailsCover } from './TrackDetailsCover';
import { IconKey } from './ui/IconKey';
import { useStudioStore } from '../state/useStudioStore';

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
  const { activeSong, activeClip, updateActiveSongField } = useStudioStore();
  if (!activeSong) return null;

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
    </div>
  );
}
