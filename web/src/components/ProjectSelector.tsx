import { createPortal } from 'react-dom';
import { useProjectSelector } from '../state/useProjectSelector';
import { useStudioStore } from '../state/useStudioStore';
import { ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { isPublicDemo } from '../api/publicDemo';
import { TactileButton } from './ui/TactileButton';

export function WorkbenchProject() {
  const { playlist } = useStudioStore();
  const projectName = playlist.output_sequence_name || '未命名项目';

  return (
    <div className="project-module" role="group" aria-label="Project">
      <ProjectSelector projectName={projectName} />
    </div>
  );
}

function ProjectSelector({ projectName }: { projectName: string }) {
  const {
    playlist, projects, switching, error, creating, rename, setRename, deleting, name, setName,
    duplicate, setDuplicate, dialog, focusRenameInput, active, busy, openDialog, dialogTitle,
    renameProject, createProject, deleteProject, activateProject, cancelCreate, cancelDelete, beginDelete, beginCreate
  } = useProjectSelector();

  return (
    <div className="project-selector workbench-island">
      <div
        className="project-display project-nameplate"
        onClick={openDialog}
      >
        <span className="te-led green project-nameplate-led" aria-hidden="true" />
        <span className="project-display-title" title={projectName} data-testid="project-display">
          {projectName}
        </span>
        {isPublicDemo && <span className="project-demo-tag">DEMO</span>}
      </div>
      <button
        type="button"
        className="project-key project-nameplate-trigger"
        data-testid="project-key"
        aria-haspopup="dialog"
        aria-label={isPublicDemo ? '重命名项目' : '切换与管理项目'}
        data-control-tooltip={isPublicDemo ? '重命名当前项目' : '切换、新建或管理项目'}
        onClick={openDialog}
      >
        <ChevronDown size={13} className="project-nameplate-chevron" aria-hidden="true" />
      </button>

      {/* A save-error toast hides the toolbar from assistive technology.
          Keep the open project dialog and its retry actions accessible. */}
      {createPortal(
        <dialog ref={dialog} className="project-create-dialog outer-hardware-dialog" aria-labelledby="project-manager-title">
          <div className="outer-dialog-head">
            <h2 id="project-manager-title" className="outer-dialog-title">{dialogTitle}</h2>
            <button
              type="button"
              className="outer-esc-key"
              aria-label="关闭项目管理窗口"
              data-control-tooltip="关闭弹窗 (Esc)"
              onClick={() => dialog.current?.close()}
            >
              ESC
            </button>
          </div>

          <div className="outer-dialog-body">
            {rename !== undefined ? (
              <form className="outer-dialog-form" onSubmit={event => {
                event.preventDefault();
                renameProject(rename);
              }}>
                <label className="outer-field">
                  <span className="outer-field-label">项目名称</span>
                  <input
                    ref={focusRenameInput}
                    className="te-input project-name-editor"
                    data-testid="seq-name-input"
                    aria-label="项目名称"
                    placeholder="输入新的项目名称…"
                    required
                    value={rename}
                    onChange={event => setRename(event.target.value)}
                  />
                </label>
                <div className="project-create-actions outer-dialog-foot">
                  <TactileButton variant="ghost" onClick={() => isPublicDemo ? dialog.current?.close() : setRename(undefined)}>取消</TactileButton>
                  <TactileButton variant="accent" type="submit" disabled={!rename.trim()}>保存名称</TactileButton>
                </div>
              </form>
            ) : creating ? (
              <form className="outer-dialog-form" onSubmit={event => {
                event.preventDefault();
                void createProject();
              }}>
                <label className="outer-field">
                  <span className="outer-field-label">新项目名称</span>
                  <input
                    className="te-input"
                    required
                    maxLength={100}
                    placeholder="例如：2026 夏日歌单推荐"
                    value={name}
                    onChange={event => setName(event.target.value)}
                  />
                </label>
                <label className="outer-checkbox-row">
                  <input type="checkbox" checked={duplicate} onChange={event => setDuplicate(event.target.checked)} />
                  <span>复制当前歌单与剪辑参数</span>
                </label>
                <div className="project-create-actions outer-dialog-foot">
                  <TactileButton variant="ghost" disabled={switching} onClick={cancelCreate}>返回</TactileButton>
                  <TactileButton variant="accent" type="submit" disabled={busy || !name.trim()}>创建项目</TactileButton>
                </div>
              </form>
            ) : deleting ? (
              <div className="outer-dialog-form">
                <p className="outer-dialog-desc">确认将「<strong>{deleting.name}</strong>」移入项目回收站？原始音视频素材文件仍会保留在磁盘中。</p>
                <div className="project-create-actions outer-dialog-foot">
                  <TactileButton variant="ghost" disabled={switching} onClick={cancelDelete}>返回</TactileButton>
                  <TactileButton variant="danger" disabled={busy} onClick={() => deleteProject(deleting.id)}>确认移入回收站</TactileButton>
                </div>
              </div>
            ) : (
              <>
                <ul className="project-list">
                  {projects.map(project => {
                    const isActive = project.id === active;
                    const displayName = isActive ? playlist.output_sequence_name || project.name : project.name;
                    return (
                      <li key={project.id} aria-current={isActive ? 'true' : undefined}>
                        <div className="project-list-info">
                          <span className={isActive ? 'te-led green' : 'te-led off'} aria-hidden="true" />
                          <span className="project-list-name">{displayName}</span>
                          {isActive && <span className="project-active-badge">当前</span>}
                        </div>
                        <div className="project-list-actions">
                          {isActive ? (
                            <TactileButton size="xs" aria-label="重命名当前项目" title="重命名当前项目" onClick={() => setRename(displayName)}>
                              <Pencil size={13} aria-hidden="true" />
                            </TactileButton>
                          ) : (
                            <TactileButton size="xs" title="切换到该项目" disabled={busy} onClick={() => activateProject(project.id)}>切换</TactileButton>
                          )}
                          <TactileButton
                            size="xs"
                            variant="danger"
                            disabled={busy || projects.length < 2}
                            aria-label={`删除项目 ${displayName}`}
                            title="将该项目移入回收站"
                            onClick={() => beginDelete({ ...project, name: displayName })}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </TactileButton>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <div className="project-create-actions outer-dialog-foot">
                  <TactileButton variant="ghost" onClick={() => dialog.current?.close()}>关闭</TactileButton>
                  <TactileButton
                    variant="accent"
                    disabled={busy}
                    onClick={beginCreate}
                  >
                    <Plus size={13} aria-hidden="true" />
                    <span>新建项目</span>
                  </TactileButton>
                </div>
              </>
            )}
            {error && <p className="outer-dialog-error" role="alert">{error}</p>}
          </div>
        </dialog>,
        document.body,
      )}
    </div>
  );
}
