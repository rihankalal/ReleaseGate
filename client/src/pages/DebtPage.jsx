import { Link, useParams } from 'react-router';
import { api } from '../api/client.js';
import { useLoad } from '../hooks/useLoad.js';
import { Empty, ErrorBox, Loading } from '../components/States.jsx';
import { VerdictTag } from '../components/VerdictBanner.jsx';
import { formatDay, formatTime } from '../utils/dates.js';
import { CLOSE_REASON_LABELS, count, findingLabel } from '../utils/labels.js';

function Debt({ debt, environments }) {
  const { files, targetEnvId, setting } = debt.location;
  const target = environments.find((env) => env.id === targetEnvId)?.name ?? 'the target';
  return (
    <li className={`finding tone-${debt.status === 'closed' ? 'green' : debt.isOverdue ? 'red' : 'amber'}`}>
      <div className="finding-head">
        <h3>{findingLabel(debt.findingType)}</h3>
        {debt.isOverdue && <span className="tag">Overdue</span>}
      </div>
      <p>
        {files ? <code>{files.map(({ file, line }) => `${file}:${line}`).join(', ')}</code> : <><code>{setting}</code> in {target}</>}
      </p>
      <p>
        {debt.owner}: {debt.reason}
      </p>
      <p className="hint">
        {debt.status === 'open'
          ? `Fix by ${formatDay(debt.dueDate)}`
          : `${CLOSE_REASON_LABELS[debt.closeReason] ?? 'Closed'}, ${formatTime(debt.closedAt)}`}
      </p>
    </li>
  );
}

function DebtList({ title, debts, environments, empty }) {
  return (
    <section className="block">
      <h2>{title}</h2>
      {debts.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ul className="findings">
          {debts.map((debt) => (
            <Debt key={debt.id} debt={debt} environments={environments} />
          ))}
        </ul>
      )}
    </section>
  );
}

function History({ checks }) {
  if (checks.length === 0) return <Empty>No checks yet. Run one from the project page.</Empty>;
  return (
    <ul className="list">
      {checks.map((check) => (
        <li key={check.id} className="row">
          <Link to={`/checks/${check.id}`}>{formatTime(check.createdAt)}</Link>
          <span className="hint">{count(check.findings.filter((finding) => !finding.expected).length, 'problem')}</span>
          <VerdictTag verdict={check.verdict} />
        </li>
      ))}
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
            environments={project.environments}
            empty="No open debt."
          />
          <DebtList
            title="Closed debt"
            debts={debts.filter((debt) => debt.status === 'closed')}
            environments={project.environments}
            empty="Nothing closed yet. Debt closes when a check proves the problem is fixed."
          />
        </div>
        <section className="block">
          <h2>Check history</h2>
          <History checks={checks} />
        </section>
      </div>
    </>
  );
}
