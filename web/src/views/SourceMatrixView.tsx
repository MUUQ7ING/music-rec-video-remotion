import { Icon } from '@andeus/ui';
import { IconKey } from '../components/ui/IconKey';
import { TrackDeleteKey, TrackDetailsFields } from '../components/TrackDetailsFields';
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { MusicSearch } from '../components/MusicSearch';
import { PanelLegend } from '../components/ui/PanelLegend';
import { Bay } from '../components/ui/Bay';
import { SafeImage } from '../components/ui/SafeImage';
import { Segmented } from '../components/ui/Segmented';
import { TactileButton } from '../components/ui/TactileButton';
import { useActiveCandidates, useStudioStore } from '../state/useStudioStore';
import { coverSrc } from '../utils/time';
import { getDirectVideoUrl } from '../utils/songSearch';

export function SourceMatrixView() {
  const {
    playlist,
    activeIdx,
    activeSong,
    activeMediaUrl,
    activeSourceMode,
    setCustomQuery,
    showCandidateGallery,
    setSourceGalleryOpen,
    openCandidateGallery,
    setPlatform,
    searchCandidates,
    sourceCanPlayVideo,
    setSourceMode,
    adoptCandidate,
    uploadingLocal,
    uploadLocalFile,
    downloadSingle,
    downloadNeteaseAudioSingle,
    dirty,
    isSaving,
    saveMeta,
    neteaseAudioCfg,
  } = useStudioStore();
  const { activePlatform, activeCandidates, customQuery, loadingCandidates, lockedCandidate } = useActiveCandidates();

  const [localDragActive, setLocalDragActive] = useState(false);
  const [stagePlaying, setStagePlaying] = useState(false);
  const [submittingDirectUrl, setSubmittingDirectUrl] = useState(false);
  const stageVideoRef = useRef<HTMLVideoElement | null>(null);
  const localUploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setStagePlaying(false);
  }, [activeIdx, activeMediaUrl, activeSourceMode]);

  if (!activeSong) return null;

  const videoUrl = getDirectVideoUrl(customQuery);
  const candidateActionDisabled = videoUrl
    ? submittingDirectUrl || (sourceCanPlayVideo && videoUrl === activeSong.youtube_url)
    : loadingCandidates || !customQuery.trim();

  const submitCandidateInput = async () => {
    if (candidateActionDisabled) return;
    if (!videoUrl) {
      await searchCandidates();
      return;
    }
    setSubmittingDirectUrl(true);
    try {
      await adoptCandidate({ url: videoUrl }, true);
    } finally {
      setSubmittingDirectUrl(false);
    }
  };

  const coverAsset = activeSong.media_by_source?.netease_cover;
  const coverVideoReady = Boolean(coverAsset?.file_path || coverAsset?.normalized_path);

  const toggleStagePlay = () => {
    const v = stageVideoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await uploadLocalFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setLocalDragActive(false);
    if (uploadingLocal) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      await uploadLocalFile(file);
    }
  };

  return (
    <div className="deck-body fill-mode source-panels panel-stack">
      <Bay
        title={<PanelLegend label="曲目资料" legend="Track Details" />}
        className={activeSong.netease_id || activeSong.qq_music_id ? 'netease-search-bay source-track-bound' : 'netease-search-bay'}
        testId="source-track-panel"
        right={
          <>
            {(activeSong.netease_id || activeSong.qq_music_id) && dirty && (
              <IconKey icon="save" label="保存修改" variant="accent" size="xs" disabled={isSaving} onClick={() => saveMeta()} />
            )}
            <TrackDeleteKey />
          </>
        }
      >
        {activeSong.netease_id || activeSong.qq_music_id ? (
          <TrackDetailsFields testId="source-track-details" />
        ) : (
          <MusicSearch key={JSON.stringify([playlist.project_id, activeIdx])} song={activeSong} />
        )}
      </Bay>
      <Bay
        title={<PanelLegend label="输入来源" legend="Input Source" />}
        className="source-routing"
        testId="source-routing"
      >
        <Segmented
          className="source-mode-seg"
          value={activeSourceMode}
          onChange={(m) => setSourceMode(m)}
          options={[
            {
              value: 'video_url',
              label: '视频链接',
              testId: 'source-mode-video_url',
            },
            {
              value: 'netease_cover',
              label: '封面合成',
              testId: 'source-mode-netease_cover',
            },
            {
              value: 'local',
              label: '本地视频',
              testId: 'source-mode-local',
            },
          ]}
        />
      </Bay>
      <div className={activeSourceMode === 'netease_cover' ? 'source-grid source-grid-cover' : 'source-grid'}>
        {activeSourceMode !== 'netease_cover' && (
          <section className="panel-box cand-bay" data-testid="cand-bay">
            {activeSourceMode === 'video_url' ? (
              <>
                <div className="panel-head">
                  <PanelLegend label="候选视频" legend="Candidate Preview" />
                  <span className="mono">
                    {showCandidateGallery
                      ? `${activeCandidates.length} RESULTS`
                      : lockedCandidate || activeSong.youtube_url
                        ? 'LOCKED'
                        : sourceCanPlayVideo
                          ? 'CACHED'
                          : 'STANDBY'}
                  </span>
                </div>
                <div className="cand-toolbar">
                  <input
                    type="text"
                    className="te-input"
                    style={{ flex: '1 1 180px', minWidth: 140 }}
                    data-testid="cand-search-input"
                    value={customQuery}
                    onChange={(e) => setCustomQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void submitCandidateInput();
                      }
                    }}
                    aria-label="视频检索关键词或链接"
                    placeholder="输入关键词或粘贴 B 站 / YouTube 链接"
                  />
                  <Segmented
                    value={activePlatform}
                    onChange={setPlatform}
                    options={[
                      { value: 'all', label: 'ALL' },
                      { value: 'bilibili', label: 'BILI' },
                      { value: 'youtube', label: 'YT' },
                    ]}
                  />
                  <TactileButton
                    size="sm"
                    className="cand-submit-btn"
                    disabled={candidateActionDisabled}
                    data-testid="cand-search-btn"
                    aria-label={videoUrl ? '下载链接视频' : '检索'}
                    onClick={() => void submitCandidateInput()}
                  >
                    <Icon name={videoUrl ? 'download' : 'search'} size={16} aria-hidden="true" />
                  </TactileButton>
                  <TactileButton
                    size="sm"
                    data-testid="cand-switch-btn"
                    onClick={() => {
                      if (showCandidateGallery) {
                        setSourceGalleryOpen(false);
                      } else {
                        openCandidateGallery();
                      }
                    }}
                  >
                    {showCandidateGallery ? '← 主视频' : '更换候选'}
                  </TactileButton>
                </div>

                {showCandidateGallery ? (
                  <div className="cand-scroll">
                    {loadingCandidates ? (
                      <div className="cand-empty">
                        <span>SEARCHING CANDIDATES...</span>
                      </div>
                    ) : activeCandidates.length === 0 ? (
                      <div className="cand-empty">
                        <span>{customQuery.trim() ? 'NO CANDIDATES FOUND · TRY CUSTOM QUERY' : '输入关键词检索视频'}</span>
                      </div>
                    ) : (
                      <div className="cand-grid">
                        {activeCandidates.map((cand, cIdx) => {
                          const selected = activeSong.youtube_url === cand.url;
                          return (
                            <div key={`${cand.id}-${cIdx}`} className={selected ? 'cand-card selected' : 'cand-card'}>
                              <TactileButton
                                customLayout
                                className="cand-select"
                                data-testid={`cand-card-${cIdx}`}
                                onClick={() => adoptCandidate(cand, false)}
                              >
                                <span className="cand-thumb">
                                  <SafeImage
                                    src={cand.thumbnail}
                                    alt={cand.title}
                                    fallback={<span className="mono">{cand.platform.toUpperCase()}</span>}
                                  />
                                  <span className="cand-badge tl">{cand.platform.toUpperCase()}</span>
                                  <span className="cand-badge br">{cand.duration_str || '--'}</span>
                                  {selected ? <span className="cand-badge tr">LOCKED</span> : null}
                                </span>
                                <span className="cand-title">{cand.title}</span>
                              </TactileButton>
                              <div className="cand-foot">
                                <span className="cand-uploader">{cand.uploader || 'Unknown'}</span>
                                <TactileButton size="xs" disabled={selected && sourceCanPlayVideo} onClick={() => adoptCandidate(cand, true)}>
                                  下载
                                </TactileButton>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="stage-focus" data-testid="locked-source-stage">
                    <div className="stage-screen">
                      <div className="screen-bezel stage-screen-bezel">
                        <div className="screen-frame">
                          <div className="screen-bar">
                            <span>VIDEO LINK</span>
                            <span>
                              {sourceCanPlayVideo
                                ? stagePlaying
                                  ? 'PLAYING'
                                  : 'READY'
                                : 'STANDBY'}
                            </span>
                          </div>
                          <div className="stage-video-wrap">
                            {sourceCanPlayVideo ? (
                              <video
                                key={activeMediaUrl}
                                ref={stageVideoRef}
                                src={activeMediaUrl}
                                playsInline
                                preload="metadata"
                                onPlay={() => setStagePlaying(true)}
                                onPause={() => setStagePlaying(false)}
                                onEnded={() => setStagePlaying(false)}
                              />
                            ) : (
                              <>
                                <SafeImage
                                  src={lockedCandidate?.thumbnail || coverSrc(activeSong)}
                                  alt={activeSong.title}
                                  className="stage-poster"
                                  fallback={null}
                                />
                                <div className="stage-overlay source-preview-overlay">
                                  <div className="mono">
                                    {lockedCandidate?.title || activeSong.youtube_url || activeSong.title}
                                  </div>
                                  <span className="source-preview-note">下载后可在这里预览</span>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="stage-focus-foot">
                      <span className="telemetry-path mono">
                        {activeSong.youtube_url || activeSong.file_path || 'NO SOURCE LINK'}
                      </span>
                      <div className="cand-actions">
                        {sourceCanPlayVideo ? (
                          <TactileButton
                            variant="dark"
                            size="sm"
                            onClick={() => toggleStagePlay()}
                          >
                            <Icon name={stagePlaying ? 'pause' : 'play'} size={16} aria-hidden="true" />
                            {stagePlaying ? 'PAUSE' : 'PREVIEW'}
                          </TactileButton>
                        ) : null}
                        {activeSong.youtube_url && !sourceCanPlayVideo ? (
                          <TactileButton variant="accent" size="sm" onClick={() => downloadSingle(activeIdx)}>
                            <Icon name="download" size={16} aria-hidden="true" />
                            下载视频
                          </TactileButton>
                        ) : null}
                        {activeSong.youtube_url ? (
                          <a
                            href={activeSong.youtube_url}
                            target="_blank"
                            rel="noreferrer"
                            className="te-btn te-btn-sm te-btn-ghost"
                          >
                            <Icon name="link" size={16} aria-hidden="true" />
                            打开原链接
                          </a>
                        ) : null}
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="panel-head">
                  <PanelLegend label="本地视频" legend="Local Video Stage" />
                  <span className="mono telemetry-path panel-head-path">
                    {activeSong.file_path || 'UNBOUND'}
                  </span>
                </div>
                <div className="stage-focus">
                  <input
                    ref={localUploadRef}
                    type="file"
                    accept="video/*,.mkv"
                    hidden
                    data-testid="local-upload-input"
                    onChange={handleFileChange}
                  />
                  {activeMediaUrl ? (
                    <>
                      <div className="stage-screen">
                        <div className="screen-bezel stage-screen-bezel">
                          <div className="screen-frame">
                            <div className="screen-bar">
                              <span>SYS.02 · LOCAL_STAGE</span>
                              <span>{stagePlaying ? 'PLAYING' : 'READY'}</span>
                            </div>
                            <div className="stage-video-wrap">
                              <video
                                key={activeMediaUrl}
                                ref={stageVideoRef}
                                src={activeMediaUrl}
                                playsInline
                                preload="metadata"
                                onPlay={() => setStagePlaying(true)}
                                onPause={() => setStagePlaying(false)}
                                onEnded={() => setStagePlaying(false)}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="stage-focus-foot">
                        <TactileButton
                          variant="dark"
                          size="sm"
                          onClick={() => toggleStagePlay()}
                        >
                          <Icon name={stagePlaying ? 'pause' : 'play'} size={16} aria-hidden="true" />
                          {stagePlaying ? 'PAUSE' : 'PREVIEW'}
                        </TactileButton>
                        <TactileButton size="sm" disabled={uploadingLocal} onClick={() => localUploadRef.current?.click()}>
                          <Icon name="upload" size={16} aria-hidden="true" />
                          {uploadingLocal ? '上传中…' : '更换视频'}
                        </TactileButton>
                      </div>
                    </>
                  ) : (
                    <TactileButton customLayout
                      className={
                        localDragActive ? 'stage-drop-hero drag-active' : 'stage-drop-hero'
                      }
                      onClick={() => localUploadRef.current?.click()}
                      disabled={uploadingLocal}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setLocalDragActive(true);
                      }}
                      onDragLeave={() => setLocalDragActive(false)}
                      onDrop={handleDrop}
                    >
                      <Icon name="upload" size={24} aria-hidden="true" />
                      <span className="mono">{uploadingLocal ? '上传中…' : '拖放或点击选择本地视频（MP4 / MOV / MKV）'}</span>
                    </TactileButton>
                  )}
                </div>
              </>
            )}
          </section>
        )}

        <div className="source-bay panel-stack" data-testid="source-bay">
          {activeSourceMode === 'netease_cover' && !coverVideoReady && (
            <Bay title={<PanelLegend label="素材操作" legend="Source Actions" />}>
              <TactileButton
                variant="accent"
                onClick={() => downloadNeteaseAudioSingle(activeIdx, 'video', neteaseAudioCfg.default_quality || 'flac')}
              >
                合成 1080P 封面视频
              </TactileButton>
            </Bay>
          )}

          <Bay title={<PanelLegend label="素材状态" legend="Media Status" />} testId="source-media-status">
            <div className="telemetry-list">
              <div className="telemetry-row">
                <span className={activeSong.has_audio ? 'te-led green' : 'te-led off'} />
                <span>AUDIO</span>
                <span className="telemetry-path">
                  {activeSong.has_audio ? `READY (${activeSong.audio_size_mb || 0}MB)` : 'NOT DOWNLOADED'}
                </span>
              </div>
              <div className="telemetry-row">
                <span className={activeSong.has_lyrics ? 'te-led green' : 'te-led off'} />
                <span>LYRICS</span>
                <span className="telemetry-path">{activeSong.has_lyrics ? 'READY' : 'NOT DOWNLOADED'}</span>
              </div>
              <div className="telemetry-row">
                <span className={activeSong.has_file ? 'te-led green' : 'te-led off'} />
                <span>RAW MV</span>
                <span className="telemetry-path">{activeSong.file_path || 'EMPTY'}</span>
              </div>
              <div className="telemetry-row">
                <span className={activeSong.has_normalized ? 'te-led green' : 'te-led off'} />
                <span>NORM</span>
                <span className="telemetry-path">{activeSong.normalized_path || 'EMPTY'}</span>
              </div>
            </div>
            {(!activeSong.has_audio || !activeSong.has_lyrics) && (
              <div className="empty-card-actions">
                <TactileButton
                  size="sm"
                  onClick={() => downloadNeteaseAudioSingle(activeIdx, 'audio', neteaseAudioCfg.default_quality || 'flac')}
                >
                  <Icon name="download" size={16} aria-hidden="true" />
                  下载音频和歌词
                </TactileButton>
              </div>
            )}
          </Bay>
        </div>
      </div>
    </div>
  );
}
