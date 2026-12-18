import { Link, useParams } from 'react-router';
import { api } from '../api/client.js';
import { useLoad } from '../hooks/useLoad.js';
import { checkAgainPath } from '../components/CheckForm.jsx';
import { Empty, ErrorBox, Loading } from '../components/States.jsx';
import { VerdictTag } from '../components/VerdictBanner.jsx';
import { daysLate, formatDay, formatTime, formatTimeWithSeconds } from '../utils/dates.js';
import { CLOSE_REASON_LABELS, count, findingLabel } from '../utils/labels.js';

function DebtTag({ debt }) {
  if (debt.status === 'closed') return <span className="tag tone-green">Closed</span>;
  if (!debt.isOverdue) return <span className="tag tone-amber">Open</span>;
  return <span className="tag tag-strong">Overdue, {count(daysLate(debt.dueDate), 'day')} late</span>;
}

const envName = (environments, id) => environments.find((env) => env.id === id)?.name ?? 'Unknown';

/** What to fix, and the check that proves it. A check alone does not close a debt. */
function NextStep({ debt, check, target }) {
  const { files, setting } = debt.location;
  return (
    <>
      <p>
        {files ? (
          <>Remove the secret from {files.length === 1 ? 'this file' : 'these files'}, then check {files.length === 1 ? 'it' : 'them all'} again.</>
        ) : (
          <>
            Give <code>{setting}</code> a value in <Link to={`/projects/${debt.projectId}/environments`}>{target}</Link>, then
            check again.
          </>
        )}
      </p>
      <div className="actions">
        <Link
          className={debt.isOverdue ? 'button' : 'button quiet'}
          to={check ? checkAgainPath(check) : `/projects/${debt.projectId}`}
        >
          Run a check to close this
        </Link>
      </div>
    </>
  );
}

export function Debt({ debt, check, environments }) {
  const { files, targetEnvId, setting } = debt.location;
  const target = envName(environments, targetEnvId);
  return (
    <li className={debt.isOverdue ? 'finding overdue tone-red' : 'finding'}>
      <div className="finding-head">
        <h3>{findingLabel(debt.findingType)}</h3>
        <DebtTag debt={debt} />
      </div>
      <p>
        {files ? <code>{files.map(({ file, line }) => `${file}:${line}`).join(', ')}</code> : <><code>{setting}</code> in {target}</>}
      </p>
      <p>
        {debt.owner}: {debt.reason}
      </p>
      {debt.isOverdue && <p>Every release is blocked until this is fixed.</p>}
      <p className={debt.isOverdue ? 'due-late' : 'hint'}>
        {debt.status === 'open'
          ? `${debt.isOverdue ? 'Was due' : 'Fix by'} ${formatDay(debt.dueDate)}`
          : `${CLOSE_REASON_LABELS[debt.closeReason] ?? 'Closed'}, ${formatTime(debt.closedAt)}`}
      </p>
      {debt.status === 'open' && <NextStep debt={debt} check={check} target={target} />}
    </li>
  );
}

function DebtList({ title, debts, checks, environments, empty }) {
  return (
    <section className="block">
      <h2>{title}</h2>
      {debts.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ul className="findings">
          {debts.map((debt) => (
            <Debt
              key={debt.id}
              debt={debt}
              check={checks.find((check) => check.id === debt.checkId)}
              environments={environments}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export function History({ checks, environments }) {
  if (checks.length === 0) return <Empty>No checks yet. Run one from the project page.</Empty>;
  return (
    <ul className="list">
      {checks.map((check) => {
        const route = `${envName(environments, check.sourceEnvId)} → ${envName(environments, check.targetEnvId)}`;
        const time = formatTimeWithSeconds(check.createdAt);
        const problems = check.findings.filter((finding) => !finding.expected).length;
        return (
          <li key={check.id} className="past-check">
            <strong>{route}</strong>
            <VerdictTag verdict={check.verdict} />
            <span className="hint">
              {time} · {count(problems, 'problem')}
            </span>
            <Link to={`/checks/${check.id}`} aria-label={`View check, ${route}, ${time}`}>
              View
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function DebtPage() {
  const { id } = useParams();
  const { data, error, reload } = useLoad(async () => {
    const [project, debts, checks] = await Promise.all([api.getProject(id), api.listDebts(id), api.listChecks(id)]);
    return { project, debts, checks };
  }, id);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading what="debt and history" />;
  const { project, debts, checks } = data;
  return (
    <>
      <title>{`Debt and history: ${project.name} | ReleaseGate`}</title>
      <header className="page-head">
        <p>
          <Link to={`/projects/${id}`}>{project.name}</Link>
        </p>
        <h1>Debt and history</h1>
      </header>
      <div className="split">
        <div className="stack">
          <DebtList
            title="Open debt"
            debts={debts.filter((debt) => debt.status === 'open')}
            checks={checks}
            environments={project.environments}
            empty="No open debt."
          />
          <DebtList
            title="Closed debt"
            debts={debts.filter((debt) => debt.status === 'closed')}
            checks={checks}
            environments={project.environments}
            empty="Nothing closed yet. Debt closes when a check proves the problem is fixed."
          />
        </div>
        <section className="block">
          <h2>Check history</h2>
          <History checks={checks} environments={project.environments} />
        </section>
      </div>
    </>
  );
}
