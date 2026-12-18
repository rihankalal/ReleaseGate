import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api/client.js';
import { useLoad } from '../hooks/useLoad.js';
import { checkAgainPath } from '../components/CheckForm.jsx';
import { CheckCards } from '../components/CheckCard.jsx';
import { FindingList } from '../components/FindingRow.jsx';
import { Empty, ErrorBox, Loading } from '../components/States.jsx';
import { useProjectOfCheck } from '../components/TopNav.jsx';
import { VerdictBanner } from '../components/VerdictBanner.jsx';
import { formatTime } from '../utils/dates.js';
import { describeVerdict } from '../utils/verdicts.js';

// The server refuses any change to a check that was cut short (D32).
const UNFINISHED_REASON = 'Check did not finish. Run it again.';

async function loadResult(checkId) {
  const check = await api.getCheck(checkId);
  const [project, checks] = await Promise.all([api.getProject(check.projectId), api.listChecks(check.projectId)]);
  return { check, project, latestId: checks[0]?.id };
}

function ResultHeader({ check, project }) {
  const envName = (envId) => project.environments.find((env) => env.id === envId)?.name ?? 'Unknown';
  return (
    <header className="result-head">
      <Link to={`/projects/${project.id}`}>{project.name}</Link>
      <p className="route">
        <span className="chip">{envName(check.sourceEnvId)}</span>
        <span aria-hidden="true">→</span>
        <span className="sr-only">to</span>
        <span className="chip">{envName(check.targetEnvId)}</span>
      </p>
      <time dateTime={check.createdAt}>{formatTime(check.createdAt)}</time>
    </header>
  );
}

function FileNames({ title, names }) {
  if (names.length === 0) return null;
  return (
    <p className="hint">
      {title}: <code>{names.join(', ')}</code>
    </p>
  );
}

function SkippedScan({ check }) {
  return (
    <div className="callout tone-grey">
      <p>
        <strong>Your code was not scanned.</strong> Add your code files to look for leaked keys and passwords.
      </p>
      <Link className="button" to={checkAgainPath(check)}>
        Add code files
      </Link>
    </div>
  );
}

/** The findings of one check, or why there are none. */
function Details({ id, title, kind, check, empty, rowProps, children }) {
  const findings = check.findings.filter((finding) => finding.kind === kind);
  return (
    <section className="block" id={id} aria-label={title}>
      <h2>{title}</h2>
      {findings.length === 0 ? empty : <FindingList findings={findings} {...rowProps} />}
      {children}
    </section>
  );
}

function Result({ check: loaded, project, latestId }) {
  const [check, setCheck] = useState(loaded);
  const [announcement, setAnnouncement] = useState('');
  useProjectOfCheck(project.id);
  const isLatest = latestId === check.id;
  const scanned = check.filesChecked.length > 0;
  const rowProps = {
    checkId: check.id,
    canChange: isLatest && !check.blockingReasons.includes(UNFINISHED_REASON),
    onChanged: (changed, action) => {
      setCheck(changed); // an override or an expected mark returns the check with its new verdict
      setAnnouncement(`${action} The verdict is ${describeVerdict(changed.verdict).label}.`);
    },
  };
  return (
    <>
      <title>{`${describeVerdict(check.verdict).label}: ${project.name} | ReleaseGate`}</title>
      <p className="sr-only" role="status">
        {announcement}
      </p>
      <ResultHeader check={check} project={project} />
      <div className="stack">
        {!isLatest && (
          <p className="note">
            This is an older check. Its verdict may no longer be true, and its problems can’t be changed.{' '}
            <Link to={`/checks/${latestId}`}>Open the latest check</Link>
          </p>
        )}
        <div className="block">
          <VerdictBanner check={check} />
          <CheckCards check={check} />
        </div>
        <Details
          id="secret-scan"
          title="Secret scan"
          kind="secret"
          check={check}
          empty={scanned ? <Empty>No secrets found in these files.</Empty> : <SkippedScan check={check} />}
          rowProps={rowProps}
        >
          <FileNames title="Files checked" names={check.filesChecked} />
          <FileNames title="Files listed as deleted" names={check.filesRemoved} />
        </Details>
        <Details
          id="env-drift"
          title="Env drift"
          kind="env"
          check={check}
          empty={<Empty>No missing, blank or extra settings.</Empty>}
          rowProps={rowProps}
        />
        <p className="actions">
          <Link className="button" to={`/projects/${project.id}`}>
            Run another check
          </Link>
          <Link className="button quiet" to={`/projects/${project.id}/debts`}>
            Debt and history
          </Link>
        </p>
      </div>
    </>
  );
}

export function ResultPage() {
  const { id } = useParams();
  const { data, error, reload } = useLoad(() => loadResult(id), id);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading what="result" />;
  return <Result key={id} {...data} />;
}
