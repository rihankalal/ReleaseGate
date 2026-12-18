import { Link, useParams } from 'react-router';
import { api } from '../api/client.js';
import { useLoad } from '../hooks/useLoad.js';
import { CheckForm } from '../components/CheckForm.jsx';
import { EnvironmentForm } from '../components/EnvironmentForm.jsx';
import { SettingsTable } from '../components/SettingsTable.jsx';
import { ErrorBox, Loading } from '../components/States.jsx';
import { filesWithOpenDebt } from '../utils/checkFiles.js';
import { count } from '../utils/labels.js';

function DebtSummary({ projectId, debts }) {
  const open = debts.filter((debt) => debt.status === 'open');
  const overdue = open.filter((debt) => debt.isOverdue).length;
  return (
    <p className={overdue > 0 ? 'note note-overdue' : undefined}>
      {open.length === 0 ? 'No open debt. ' : `${count(open.length, 'open debt')}, ${overdue} overdue. `}
      {overdue > 0 && 'Overdue debt blocks every release. '}
      <Link to={`/projects/${projectId}/debts`}>Debt and history</Link>
    </p>
  );
}

export function ProjectPage() {
  const { id } = useParams();
  const { data, error, reload } = useLoad(async () => {
    const [project, debts] = await Promise.all([api.getProject(id), api.listDebts(id)]);
    return { project, debts };
  }, id);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading what="project" />;
  const { project, debts } = data;
  return (
    <>
      <header className="page-head">
        <h1>{project.name}</h1>
        <DebtSummary projectId={id} debts={debts} />
      </header>
      <div className="split">
        <div>
          <section>
            <h2>Run a check</h2>
            <CheckForm key={id} project={project} debtFiles={filesWithOpenDebt(debts)} />
          </section>
          <section>
            <h2>Settings</h2>
            <p className="hint">A required setting that is missing or blank where you release blocks the release.</p>
            <SettingsTable project={project} onChanged={reload} />
          </section>
        </div>
        <section className="panel">
          <h2>Save an environment</h2>
          <EnvironmentForm key={id} projectId={id} environments={project.environments} onSaved={reload} />
        </section>
      </div>
    </>
  );
}
