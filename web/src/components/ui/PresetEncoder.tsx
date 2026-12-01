import { RotaryKnob } from './RotaryKnob';

export function PresetEncoder({ label, tone, status, options, value, preview, testId, onBrowse, onConfirm, onCancel }: {
  label: string;
  tone: 'blue' | 'orange';
  status: string;
  options: Array<{ value: string; label: string }>;
  value: string;
  preview?: string;
  testId: string;
  onBrowse: (value: string) => void;
  onConfirm: (value: string, source: 'pointer' | 'keyboard') => void;
  onCancel: () => void;
}) {
  const index = Math.max(0, options.findIndex(option => option.value === (preview ?? value)));
  const current = options[index];
  const pending = preview !== undefined && preview !== value;

  return (
    <div className={status === 'CUSTOM' ? 'fx-select-field active' : 'fx-select-field'} data-tone={tone}>
      <div className="fx-block-head">
        <span className="fx-block-title">{label}</span>
        <span className="te-tag">{pending ? 'PREVIEW' : status}</span>
      </div>
      <div className="fx-encoder">
        <RotaryKnob
          label={label}
          tone={tone}
          value={index}
          min={0}
          max={options.length - 1}
          step={1}
          defaultValue={0}
          unit=""
          compact
          hideValue
          valueText={current.label}
          testId={testId}
          onChange={next => onBrowse(options[next].value)}
          onConfirm={source => { if (pending) onConfirm(current.value, source); }}
          onCancel={onCancel}
        />
        <div
          className="fx-encoder-readout"
          data-pending={pending}
          data-value={current.value}
          data-testid={`${testId}-readout`}
          title={current.label}
        >
          <span className="fx-encoder-index">{String(index + 1).padStart(2, '0')} / {String(options.length).padStart(2, '0')}</span>
          <span className="fx-encoder-name">{current.label}</span>
        </div>
      </div>
    </div>
  );
}
