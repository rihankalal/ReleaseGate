import { api } from '../api/client.js';
import { useSubmit } from '../hooks/useLoad.js';
import { DOTS } from '../utils/maskEnv.js';
import { Empty, ErrorBox } from './States.jsx';

function stateIn(env, name) {
  const key = env.keys.find((item) => item.name === name);
  if (!key) return { text: 'Missing', className: 'cell-missing' };
  return key.isBlank ? { text: 'Blank', className: 'cell-missing' } : { text: 'Set', className: '', dots: true };
}

/** Every setting, whether it is required, and its state in each environment. */
export function SettingsTable({ project, onChanged }) {
  const { error, run } = useSubmit();
  if (project.settings.length === 0) return <Empty>Save an environment to see its settings here.</Empty>;

  const setRequired = (name, required) =>
    run(async () => {
      await api.updateSettings(project.id, [{ name, required }]);
      await onChanged();
    });

  return (
    <>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Settings by environment">
        <table>
          <thead>
            <tr>
              <th scope="col">Setting</th>
              <th scope="col">Required</th>
              {project.environments.map((env) => (
                <th scope="col" key={env.id}>
                  {env.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {project.settings.map(({ name, required }) => (
              <tr key={name}>
                <th scope="row">
                  <code>{name}</code>
                </th>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`${name} is required`}
                    checked={required}
                    onChange={(e) => setRequired(name, e.target.checked)}
                  />
                </td>
                {project.environments.map((env) => {
                  const { text, className, dots } = stateIn(env, name);
                  return (
                    <td key={env.id} className={className}>
                      {dots && <span aria-hidden="true">{DOTS} </span>}
                      <span className={dots && 'sr-only'}>{text}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ErrorBox error={error} />
    </>
  );
}
