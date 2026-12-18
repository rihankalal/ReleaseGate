import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api/client.js';
import { useLoad } from '../hooks/useLoad.js';
import { Findings } from '../components/Findings.jsx';
import { ErrorBox, Loading } from '../components/States.jsx';
import { VerdictPanel } from '../components/Verdict.jsx';
import { formatTime } from '../utils/dates.js';
import { count } from '../utils/labels.js';

async function loadResult(checkId) {
  const check = await api.getCheck(checkId);
  const [project, checks] = await Promise.all([api.getProject(check.projectId), api.listChecks(check.projectId)]);
  return { check, project, latestId: checks[0]?.id };
}

function FileNames({ title, names }) {
  if (names.length === 0) return null;
  return (
    <p className="hint">
      {title}: <code>{names.join(', ')}</code>
    </p>
  );
}

function Result({ check: loaded, project, latestId }) {
  const [check, setCheck] = useState(loaded); // an override returns the check with its new verdict
  const isLatest = latestId === check.id;
  const envName = (envId) => project.environments.find((env) => env.id === envId)?.name ?? 'Unknown';
  return (
    <>
      <p className="crumb">
        <Link to={`/projects/${project.id}`}>{project.name}</Link>, {envName(check.sourceEnvId)} to{' '}
        {envName(check.targetEnvId)}, {formatTime(check.createdAt)}
      </p>
      {!isLatest && (
        <p className="note">
          This is an older check. Its verdict may no longer be true, and its problems can’t be overridden.{' '}
          <Link to={`/checks/${latestId}`}>Open the latest check</Link>
        </p>
      )}
      <VerdictPanel check={check} />
      {check.filesChecked.length === 0 && (
        <p className="note">No code was scanned in this check. Only the settings were compared.</p>
      )}
      <section>
        <h2>{count(check.findings.length, 'problem')} found</h2>
        <Findings check={check} canOverride={isLatest} onOverridden={setCheck} />
        <FileNames title="Files checked" names={check.filesChecked} />
        <FileNames title="Files listed as deleted" names={check.filesRemoved} />
      </section>
      <p className="actions">
        <Link to={`/projects/${project.id}`}>Run another check</Link>
        <Link to={`/projects/${project.id}/debts`}>Debt and history</Link>
      </p>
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
