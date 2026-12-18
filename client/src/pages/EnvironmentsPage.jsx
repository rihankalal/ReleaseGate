import { Link, useParams } from 'react-router';
import { api } from '../api/client.js';
import { useLoad } from '../hooks/useLoad.js';
import { EnvForm } from '../components/EnvForm.jsx';
import { SettingsTable } from '../components/SettingsTable.jsx';
import { ErrorBox, Loading } from '../components/States.jsx';

/** Every setting in every environment, and the form that saves one. */
export function EnvironmentsPage() {
  const { id } = useParams();
  const { data: project, error, reload } = useLoad(() => api.getProject(id), id);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!project) return <Loading what="environments" />;
  return (
    <>
      <title>{`Environments: ${project.name} | ReleaseGate`}</title>
      <header className="page-head">
        <p>
          <Link to={`/projects/${id}`}>{project.name}</Link>
        </p>
        <h1>Environments</h1>
      </header>
      <div className="stack">
        <section className="block">
          <h2>Settings</h2>
          <p className="hint">A required setting that is missing or blank where you release blocks the release. Dots mean a value is set. The value itself was never sent or saved.</p>
          <SettingsTable project={project} onChanged={reload} />
        </section>
        <section className="panel">
          <h2>Add or replace an environment</h2>
          <EnvForm key={id} projectId={id} environments={project.environments} onSaved={reload} />
        </section>
      </div>
    </>
  );
}
