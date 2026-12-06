import { useEditorSave } from '../state/editorSave';
import { OutroControls } from '../components/OverlayControls';
import { PanelLegend } from '../components/ui/PanelLegend';
import { RotaryKnob } from '../components/ui/RotaryKnob';
import { Bay } from '../components/ui/Bay';
import { IconKey } from '../components/ui/IconKey';
import { Segmented } from '../components/ui/Segmented';
import { Switch } from '../components/ui/Switch';
import { useStudioStore } from '../state/useStudioStore';
import { TRANSITION_OPTIONS, type IntroBgMode } from '../types/studio';

export function IntroGlobalView({ embedded = false, onPreview }: { embedded?: boolean; onPreview?: (frame: number) => void } = {}) {
  const { save } = useEditorSave();
  const {
    playlist,
    introPageCount,
    totalDurationStr,
    isSaving,
    updateIntroField,
    setIntroBgMode,
    updateGlobalTransition,
  } = useStudioStore();

  const intro = playlist.intro;
  const transition = playlist.transition;
  const isBeatUnit = transition.video_beats != null || transition.audio_beats != null;
  const resW = playlist.resolution?.width || 1920;
  const resH = playlist.resolution?.height || 1080;
  const fps = playlist.fps || 60;
  const trackCount = (playlist.songs || []).length;

  return (
    <>
      <div className="deck-bar intro-deck-bar">
        <div className="deck-bar-left">
          <div className="deck-id">
            <span className="deck-index">00</span>
            <div className="deck-title-wrap">
              <div className="deck-title" data-testid={embedded ? undefined : 'deck-title'}>
                <PanelLegend label="开场白与全局转场" legend="Intro & Global Transition" />
              </div>
            </div>
          </div>
        </div>
        <div className="deck-bar-right">
          <IconKey
            icon="save"
            label="保存全局配置"
            variant="accent"
            size="icon"
            disabled={isSaving}
            data-testid="intro-save-btn"
            onClick={() => void save({ successMessage: '开场白与全局转场配置已保存' })}
          />
        </div>
      </div>

      <div className={embedded ? 'deck-body' : 'deck-body intro-deck-body'}>
        <div className="meta-grid intro-grid">
          <Bay
            className="intro-settings"
            title={<PanelLegend label="开场白" legend="Intro" />}
            right={
              <span className="mono" data-testid="intro-page-badge">
                {intro.enabled
                  ? `${introPageCount} PAGE · ${intro.duration}S`
                  : `${introPageCount} PAGE · BYPASSED`}
              </span>
            }
          >
            <div className="intro-fields">
              <div className="switch-row">
                <span>启用片头开场白</span>
                <Switch
                  checked={Boolean(intro.enabled)}
                  onChange={(next) => updateIntroField({ enabled: next })}
                  label="启用片头开场白"
                  testId="intro-enabled-switch"
                />
              </div>

              <div className="switch-row">
                <span>自动计算开场白时长</span>
                <Switch
                  checked={intro.auto_duration !== false}
                  onChange={(next) =>
                    updateIntroField({ auto_duration: next }, { recalc: next })
                  }
                  label="自动计算开场白时长"
                  testId="intro-auto-dur-switch"
                />
              </div>

              <div className="field-grid-2 intro-dur-bg-grid">
                <div className="field">
                  <label className="field-label" htmlFor="intro-duration">
                    <PanelLegend label="时长（秒）" legend="Duration (s)" />
                  </label>
                  <input
                    id="intro-duration"
                    type="number"
                    step="0.5"
                    min="2"
                    className="te-input mono"
                    disabled={intro.auto_duration !== false}
                    value={intro.duration ?? 8}
                    onChange={(e) =>
                      updateIntroField({ duration: parseFloat(e.target.value) || 8 })
                    }
                  />
                </div>
                <div className="field">
                  <div className="field-label" id="intro-background-label">
                    <PanelLegend label="背景模式" legend="Background" />
                  </div>
                  <div role="group" aria-labelledby="intro-background-label">
                    <Segmented<IntroBgMode>
                      value={intro.bg_mode || 'blur_first_song'}
                      onChange={setIntroBgMode}
                      options={[
                        { value: 'blur_first_song', label: 'BLUR TRK 01', icon: 'blend', tooltip: '首曲模糊' },
                        { value: 'black', label: 'BLACK', icon: 'stop', tooltip: '纯黑' },
                        { value: 'image', label: 'IMAGE', icon: 'image', tooltip: '自定义图片' },
                      ]}
                    />
                  </div>
                </div>
              </div>

              {intro.bg_mode === 'image' ? (
                <div className="field">
                  <label className="field-label" htmlFor="intro-background-image">
                    <PanelLegend label="背景图片路径" legend="Image Path" />
                  </label>
                  <input
                    id="intro-background-image"
                    type="text"
                    className="te-input mono"
                    value={intro.bg_image || ''}
                    onChange={(e) => updateIntroField({ bg_image: e.target.value })}
                    placeholder="covers/intro_bg.jpg"
                  />
                </div>
              ) : null}

              <div className="field intro-copy">
                <div className="intro-copy-label">
                  <label className="field-label" htmlFor="intro-copy">
                    <PanelLegend label="开场白文案" legend="Intro Copy" />
                  </label>
                </div>
                <textarea
                  id="intro-copy"
                  rows={6}
                  className="te-textarea"
                  data-testid="intro-text-input"
                  value={intro.text || ''}
                  onChange={(e) =>
                    updateIntroField({ text: e.target.value }, { recalc: true })
                  }
                  placeholder="Intro copy (blank line to paginate)…"
                />
              </div>
            </div>
          </Bay>

          <div className="meta-col panel-stack">
            <OutroControls onPreview={onPreview} />
            <Bay title={<PanelLegend label="全局转场" legend="Transition" />}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8, alignItems: 'end' }}>
                  <div className="field">
                    <label className="field-label" htmlFor="intro-video-transition">
                      <PanelLegend label="画面转场" legend="Video Transition" />
                    </label>
                    <select
                      id="intro-video-transition"
                      className="te-select"
                      data-testid="global-transition-select"
                      value={transition.video_style || 'cross_dissolve'}
                      onChange={(e) =>
                        updateGlobalTransition({ video_style: e.target.value })
                      }
                    >
                      {TRANSITION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <div className="field-label" id="transition-unit-label">
                      <PanelLegend label="单位" legend="Unit" />
                    </div>
                    <div role="group" aria-labelledby="transition-unit-label">
                      <Segmented<'sec' | 'beat'>
                        value={isBeatUnit ? 'beat' : 'sec'}
                        onChange={(unit) => {
                          if (unit === 'beat') {
                            updateGlobalTransition({
                              video_beats: transition.video_beats ?? 1,
                              audio_beats: transition.audio_beats ?? 2,
                            });
                          } else {
                            updateGlobalTransition({
                              video_beats: null,
                              audio_beats: null,
                            });
                          }
                        }}
                        options={[
                          { value: 'sec', label: '秒', tooltip: '按秒设置转场时长', testId: 'transition-unit-sec' },
                          { value: 'beat', label: '拍', tooltip: '按出场歌曲 BPM 拍数设置转场时长', testId: 'transition-unit-beat' },
                        ]}
                      />
                    </div>
                  </div>
                </div>

                <div className="field-grid-2 transition-knobs">
                  {isBeatUnit ? (
                    <>
                      <RotaryKnob
                        label="Video beats"
                        tone="orange"
                        min={0.25}
                        max={8}
                        exactMax={8}
                        step={0.25}
                        unit="拍"
                        value={transition.video_beats ?? 1}
                        defaultValue={1}
                        onChange={video_beats => updateGlobalTransition({ video_beats })}
                      />
                      <RotaryKnob
                        label="Audio beats"
                        tone="ivory"
                        min={0.25}
                        max={8}
                        exactMax={8}
                        step={0.25}
                        unit="拍"
                        value={transition.audio_beats ?? 2}
                        defaultValue={2}
                        onChange={audio_beats => updateGlobalTransition({ audio_beats })}
                      />
                    </>
                  ) : (
                    <>
                      <RotaryKnob
                        label="Video duration"
                        tone="orange"
                        min={0}
                        max={Math.max(3, Math.ceil(transition.video_duration ?? 0.6))}
                        exactMax={Infinity}
                        step={0.1}
                        unit="s"
                        value={transition.video_duration ?? 0.6}
                        defaultValue={0.6}
                        onChange={video_duration => updateGlobalTransition({ video_duration })}
                      />
                      <RotaryKnob
                        label="Audio crossfade"
                        tone="ivory"
                        min={0}
                        max={Math.max(3, Math.ceil(transition.audio_duration ?? 0.8))}
                        exactMax={Infinity}
                        step={0.1}
                        unit="s"
                        value={transition.audio_duration ?? 0.8}
                        defaultValue={0.8}
                        onChange={audio_duration => updateGlobalTransition({ audio_duration })}
                      />
                    </>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'end' }}>
                  <div className="field">
                    <label className="field-label" htmlFor="intro-transition-sfx">
                      <PanelLegend label="转场音效" legend="SFX" />
                    </label>
                    <select
                      id="intro-transition-sfx"
                      className="te-select"
                      data-testid="transition-sfx-select"
                      value={transition.sfx || 'none'}
                      onChange={(e) =>
                        updateGlobalTransition({
                          sfx: e.target.value as 'none' | 'whoosh' | 'riser_impact',
                        })
                      }
                    >
                      <option value="none">无（None）</option>
                      <option value="whoosh">气流扫频（Whoosh）</option>
                      <option value="riser_impact">上升 + 冲击（Riser + Impact）</option>
                    </select>
                  </div>

                  <div className="field" style={{ alignItems: 'flex-end' }}>
                    <div className="field-label">
                      <PanelLegend label="低频交换" legend="Bass" />
                    </div>
                    <div style={{ height: 32, display: 'flex', alignItems: 'center' }}>
                      <Switch
                        checked={Boolean(transition.bass_swap)}
                        onChange={(next) => updateGlobalTransition({ bass_swap: next })}
                        label="DJ 低频交换"
                        testId="transition-bass-swap-switch"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </Bay>

            <Bay title={<PanelLegend label="输出规格" legend="Output" />}>
              <div className="telemetry-list">
                <div className="telemetry-row">
                  <span className="te-led green" />
                  <span>CANVAS</span>
                  <span className="telemetry-path">
                    {resW}×{resH} · {fps} FPS
                  </span>
                </div>
                <div className="telemetry-row">
                  <span className={trackCount > 0 ? 'te-led green' : 'te-led off'} />
                  <span>TRACKS</span>
                  <span className="telemetry-path">
                    {trackCount} TRACKS · {totalDurationStr} TOTAL
                  </span>
                </div>
              </div>
            </Bay>
          </div>
        </div>
      </div>
    </>
  );
}
