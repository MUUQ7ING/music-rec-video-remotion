import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { useBackdropPrefs } from '../state/backdropPrefs';
import { useStudioStore } from '../state/useStudioStore';
import { coverSrc } from '../utils/time';

function formatPixel(value: number) {
  const rounded = Math.round(value);
  return (rounded < 0 ? '−' : '') + String(Math.abs(rounded)).padStart(3, '0');
}

export function WorkbenchBackdrop({
  shellRef,
  viewMode = 'flat',
}: {
  shellRef: RefObject<HTMLDivElement | null>;
  viewMode?: 'flat' | 'loading' | 'projected';
}) {
  const { activeSong } = useStudioStore();
  const { config } = useBackdropPrefs();
  const surfaceRef = useRef<HTMLDivElement>(null);
  const xRef = useRef<HTMLSpanElement>(null);
  const yRef = useRef<HTMLSpanElement>(null);
  const is3d = viewMode !== 'flat';
  const ambientCover = activeSong ? coverSrc(activeSong) : '';
  const isCustom = config.mode === 'custom';

  useEffect(() => {
    const shell = shellRef.current;
    const surface = surfaceRef.current;
    const x = xRef.current;
    const y = yRef.current;
    if (!shell || !surface || !x || !y) return;

    const readPosition = () => {
      if (shell.hasAttribute('data-workstation3d')) return;
      const { left, top, width, height } = shell.getBoundingClientRect();
      x.textContent = formatPixel(left);
      y.textContent = formatPixel(top);
      surface.style.setProperty('--workbench-center-x', `${left + width / 2}px`);
      surface.style.setProperty('--workbench-center-y', `${top + height / 2}px`);
      surface.style.setProperty('--workbench-case-left', `${left}px`);
      surface.style.setProperty('--workbench-case-bottom', `${top + height}px`);
      surface.style.setProperty('--workbench-case-width', `${width}px`);
      surface.style.setProperty('--workbench-case-height', `${height}px`);
    };

    const sizeObserver = new ResizeObserver(readPosition);
    const positionObserver = new MutationObserver(readPosition);
    sizeObserver.observe(shell);
    positionObserver.observe(shell, { attributes: true, attributeFilter: ['style'] });
    const parent = shell.parentElement;
    if (parent) {
      sizeObserver.observe(parent);
      positionObserver.observe(parent, {
        attributes: true,
        attributeFilter: ['data-companion-visible', 'data-hud-visible', 'style'],
      });
      parent.addEventListener('scroll', readPosition, { passive: true });
    }
    window.addEventListener('resize', readPosition);
    window.addEventListener('scroll', readPosition, { passive: true });
    readPosition();

    return () => {
      sizeObserver.disconnect();
      positionObserver.disconnect();
      parent?.removeEventListener('scroll', readPosition);
      window.removeEventListener('resize', readPosition);
      window.removeEventListener('scroll', readPosition);
    };
  }, [shellRef]);

  const surfaceVars = {
    ...(isCustom ? { '--workbench-surface': config.baseColor } : {}),
    '--backdrop-blur': `${config.blur}px`,
    '--backdrop-brightness': `${config.brightness}%`,
    '--backdrop-saturate': `${config.saturate}%`,
    '--backdrop-opacity': String(config.opacity / 100),
    '--backdrop-grid-scale': String(config.gridOpacity / 100),
  } as CSSProperties;

  const ambientStyle: CSSProperties = isCustom
    ? {
        backgroundImage: `radial-gradient(ellipse 68% 64% at 24% 26%, ${config.primaryColor}, transparent 68%), radial-gradient(ellipse 64% 62% at 78% 74%, ${config.secondaryColor}, transparent 68%)`,
      }
    : ambientCover
      ? { backgroundImage: `url("${ambientCover}")` }
      : {};

  return (
    <>
      <div
        ref={surfaceRef}
        className="workbench-surface"
        data-view-mode={is3d ? '3d' : '2d'}
        data-backdrop-mode={config.mode}
        style={surfaceVars}
        aria-hidden="true"
      >
        <div
          className="workbench-ambient-glow"
          data-active={isCustom || ambientCover ? 'true' : undefined}
          style={ambientStyle}
        />
        <div className="workbench-dot-grid" />
      </div>
      <div
        className="workbench-marks"
        data-view-mode={is3d ? '3d' : '2d'}
        aria-hidden="true"
      >
        <span className="workbench-crosshair" />
        <span className="workbench-crosshair" />
        <span className="workbench-crosshair" />
        <span className="workbench-crosshair" />
        <span className="workbench-surface-tag">
          MRV-02 STUDIO DESK · <span className="workbench-mode-code">{is3d ? '3D' : '2D'}</span>
        </span>
        <span className="workbench-coordinates">
          X <span ref={xRef} className="workbench-digits">000</span> / Y <span ref={yRef} className="workbench-digits">000</span>
        </span>
      </div>
    </>
  );
}
