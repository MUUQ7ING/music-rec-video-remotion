import { useEffect, useRef, type RefObject } from 'react';

function formatPixel(value: number) {
  const rounded = Math.round(value);
  return (rounded < 0 ? '−' : '') + String(Math.abs(rounded)).padStart(3, '0');
}

export function WorkbenchBackdrop({ shellRef }: { shellRef: RefObject<HTMLDivElement | null> }) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const xRef = useRef<HTMLSpanElement>(null);
  const yRef = useRef<HTMLSpanElement>(null);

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

  return (
    <>
      <div ref={surfaceRef} className="workbench-surface" aria-hidden="true" />
      <div className="workbench-marks" aria-hidden="true">
        <span className="workbench-crosshair" />
        <span className="workbench-crosshair" />
        <span className="workbench-crosshair" />
        <span className="workbench-crosshair" />
        <span className="workbench-label">MRV-02 · WORKBENCH</span>
        <span className="workbench-coordinates">
          X <span ref={xRef} className="workbench-digits">000</span> / Y <span ref={yRef} className="workbench-digits">000</span>
        </span>
      </div>
    </>
  );
}
