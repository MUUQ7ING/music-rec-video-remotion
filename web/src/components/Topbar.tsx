import { useEditorSave } from '../state/editorSave';
import { shortcutAria, shortcutLabel, useShortcutActions, useShortcuts } from '../state/shortcuts';
import { Redo2, Undo2 } from 'lucide-react';
import { ShortcutSettings } from './ShortcutSettings';
import { ConsoleDrawer } from './ConsoleDrawer';
import { isPublicDemo } from '../api/publicDemo';
import { ProjectSelector } from './ProjectSelector';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui/Icon';
import { IconKey } from './ui/IconKey';
import { Segmented } from './ui/Segmented';
import { useStudioStore } from '../state/useStudioStore';
import { BatchDrawer } from './BatchDrawer';
import { TactileButton } from './ui/TactileButton';
import { useWorkstationMove } from './useWorkstationMove';

export function Topbar({ fullEdit, onFullEditChange }: { fullEdit: boolean; onFullEditChange: (fullEdit: boolean) => void }) {
  const { save, flush, hasDrafts } = useEditorSave();
  const { binding } = useShortcuts();
  const modeShortcut = binding('mode');
  const undoShortcut = binding('undo');
  const redoShortcut = binding('redo');
  const modeHint = modeShortcut ? ` · ${shortcutLabel(modeShortcut)}` : '';
  const {
    theme,
    toggleTheme,
    playlist,
    setSequenceName,
    saveState,
    dirty,
    isSaving,
    undo,
    redo,
    canUndo,
    canRedo,
    status,
    biliUser,
    neteaseAudioCfg,
    showTools,
    setShowTools,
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

  useShortcutActions({
    undo: canUndo ? undo : undefined,
    redo: canRedo ? redo : undefined,
  });

  const chipClasses = ['save-chip'];
  if (hasDrafts || dirty || saveState !== 'saved') chipClasses.push('dirty');
  if (saveState === 'error') chipClasses.push('error');

  const chipLabel =
    isSaving
      ? 'SAVING'
      : saveState === 'error'
        ? 'SAVE ERR'
        : saveState === 'dirty' || dirty || hasDrafts
          ? 'UNSAVED'
          : 'SAVED';

  const ledTone = chipLabel === 'SAVED' ? 'green' : chipLabel === 'SAVING' ? 'amber' : 'red';
  const ledPulse = chipLabel === 'UNSAVED' ? ' pulse' : '';

  const authReady = biliUser.logged_in && neteaseAudioCfg.netease_logged_in;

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

        {!isPublicDemo && <ProjectSelector />}

        <input
          type="text"
          className="seq-input"
          data-testid="seq-name-input"
          aria-label="Sequence name"
          value={playlist.output_sequence_name || ''}
          onChange={(e) => setSequenceName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              (e.currentTarget as HTMLInputElement).blur();
              void save({ silent: true });
            }
          }}
          placeholder="Sequence name"
        />

        <span
          className={chipClasses.join(' ')}
          data-testid="save-chip"
          data-state={saveState}
          role="status"
          style={chipLabel === 'UNSAVED' || chipLabel === 'SAVE ERR' ? { cursor: 'pointer' } : undefined}
          title={chipLabel === 'UNSAVED' || chipLabel === 'SAVE ERR' ? '点击立即保存全部修改' : undefined}
          onClick={chipLabel === 'UNSAVED' || chipLabel === 'SAVE ERR' ? () => void save() : undefined}
        >
          <span className={`te-led ${ledTone}${ledPulse}`} aria-hidden="true" />
          <span>{chipLabel}</span>
        </span>
      </div>

      <div className="topbar-right">
        <TactileButton
          className="icon-key"
          data-testid="undo-btn"
          aria-label="撤销"
          aria-keyshortcuts={shortcutAria(undoShortcut)}
          title={undoShortcut ? `撤销 · ${shortcutLabel(undoShortcut)}` : '撤销'}
          disabled={!canUndo}
          onClick={undo}
        >
          <Undo2 size={16} strokeWidth={2} aria-hidden="true" />
        </TactileButton>

        <TactileButton
          className="icon-key"
          data-testid="redo-btn"
          aria-label="重做"
          aria-keyshortcuts={shortcutAria(redoShortcut)}
          title={redoShortcut ? `重做 · ${shortcutLabel(redoShortcut)}` : '重做'}
          disabled={!canRedo}
          onClick={redo}
        >
          <Redo2 size={16} strokeWidth={2} aria-hidden="true" />
        </TactileButton>

        <span className="topbar-sep" />

        <IconKey
          icon={theme === 'light' ? 'moon' : 'sun'}
          label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
          data-testid="theme-toggle"
          onClick={toggleTheme}
        />

        {!isPublicDemo && (
          <div className="tools-wrap">
            <IconKey
              className="task-key"
              icon="grid"
              label="Batch tools"
              active={showTools}
              aria-expanded={showTools}
              led={authReady ? 'green' : 'amber'}
              data-testid="batch-menu-btn"
              onClick={() => setShowTools(prev => !prev)}
            />
            <BatchDrawer />
          </div>
        )}

        <ConsoleDrawer />
        <ShortcutSettings />
        <span className="topbar-sep" />
        <Segmented
          className="edit-mode-keys"
          size="m"
          value={fullEdit ? 'sequence' : 'track'}
          onChange={mode => onFullEditChange(mode === 'sequence')}
          options={[
            { value: 'track', label: 'Track Edit', tooltip: `Track Edit${modeHint}`, icon: 'sliders', testId: 'mode-track' },
            { value: 'sequence', label: 'Sequence Edit', tooltip: `Sequence Edit${modeHint}`, icon: 'layout', testId: 'mode-sequence' },
          ]}
        />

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
            data-testid="export-btn"
            aria-label="Export MP4"
            disabled={isPublicDemo || status.is_downloading || isSaving}
            title={isPublicDemo ? 'Requires the local MRV-02 server' : 'Export MP4'}
            onClick={() => { flush(); void renderRemotionVideo(); }}
          >
            <Icon name="download" size={16} /> MP4
          </TactileButton>
        ) : (
          <IconKey icon="stop" label="Cancel export" className="render-stop-key" variant="danger" data-testid="cancel-render-btn" onClick={() => cancelRemotionRender()} />
        )}
      </div>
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
