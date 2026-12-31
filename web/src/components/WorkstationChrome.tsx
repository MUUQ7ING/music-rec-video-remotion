import { isPublicDemo } from '../api/publicDemo';
import { useStudioStatus, useStudioStore } from '../state/useStudioStore';
import { BackdropSettings } from './BackdropSettings';
import { BatchTools } from './BatchDrawer';
import { ConsoleDrawer, ConsoleToggle } from './ConsoleDrawer';
import { ShortcutSettings } from './ShortcutSettings';
import { IconKey } from './ui/IconKey';

export function WorkbenchTasks() {
  const status = useStudioStatus();
  const { setShowLogs, setShowTools } = useStudioStore();
  const active = status.is_rendering || status.is_downloading;
  const progress = Math.max(0, Math.min(100, Math.round(status.progress_percent || 0)));

  return (
    <div className="workbench-control-group workbench-island" role="group" aria-label="Tasks">
      {!isPublicDemo && <BatchTools />}
      <ConsoleToggle />
      <ConsoleDrawer />
      {active && (
        <button
          type="button"
          className="workbench-task-progress"
          role="progressbar"
          aria-label={status.is_rendering ? 'Export progress' : 'Download progress'}
          aria-valuenow={progress}
          data-control-tooltip="查看实时任务日志与进度"
          onClick={() => {
            setShowTools(false);
            setShowLogs(true);
          }}
        >
          <span className={status.is_rendering ? 'te-led accent pulse' : 'te-led amber pulse'} aria-hidden="true" />
          <span>{progress}%</span>
        </button>
      )}
    </div>
  );
}

export function WorkbenchPreferences({ onOpenPalette }: { onOpenPalette: () => void }) {
  const { theme, toggleTheme } = useStudioStore();

  return (
    <div className="workbench-control-group workbench-island" role="group" aria-label="Preferences">
      <button
        type="button"
        className="workbench-cmd-trigger"
        aria-label="打开指令面板"
        data-control-tooltip="打开指令面板 (⌘ / Ctrl + K)"
        data-testid="command-palette-trigger"
        onClick={onOpenPalette}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <kbd className="workbench-kbd">⌘K</kbd>
      </button>
      <IconKey
        size="xs"
        icon={theme === 'light' ? 'moon' : 'sun'}
        label={theme === 'light' ? '切换到深色主题' : '切换到浅色主题'}
        data-testid="theme-toggle"
        onClick={toggleTheme}
      />
      <BackdropSettings />
      <ShortcutSettings />
    </div>
  );
}
