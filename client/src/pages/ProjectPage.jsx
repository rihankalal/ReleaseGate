import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api/client.js';
import { useLoad } from '../hooks/useLoad.js';
import { CheckForm } from '../components/CheckForm.jsx';
import { EnvForm } from '../components/EnvForm.jsx';
import { ErrorBox, Loading } from '../components/States.jsx';
import { filesWithOpenDebt } from '../utils/checkFiles.js';
import { count } from '../utils/labels.js';

const ENVIRONMENTS_NEEDED = 2;

function DebtSummary({ projectId, debts }) {
  const open = debts.filter((debt) => debt.status === 'open');
  const overdue = open.filter((debt) => debt.isOverdue).length;
  return (
    <p className={overdue > 0 ? 'note tone-red' : undefined}>
      {open.length === 0 ? 'No open debt. ' : `${count(open.length, 'open debt')}, ${overdue} overdue. `}
      {overdue > 0 && 'Overdue debt blocks every release. '}
      <Link to={`/projects/${projectId}/debts`}>Debt and history</Link>
    </p>
  );
}

/** Step 1's form goes away once there are two environments, so focus moves on to step 2. */
function useFocusWhenReady(ready) {
  const heading = useRef(null);
  const wasReady = useRef(ready);
  useEffect(() => {
    if (wasReady.current === false && ready) heading.current?.focus();
    wasReady.current = ready;
  }, [ready]);
  return heading;
}

function Step({ number, title, done = false, headingRef, children }) {
  return (
    <li className="step">
      <div className="step-head">
        <span className={done ? 'step-number tone-green' : 'step-number'} aria-hidden="true">
          {done ? '✓' : number}
        </span>
        <h2 ref={headingRef} tabIndex={-1}>
          <span className="sr-only">{number}. </span>
          {title}
        </h2>
      </div>
      {children}
    </li>
  );
}

function SavedEnvironments({ environments }) {
  return (
    <div className="block" role="status">
      <p>
        {environments.length === 0
          ? 'Save the two places you want to compare, such as Development and Production.'
          : `${count(environments.length, 'environment')} saved.${environments.length < ENVIRONMENTS_NEEDED ? ' Add one more to run a check.' : ''}`}
      </p>
      {environments.length > 0 && (
        <ul className="chips" aria-label="Saved environments">
          {environments.map((env) => (
            <li key={env.id}>
              {env.name}, {count(env.keys.length, 'setting')}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ProjectPage() {
  const { id } = useParams();
  const { data, error, reload } = useLoad(async () => {
    const [project, debts] = await Promise.all([api.getProject(id), api.listDebts(id)]);
    return { project, debts };
  }, id);

  const ready = data ? data.project.environments.length >= ENVIRONMENTS_NEEDED : null;
  const runHeading = useFocusWhenReady(ready);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading what="project" />;
  const { project, debts } = data;
  const { environments } = project;
  return (
    <>
      <title>{`${project.name} | ReleaseGate`}</title>
      <header className="page-head">
        <h1>{project.name}</h1>
        <DebtSummary projectId={id} debts={debts} />
      </header>
      <ol className="steps">
        <Step number={1} title="Add environments" done={ready}>
          <SavedEnvironments environments={environments} />
          {ready ? (
            <p>
              <Link to={`/projects/${id}/environments`}>Add or change environments</Link>
            </p>
          ) : (
            <div className="panel">
              <EnvForm key={id} projectId={id} environments={environments} onSaved={reload} />
            </div>
          )}
        </Step>
        <Step number={2} title="Run a check" headingRef={runHeading}>
          <CheckForm key={id} project={project} debtFiles={filesWithOpenDebt(debts)} />
        </Step>
      </ol>
    </>
  );
}
