import { useEffect, useId, useRef, useState } from 'react';
import { shortcutChord, shortcutGroups, shortcutLabel, useShortcuts } from '../state/shortcuts';
import { IconKey } from './ui/IconKey';
import { TactileButton } from './ui/TactileButton';

type Action = (typeof shortcutGroups)[number]['commands'][number][0];

export function ShortcutSettings() {
  const { binding, rebind, reset, open, setOpen } = useShortcuts();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [recording, setRecording] = useState<Action>();
  const [conflict, setConflict] = useState('');

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);

  const stopRecording = () => {
    setRecording(undefined);
    setConflict('');
  };

  return (
    <>
      <IconKey icon="keyboard" label="快捷键设置" onClick={() => setOpen(true)} />
      <dialog ref={dialog} className="shortcut-dialog" aria-labelledby={title} onClose={() => { stopRecording(); setOpen(false); }}>
        <div className="panel-head">
          <strong id={title}>快捷键</strong>
          <IconKey size="xs" icon="close" label="关闭快捷键设置" onClick={() => setOpen(false)} />
        </div>
        <div className="shortcut-body">
          <p>点击按键以修改。录入时按 Backspace 清除，按 Esc 取消。</p>
          {recording && conflict && <p className="shortcut-conflict" role="alert">{conflict}</p>}
          {shortcutGroups.map(group => (
            <section key={group.label} aria-label={group.label}>
              <h3>{group.label}</h3>
              {group.commands.map(([id, label]) => (
                <div className="shortcut-row" key={id}>
                  <span>{label}</span>
                  <TactileButton
                    size="sm"
                    aria-label={`修改快捷键：${label}`}
                    onClick={() => { setRecording(id); setConflict(''); }}
                    onBlur={() => { if (recording === id) stopRecording(); }}
                    onKeyDown={event => {
                      if (recording !== id || event.key === 'Tab') return;
                      event.preventDefault();
                      event.stopPropagation();
                      if (event.key === 'Escape') { stopRecording(); return; }
                      const chord = event.key === 'Backspace' ? '' : shortcutChord(event);
                      if (event.key !== 'Backspace' && !chord) return;
                      const error = rebind(id, chord);
                      if (error) setConflict(error);
                      else stopRecording();
                    }}
                  >
                    {recording === id ? '按下快捷键…' : shortcutLabel(binding(id))}
                  </TactileButton>
                </div>
              ))}
            </section>
          ))}
        </div>
        <div className="shortcut-footer">
          <TactileButton size="sm" title="恢复所有快捷键为出厂默认" onClick={() => { reset(); stopRecording(); }}>RESET</TactileButton>
        </div>
      </dialog>
    </>
  );
}
