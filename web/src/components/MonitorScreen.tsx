import type { ReactNode } from 'react';

export function MonitorScreen({ currentTime, duration, label, meter, children, aspectRatio }: {
  currentTime: string;
  duration: string;
  label: string;
  meter: ReactNode;
  children: ReactNode;
  aspectRatio?: number;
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
        <div className="screen-stage" style={{ aspectRatio }}>{children}</div>
        {meter}
      </div>
    </div>
  );
}
