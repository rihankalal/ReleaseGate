import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api/client.js';
import { useFieldErrors } from '../hooks/useFieldErrors.js';
import { useLoad, useSubmit } from '../hooks/useLoad.js';
import { Empty, ErrorBox, Field, Loading } from '../components/States.jsx';
import { count } from '../utils/labels.js';

function NewProjectForm() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const { busy, error, run } = useSubmit();
  const { errorFor, check } = useFieldErrors({ name: name.trim() ? null : 'Enter a project name.' });
  const submit = (event) => {
    event.preventDefault();
    if (!check(event.currentTarget)) return;
    run(async () => {
      const project = await api.createProject(name);
      navigate(`/projects/${project.id}`);
    });
  };
  return (
    <form onSubmit={submit} noValidate>
      <Field label="Project name" error={errorFor('name')} required>
        {(props) => <input {...props} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <ErrorBox error={error} />
      <button type="submit" disabled={busy}>
        {busy ? 'Creating…' : 'Create project'}
      </button>
    </form>
  );
}

export function ProjectsPage() {
  const { data: projects, error, reload } = useLoad(api.listProjects, 'projects');
  return (
    <>
      <title>Projects | ReleaseGate</title>
      <header className="page-head">
        <h1>Projects</h1>
        <p>Check a release for leaked secrets and missing settings before it goes live.</p>
      </header>
      <div className="split">
        <section aria-label="All projects">
          <ErrorBox error={error} onRetry={reload} />
          {!projects && !error && <Loading what="projects" />}
          {projects?.length === 0 && <Empty>No projects yet. Create your first one.</Empty>}
          {projects?.length > 0 && (
            <ul className="list">
              {projects.map((project) => (
                <li key={project.id} className="row">
                  <Link to={`/projects/${project.id}`}>{project.name}</Link>
                  <span className="hint">{count(project.settings.length, 'setting')}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <h2>New project</h2>
          <NewProjectForm />
        </section>
      </div>
    </>
  );
}
