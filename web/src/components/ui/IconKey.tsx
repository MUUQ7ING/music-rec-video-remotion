import { Icon } from '@andeus/ui';
import { TactileButton, type TactileButtonProps } from './TactileButton';

const editGlyphs = {
  'jump-in': 'M3 4h2v16H3zM7 11h2V9h2V7h2v4h8v2h-8v4h-2v-2H9v-2H7z',
  'jump-out': 'M19 4h2v16h-2zM3 11h8V7h2v2h2v2h2v2h-2v2h-2v2h-2v-4H3z',
  align: 'M13 3h2v18h-2zM3 6h7v2H3zM3 11h7v2H3zM3 16h7v2H3zM17 11h4v2h-4z',
  stop: 'M5 5h14v14H5z',
  moon: 'M14 2h-4v2H6v2H4v2H2v8h2v2h2v2h4v2h6v-2h4v-2h2v-4h-6v-2h-2V8h-2V4h2z',
  sun: 'M11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM4 4h2v2H4zM18 4h2v2h-2zM4 18h2v2H4zM18 18h2v2h-2zM9 7h6v2h2v6h-2v2H9v-2H7V9h2z',
  fullscreen: 'M3 3h8v2H5v6H3zM13 3h8v8h-2V5h-6zM3 13h2v6h6v2H3zM19 13h2v8h-8v-2h6z',
  'exit-fullscreen': 'M7 3h2v6H3V7h4zM15 3h2v4h4v2h-6zM3 15h6v6H7v-4H3zM15 15h6v2h-4v4h-2z',
  stamp: 'M5 3h14v2h2v8h-7v7h-2v-7H5zM7 5v6h12V5zM4 19h5v2H4zM16 19h4v2h-4z',
};

type LibraryIcon = 'clock' | 'close' | 'eye' | 'folder' | 'grid' | 'layout' |
  'list' | 'pause' | 'play' | 'plus' | 'reload' | 'repeat' | 'save' | 'trash' | 'zap';

export function IconKey({ icon, label, className, readout, ...props }: Omit<TactileButtonProps, 'children'> & {
  icon: LibraryIcon | keyof typeof editGlyphs;
  label: string;
  readout?: string;
}) {
  const path = Object.hasOwn(editGlyphs, icon) ? editGlyphs[icon as keyof typeof editGlyphs] : undefined;
  return (
    <TactileButton
      {...props}
      className={className ? `icon-key ${className}` : 'icon-key'}
      aria-label={label}
      title={label}
    >
      {path ? (
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" shapeRendering="crispEdges">
          <path d={path} fill="currentColor" fillRule="evenodd" />
        </svg>
      ) : <Icon name={icon} size={16} aria-hidden="true" />}
      {readout && <span className="icon-key-readout">{readout}</span>}
    </TactileButton>
  );
}
