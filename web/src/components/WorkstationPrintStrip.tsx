import { Fragment } from 'react';
import { isPublicDemo } from '../api/publicDemo';
import { useStudioStore } from '../state/useStudioStore';

export function WorkstationPrintStrip() {
  const { dirty, missingCount, playlist, status } = useStudioStore();
  const labels = [
    { name: 'SAVE', active: dirty },
    ...(!isPublicDemo ? [
      { name: 'MEDIA', active: missingCount > 0 },
      { name: 'NORM', active: playlist.songs.some(song => song.has_file && !song.has_normalized) },
      { name: 'EXPORT', active: status.is_rendering, renderSignal: true },
    ] : []),
  ];

  return (
    <div className="workstation-print-bay" aria-hidden="true">
      <div className="workstation-print-strip" data-testid="workstation-print-strip">
        <span className="print-mark" />
        <div className="print-labels">
          {labels.map(({ name, active, renderSignal }, index) => (
            <Fragment key={name}>
              {index > 0 && <span className="print-hatch" />}
              <span className="print-status" data-testid={`print-${name.toLowerCase()}`} data-active={active} data-render-signal={renderSignal}>{name}</span>
            </Fragment>
          ))}
        </div>
        <span className="print-dot-grille" />
      </div>
    </div>
  );
}
