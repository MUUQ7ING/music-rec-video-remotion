import { useEditorSave } from './editorSave';
import { useCallback, useRef, useState } from 'react';
import { activateProjectApi, createProjectApi, deleteProjectApi, fetchProjectsApi } from '../api/client';
import { useStudioStatus, useStudioStore } from './useStudioStore';
import { isPublicDemo } from '../api/publicDemo';

type Project = { id: string; name: string };

export function useProjectSelector() {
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
      if (reload && !(await save({ silent: true }))) {
        setError('请先保存当前项目再继续操作。');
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
      setError(err instanceof Error ? err.message : '无法切换或更新项目。');
    } finally {
      setSwitching(false);
    }
  };

  const openDialog = () => {
    setCreating(false);
    setDeleting(undefined);
    setError('');
    setRename(isPublicDemo ? playlist.output_sequence_name : undefined);
    dialog.current?.showModal();
    if (!isPublicDemo) {
      fetchProjectsApi()
        .then((data) => setProjects(data.projects))
        .catch(() => setError('无法加载项目列表。'));
    }
  };

  const dialogTitle =
    rename !== undefined
      ? 'RENAME PROJECT'
      : creating
        ? 'NEW PROJECT'
        : deleting
          ? 'DELETE PROJECT'
          : 'PROJECTS';

  const renameProject = (value: string) => {
    const next = value.trim();
    if (!next) return;
    if (next !== playlist.output_sequence_name) {
      setSequenceName(next);
      void save({ silent: true });
    }
    dialog.current?.close();
  };
  const createProject = () => changeProject(() => createProjectApi(name, duplicate));
  const deleteProject = (id: string) => changeProject(() => deleteProjectApi(id), id === active);
  const activateProject = (id: string) => changeProject(() => activateProjectApi(id));
  const cancelCreate = () => {
    setCreating(false);
    setError('');
  };
  const cancelDelete = () => {
    setDeleting(undefined);
    setError('');
  };
  const beginDelete = (project: Project) => {
    setDeleting(project);
    setError('');
  };
  const beginCreate = () => {
    setName('');
    setDuplicate(false);
    setError('');
    setCreating(true);
  };
  return {
    playlist,
    projects,
    switching,
    error,
    creating,
    rename,
    setRename,
    deleting,
    name,
    setName,
    duplicate,
    setDuplicate,
    dialog,
    focusRenameInput,
    active,
    busy,
    openDialog,
    dialogTitle,
    renameProject,
    createProject,
    deleteProject,
    activateProject,
    cancelCreate,
    cancelDelete,
    beginDelete,
    beginCreate,
  };
}
