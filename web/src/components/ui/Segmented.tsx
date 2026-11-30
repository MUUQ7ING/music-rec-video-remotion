import { Icon, Segmented as AndeusSegmented } from '@andeus/ui';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  testId?: string;
  icon?: string;
}

export interface SegmentedProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  size?: 's' | 'm';
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className = '',
  size = 's',
}: SegmentedProps<T>) {
  return (
    <div className={`andeus-tabs ${className}`}>
      <AndeusSegmented
        size={size}
        value={value}
        onChange={onChange}
        options={options.map(option => ({
          value: option.value,
          label: option.icon ? (
            <span className="segment-icon" data-testid={option.testId} title={option.label}>
              <Icon name={option.icon} size={16} aria-hidden="true" />
              <span className="segment-icon-label">{option.label}</span>
            </span>
          ) : <span className="segment-text" data-testid={option.testId} title={option.label}>{option.label}</span>,
        }))}
      />
    </div>
  );
}
