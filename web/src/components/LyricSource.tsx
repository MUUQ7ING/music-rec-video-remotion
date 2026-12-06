import { useRef } from 'react';
import { isPublicDemo } from '../api/publicDemo';
import { useStudioStore } from '../state/useStudioStore';
import { Bay } from './ui/Bay';
import { IconKey } from './ui/IconKey';
import { PanelLegend } from './ui/PanelLegend';

export function LyricSource() {
  const input = useRef<HTMLInputElement>(null);
  const { loadingLyrics, lyricsLines, importLocalLyrics, refetchLyrics } = useStudioStore();
  return (
    <Bay
      title={<PanelLegend label="歌词" legend="Lyrics" />}
      testId="source-lyrics"
      right={(
        <>
          {!isPublicDemo && (
            <>
              <input
                ref={input}
                type="file"
                accept=".lrc"
                data-testid="lyrics-import-input"
                hidden
                onChange={event => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (file) void importLocalLyrics(file);
                }}
              />
              <IconKey icon="upload" label="导入本地 LRC 歌词" data-testid="lyrics-import-btn" size="xs" disabled={loadingLyrics} onClick={() => input.current?.click()} />
            </>
          )}
          <IconKey icon="reload" label="Fetch lyrics" data-testid="lyrics-fetch-btn" size="xs" disabled={loadingLyrics} onClick={() => refetchLyrics()} />
        </>
      )}
    >
      <div className="lyric-source-status" role="status">
        {loadingLyrics ? 'Loading lyrics…' : lyricsLines.length ? `${lyricsLines.length} lines loaded` : 'No lyrics loaded'}
      </div>
    </Bay>
  );
}
