import { useEffect, useState } from 'react';
import { shortcutLabel, useShortcuts } from '../state/shortcuts';

export function TransportKeycaps() {
  const { binding } = useShortcuts();
  const [shiftHeld, setShiftHeld] = useState(false);

  useEffect(() => {
    const update = (event: KeyboardEvent) => setShiftHeld(event.shiftKey);
    const reset = () => setShiftHeld(false);
    window.addEventListener('keydown', update);
    window.addEventListener('keyup', update);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('keydown', update);
      window.removeEventListener('keyup', update);
      window.removeEventListener('blur', reset);
    };
  }, []);

  const regular = [binding('back'), binding('forward')].map(shortcutLabel).join(' / ');
  const fast = [binding('backFast'), binding('forwardFast')].map(shortcutLabel).join(' / ');

  return (
    <div className="transport-keycaps" aria-label="剪辑快捷键">
      <kbd data-testid="transport-seek-keycap" title={`${regular}：0.5 秒 · ${fast}：2 秒`}>
        <span>{shiftHeld ? fast : regular}</span><span>{shiftHeld ? '2 s' : '0.5 s'}</span>
      </kbd>
    </div>
  );
}
