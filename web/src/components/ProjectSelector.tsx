import { useEditorSave } from '../state/editorSave';
import { useCallback, useRef, useState } from 'react';
import { activateProjectApi, createProjectApi, deleteProjectApi, fetchProjectsApi } from '../api/client';
import { useStudioStatus, useStudioStore } from '../state/useStudioStore';
import { Pencil, Trash2 } from 'lucide-react';
import { isPublicDemo } from '../api/publicDemo';
import { IconKey } from './ui/IconKey';
import { TactileButton } from './ui/TactileButton';

type Project = { id: string; name: string };

export function WorkbenchProject() {
  const { playlist } = useStudioStore();
  const projectName = playlist.output_sequence_name || 'Untitled';

  return (
    <div className="project-module" role="group" aria-label="Project">
      <div className="project-display">
        <span className="project-display-title" title={projectName} data-testid="project-display">
          {projectName}
        </span>
      </div>
      <ProjectSelector />
    </div>
  );
}

function ProjectSelector() {
  const { save } = useEditorSave();
  const status = useStudioStatus();
  const { playlist, setSequenceName } = useStudioStore();
  const [projects, setProjects] = useState<Project[]>([]);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [rename, setRename] = useState<string>();
  const [deleting, setDeleting] = useState<Project>();
  const [name, setName] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const focusRenameInput = useCallback((input: HTMLInputElement | null) => {
    input?.focus();
    input?.select();
  }, []);
  const active = typeof playlist.project_id === 'string' ? playlist.project_id : 'default';
  const busy = switching || status.is_downloading || status.is_rendering || status.queue_count > 0;

  const changeProject = async (action: () => Promise<unknown>, reload = true) => {
    setSwitching(true);
    setError('');
    try {
      if (reload && !await save({ silent: true })) {
        setError('Save the current project before continuing.');
        return;
      }
      await action();
      if (reload) {
        window.location.reload();
      } else {
        setProjects((await fetchProjectsApi()).projects);
        setDeleting(undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change project.');
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="project-selector">
      <IconKey
        icon="folder"
        className="project-key"
        data-testid="project-key"
        aria-haspopup="dialog"
        label={isPublicDemo ? '重命名项目' : '切换与管理项目'}
        onClick={() => {
          setCreating(false);
          setDeleting(undefined);
          setError('');
          setRename(isPublicDemo ? playlist.output_sequence_name : undefined);
          dialog.current?.showModal();
          if (!isPublicDemo) {
            fetchProjectsApi().then(data => setProjects(data.projects)).catch(() => setError('Unable to load projects.'));
          }
        }}
      />
      <dialog ref={dialog} className="project-create-dialog" aria-labelledby="project-manager-title">
        <h2 id="project-manager-title">{rename !== undefined ? 'Rename' : creating ? 'New Project' : deleting ? 'Delete Project' : 'Projects'}</h2>
        {rename !== undefined ? (
          <form onSubmit={event => {
            event.preventDefault();
            const next = rename.trim();
            if (!next) return;
            if (next !== playlist.output_sequence_name) {
              setSequenceName(next);
              void save({ silent: true });
            }
            dialog.current?.close();
          }}>
            <input
              ref={focusRenameInput}
              className="te-input project-name-editor"
              data-testid="seq-name-input"
              aria-label="Project name"
              required
              value={rename}
              onChange={event => setRename(event.target.value)}
            />
            <div className="project-create-actions">
              <TactileButton onClick={() => isPublicDemo ? dialog.current?.close() : setRename(undefined)}>Cancel</TactileButton>
              <TactileButton type="submit" disabled={!rename.trim()}>Save</TactileButton>
            </div>
          </form>
        ) : creating ? (
          <form onSubmit={event => {
            event.preventDefault();
            void changeProject(() => createProjectApi(name, duplicate));
          }}>
            <label>Project name<input className="te-input" required maxLength={100} value={name} onChange={event => setName(event.target.value)} /></label>
            <label><input type="checkbox" checked={duplicate} onChange={event => setDuplicate(event.target.checked)} /> Copy current playlist and edits</label>
            <div className="project-create-actions">
              <TactileButton disabled={switching} onClick={() => { setCreating(false); setError(''); }}>Back</TactileButton>
              <TactileButton type="submit" disabled={busy || !name.trim()}>Create</TactileButton>
            </div>
          </form>
        ) : deleting ? (
          <>
            <p>Move “{deleting.name}” to project trash? Media files stay on disk.</p>
            <div className="project-create-actions">
              <TactileButton disabled={switching} onClick={() => { setDeleting(undefined); setError(''); }}>Back</TactileButton>
              <TactileButton variant="danger" disabled={busy} onClick={() => changeProject(() => deleteProjectApi(deleting.id), deleting.id === active)}>Delete Project</TactileButton>
            </div>
          </>
        ) : (
          <>
            <ul className="project-list">
              {projects.map(project => (
                <li key={project.id} aria-current={project.id === active ? 'true' : undefined}>
                  <span>{project.id === active ? playlist.output_sequence_name || project.name : project.name}</span>
                  {project.id === active ? (
                    <TactileButton size="xs" aria-label="重命名当前项目" title="重命名当前项目" onClick={() => setRename(playlist.output_sequence_name || project.name)}>
                      <Pencil size={14} aria-hidden="true" />
                    </TactileButton>
                  ) : (
                    <TactileButton size="xs" title="切换到该项目" disabled={busy} onClick={() => changeProject(() => activateProjectApi(project.id))}>OPEN</TactileButton>
                  )}
                  <TactileButton size="xs" variant="danger" disabled={busy || projects.length < 2}
                    aria-label={`删除项目 ${project.id === active ? playlist.output_sequence_name : project.name}`}
                    title="将该项目移入回收站"
                    onClick={() => { setDeleting(project.id === active ? { ...project, name: playlist.output_sequence_name } : project); setError(''); }}>
                    <Trash2 size={13} aria-hidden="true" />
                  </TactileButton>
                </li>
              ))}
            </ul>
            <div className="project-create-actions">
              <TactileButton onClick={() => dialog.current?.close()}>Close</TactileButton>
              <TactileButton disabled={busy} onClick={() => {
                setName('');
                setDuplicate(false);
                setError('');
                setCreating(true);
              }}>New Project</TactileButton>
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </dialog>
    </div>
  );
}
