import { useEffect, useState, type MouseEvent } from 'react';
import { useStudioStore } from '../state/useStudioStore';
import { IconKey } from './ui/IconKey';

export function MonitorFullscreenKey({ target }: { target: '.monitor-col' | '.sequence-monitor' }) {
  const { notifyError } = useStudioStore();
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(document.fullscreenElement?.matches(target) ?? false);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [target]);

  const toggleFullscreen = async (event: MouseEvent<HTMLButtonElement>) => {
    const monitor = event.currentTarget.closest<HTMLElement>(target);
    if (!monitor) return;
    try {
      if (document.fullscreenElement === monitor) await document.exitFullscreen();
      else await monitor.requestFullscreen();
    } catch {
      notifyError('无法切换视频全屏');
    }
  };

  return (
    <IconKey
      icon={isFullscreen ? 'exit-fullscreen' : 'fullscreen'}
      label={isFullscreen ? 'Exit video fullscreen' : 'Fullscreen video'}
      active={isFullscreen}
      data-testid="fullscreen-btn"
      onClick={toggleFullscreen}
    />
  );
}
