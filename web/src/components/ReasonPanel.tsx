import { PanelLegend } from './ui/PanelLegend';
import { IconKey } from './ui/IconKey';
import { useStudioStore } from '../state/useStudioStore';
import { splitReasonParagraphs } from '../utils/time';
import { Segmented } from './ui/Segmented';

export function ReasonPanel({ onStamp, bilingual = true }: { onStamp?: (index: number) => void; bilingual?: boolean } = {}) {
  const {
    activeClipIdx,
    activeClip,
    isSaving,
    setClipReason,
    setClipReasonMode,
    setClipReasonTiming,
    stampClipReasonTiming,
    applyTrimAndSave,
  } = useStudioStore();

  const reason = activeClip?.reason || '';
  const reasonMode = activeClip?.reason_mode === 'manual' ? 'manual' : 'auto';
  const timings = Array.isArray(activeClip?.reason_timings) ? activeClip.reason_timings : [];
  const paragraphs = splitReasonParagraphs(reason);

  return (
    <section className="panel-box reason-col" data-testid="reason-panel">
      <div className="panel-head">
        {bilingual ? <PanelLegend label="文案" legend={`Copy · ${activeClipIdx + 1}`} /> : <span>COPY · {activeClipIdx + 1}</span>}
        <Segmented
          value={reasonMode}
          onChange={setClipReasonMode}
          options={[
            { value: 'auto', label: 'Auto timing', icon: 'zap', testId: 'reason-mode-auto' },
            { value: 'manual', label: 'Manual timing', icon: 'edit', testId: 'reason-mode-manual' },
          ]}
        />
      </div>

      <div className="reason-body">
        <textarea
          className="te-textarea reason-textarea"
          data-testid="reason-textarea"
          value={reason}
          onChange={(e) => setClipReason(e.target.value)}
          aria-label="Recommendation copy"
          placeholder="Write a recommendation…"
        />

        {reasonMode === 'manual' && paragraphs.length > 1 ? (
          <div className="timing-list">
            {paragraphs.map((p, pIdx) => (
              <div
                key={pIdx}
                className="timing-row"
                data-testid={`timing-row-${pIdx}`}
              >
                <span className="mono">P{pIdx + 1}</span>
                <span className="timing-snippet">{p}</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  className="te-input mono"
                  value={timings[pIdx] ?? 0}
                  onChange={(e) =>
                    setClipReasonTiming(pIdx, parseFloat(e.target.value) || 0)
                  }
                />
                <IconKey
                  icon="stamp"
                  label="Stamp at playhead"
                  size="xs"
                  onClick={() => (onStamp ?? stampClipReasonTiming)(pIdx)}
                />
              </div>
            ))}
          </div>
        ) : null}

        <div className="reason-footer">
          <kbd className="transport-hint">⌘ / Ctrl + S</kbd>
          <IconKey
            icon="save"
            label="Save trim and copy"
            disabled={isSaving}
            data-testid="apply-trim-save-btn"
            onClick={() => applyTrimAndSave()}
          />
        </div>
      </div>
    </section>
  );
}
