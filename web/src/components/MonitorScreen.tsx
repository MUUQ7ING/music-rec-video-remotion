import type { ReactNode } from 'react';
import { IconKey } from './ui/IconKey';

export function MonitorScreen({ currentTime, duration, label, meter, children, aspectRatio, onTogglePlayback }: {
  currentTime: string;
  duration: string;
  label: string;
  meter: ReactNode;
  children: ReactNode;
  aspectRatio?: number;
  onTogglePlayback: () => void;
}) {
  return (
    <div className="screen-bezel">
      <div className="screen-frame" data-testid="monitor-screen">
        <div className="screen-bar monitor-glass-heading">
          <div className="monitor-time">
            <span className="monitor-playhead">{currentTime}</span>
            <span className="monitor-duration">/ {duration}</span>
          </div>
          <span>{label}</span>
        </div>
        <div
          className="screen-stage"
          data-testid="monitor-stage"
          style={{ aspectRatio }}
          tabIndex={-1}
          onClick={event => {
            if (document.fullscreenElement === event.currentTarget &&
                event.target instanceof Element && !event.target.closest('button')) onTogglePlayback();
          }}
          onKeyDown={event => {
            if (document.fullscreenElement === event.currentTarget &&
                event.target === event.currentTarget && event.code === 'Space') {
              event.preventDefault();
              onTogglePlayback();
            }
          }}
        >
          {children}
          <div className="fullscreen-controls">
            <IconKey
              icon="exit-fullscreen"
              label="Exit video fullscreen"
              data-testid="exit-fullscreen-btn"
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen();
              }}
            />
          </div>
        </div>
        {meter}
      </div>
    </div>
  );
}
