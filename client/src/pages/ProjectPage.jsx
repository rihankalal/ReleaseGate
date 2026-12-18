import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api/client.js';
import { useLoad } from '../hooks/useLoad.js';
import { CheckForm, ENVIRONMENTS_NEEDED } from '../components/CheckForm.jsx';
import { EnvForm } from '../components/EnvForm.jsx';
import { ErrorBox, Loading } from '../components/States.jsx';
import { filesWithOpenDebt } from '../utils/checkFiles.js';
import { count } from '../utils/labels.js';

function DebtSummary({ projectId, debts }) {
  const open = debts.filter((debt) => debt.status === 'open');
  if (open.length === 0) return null;
  const overdue = open.filter((debt) => debt.isOverdue).length;
  return (
    <p className={`note tone-${overdue > 0 ? 'red' : 'amber'}`}>
      {count(open.length, 'open debt')}, {overdue} overdue. {overdue > 0 && 'Overdue debt blocks every release. '}
      <Link to={`/projects/${projectId}/debts`}>Debt and history</Link>
    </p>
  );
}

/** "1 Add environments → 2 Run a check", with a tick on what is done. */
function Stepper({ ready }) {
  return (
    <ol className="stepper" aria-label="Steps">
      <li aria-current={ready ? undefined : 'step'}>
        <span className={ready ? 'step-number tone-green' : 'step-number'} aria-hidden="true">
          {ready ? '✓' : 1}
        </span>
        Add environments
        {ready && <span className="sr-only"> (done)</span>}
      </li>
      <li aria-current={ready ? 'step' : undefined}>
        <span className="step-number" aria-hidden="true">
          2
        </span>
        Run a check
      </li>
    </ol>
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

function Step({ title, locked = false, headingRef, children }) {
  return (
    <section className="step" aria-label={title}>
      <div className="step-head">
        <h2 ref={headingRef} tabIndex={-1}>
          {title}
        </h2>
        {locked && <span className="tag tone-grey">Locked until step 1 is done</span>}
      </div>
      {children}
    </section>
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
        {!ready && <p>Welcome. Compare two environments and scan your code to see if a release is safe.</p>}
        <DebtSummary projectId={id} debts={debts} />
        <Stepper ready={ready} />
      </header>
      <div className="steps">
        <Step title="1. Add environments">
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
        <Step title="2. Run a check" locked={!ready} headingRef={runHeading}>
          <CheckForm key={id} project={project} debtFiles={filesWithOpenDebt(debts)} />
        </Step>
      </div>
    </>
  );
}
