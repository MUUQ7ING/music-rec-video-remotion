import { useEditorSave } from '../state/editorSave';
import { isPublicDemo } from '../api/publicDemo';
import { ConsoleDrawer } from './ConsoleDrawer';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui/Icon';
import { IconKey } from './ui/IconKey';
import { useStudioStatus, useStudioStore } from '../state/useStudioStore';
import { TactileButton } from './ui/TactileButton';
import { useWorkstationMove } from './useWorkstationMove';

export function Topbar() {
  const { flush } = useEditorSave();
  const status = useStudioStatus();
  const {
    isSaving,
    openingStudio,
    openRemotionStudio,
    renderRemotionVideo,
    cancelRemotionRender,
  } = useStudioStore();

  const [studioUrl, setStudioUrl] = useState<string>();
  const studioDialog = useRef<HTMLDialogElement>(null);
  const workstationHandle = useWorkstationMove();

  useEffect(() => {
    if (studioUrl && !studioDialog.current?.open) studioDialog.current?.showModal();
  }, [studioUrl]);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div
          className="brand-plate"
          data-testid="brand-plate"
          role="group"
          aria-label="MRV–02 workstation position"
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home"
          tabIndex={0}
          title="Drag to move. Double-click to center."
          {...workstationHandle}
        >
          <span className="brand-name"><span className="brand-letters">MRV</span><span>–</span>02</span>
          <span className="brand-caption">{isPublicDemo ? 'Workstation · Online Demo' : 'Music Video Workstation'}</span>
          <span className="brand-print-jp" lang="ja" aria-hidden="true">ミュージックビデオ ワークステーション</span>
        </div>
      </div>

      <div className="topbar-right" role="group" aria-label="Output">
        <IconKey
          icon={openingStudio ? 'clock' : 'play'}
          label={openingStudio ? 'Starting Studio' : 'Open Remotion Studio'}
          readout="Studio"
          variant="dark"
          className="studio-key"
          data-testid="studio-btn"
          aria-busy={openingStudio}
          disabled={isPublicDemo || openingStudio || isSaving}
          onClick={async () => {
            flush();
            const url = await openRemotionStudio();
            if (url) setStudioUrl(url);
          }}
        />

        {!status.is_rendering ? (
          <TactileButton
            variant="accent"
            className="output-key"
            data-testid="export-btn"
            aria-label="Export MP4"
            disabled={isPublicDemo || status.is_downloading || isSaving}
            title={isPublicDemo ? 'Requires the local MRV-02 server' : 'Export MP4'}
            onClick={() => { flush(); void renderRemotionVideo(); }}
          >
            <Icon name="download" size={16} /> MP4
          </TactileButton>
        ) : (
          <IconKey
            icon="stop"
            label="Cancel export"
            className="output-key render-stop-key"
            variant="danger"
            data-testid="cancel-render-btn"
            onClick={cancelRemotionRender}
          />
        )}
      </div>
      <ConsoleDrawer />
      <dialog className="studio-dialog" ref={studioDialog} onClose={() => setStudioUrl(undefined)} aria-labelledby="studio-dialog-title">
        <div className="studio-dialog-head">
          <strong id="studio-dialog-title">Remotion Studio</strong>
          <TactileButton onClick={() => studioDialog.current?.close()}>Back to Workstation</TactileButton>
        </div>
        {studioUrl && <iframe title="Remotion Studio" src={studioUrl} allow="fullscreen" />}
      </dialog>
    </header>
  );
}
