import { useEditorSave } from '../state/editorSave';
import { useRef, useState } from 'react';
import { activateProjectApi, createProjectApi, deleteProjectApi, fetchProjectsApi } from '../api/client';
import { useStudioStore } from '../state/useStudioStore';
import { IconKey } from './ui/IconKey';
import { TactileButton } from './ui/TactileButton';

type Project = { id: string; name: string };

export function ProjectSelector() {
  const { save } = useEditorSave();
  const { playlist, status } = useStudioStore();
  const [projects, setProjects] = useState<Project[]>([]);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Project>();
  const [name, setName] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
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
      <IconKey icon="folder" label="Projects" onClick={() => {
        setCreating(false);
        setDeleting(undefined);
        setError('');
        dialog.current?.showModal();
        fetchProjectsApi().then(data => setProjects(data.projects)).catch(() => setError('Unable to load projects.'));
      }} />
      <dialog ref={dialog} className="project-create-dialog" aria-labelledby="project-manager-title">
        <h2 id="project-manager-title">{creating ? 'New Project' : deleting ? 'Delete Project' : 'Projects'}</h2>
        {creating ? (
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
                <li key={project.id}>
                  <span>{project.id === active ? playlist.output_sequence_name || project.name : project.name}</span>
                  <TactileButton size="xs" disabled={busy || project.id === active} onClick={() => changeProject(() => activateProjectApi(project.id))}>
                    {project.id === active ? 'Current' : 'Open'}
                  </TactileButton>
                  <TactileButton size="xs" variant="danger" disabled={busy || projects.length < 2}
                    aria-label={`Delete ${project.id === active ? playlist.output_sequence_name : project.name}`}
                    onClick={() => { setDeleting(project.id === active ? { ...project, name: playlist.output_sequence_name } : project); setError(''); }}>
                    Delete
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
