import { IconKey } from './ui/IconKey';
import { useStudioStatus, useStudioStore } from '../state/useStudioStore';

export function ConsoleToggle() {
  const status = useStudioStatus();
  const { showLogs, setShowLogs } = useStudioStore();
  const busy = status.is_downloading || status.is_rendering;

  return (
    <IconKey
      icon="list"
      label="Task logs"
      className="task-console-key task-key"
      active={showLogs}
      led={busy ? 'accent' : 'green'}
      data-testid="console-toggle-btn"
      data-rendering={status.is_rendering || undefined}
      aria-expanded={showLogs}
      aria-controls="task-console"
      onClick={() => setShowLogs(prev => !prev)}
    />
  );
}

export function ConsoleDrawer() {
  const status = useStudioStatus();
  const { showLogs, setShowLogs, clearLogs } = useStudioStore();
  if (!showLogs) return null;

  const busy = status.is_downloading || status.is_rendering;
  const logs = status.logs || [];
  const latest = logs.at(-1);
  const stateLabel = status.is_rendering ? 'RENDER' : status.is_downloading ? 'QUEUE' : 'IDLE';
  const progress = Math.max(0, Math.min(100, Math.round(status.progress_percent || 0)));

  return (
    <section id="task-console" className="task-console" aria-label="Task logs" data-rendering={status.is_rendering || undefined}>
      <div className="task-console-head">
        <strong>Logs</strong>
        <div className="task-console-actions">
          {logs.length > 0 && (
            <IconKey size="xs" icon="trash" label="Clear logs" data-testid="console-clear-btn" onClick={() => clearLogs()} />
          )}
          <IconKey size="xs" icon="close" label="Close logs" onClick={() => setShowLogs(false)} />
        </div>
      </div>
      <div className="task-console-screen">
        <div className="console-bar" data-testid="console-bar">
          <span>{stateLabel}</span>
          {busy && <progress aria-label="任务进度" value={progress} max={100} />}
          {status.queue_count > 0 && <span>Q:{status.queue_count}</span>}
          {status.current_song && <span className="console-song" title={status.current_song}>{status.current_song}</span>}
        </div>
        <div className="console-latest" data-testid="console-latest-msg">{latest || 'READY · REMOTION ENGINE STANDBY'}</div>
        <div className="console-drawer" data-testid="console-drawer" tabIndex={0} aria-label="日志记录">
          {logs.length === 0 ? 'NO LOGS YET' : logs.map((line, index) => (
            <div key={index}>{line}</div>
          ))}
        </div>
      </div>
    </section>
  );
}
