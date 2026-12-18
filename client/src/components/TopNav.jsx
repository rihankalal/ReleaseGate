import { createContext, useContext, useEffect } from 'react';
import { Link, useLocation, useMatch } from 'react-router';
import { Logo } from './GateIcon.jsx';

/** Lets the result page say which project its check belongs to: its address has only the check's id. */
export const ProjectOfCheckContext = createContext(() => {});

export function useProjectOfCheck(projectId) {
  const setProjectOfCheck = useContext(ProjectOfCheckContext);
  useEffect(() => {
    setProjectOfCheck(projectId);
    return () => setProjectOfCheck(null);
  }, [projectId, setProjectOfCheck]);
}

/** The logo, and the three parts of the project on screen. */
export function TopNav({ projectOfCheck }) {
  const { pathname } = useLocation();
  const inProject = useMatch('/projects/:id/*');
  const onCheck = pathname.startsWith('/checks/');
  const projectId = inProject?.params.id ?? (onCheck ? projectOfCheck : null);
  const base = `/projects/${projectId}`;
  const links = [
    { to: base, label: 'Checks', current: onCheck || pathname === base },
    { to: `${base}/debts`, label: 'Debt', current: pathname === `${base}/debts` },
    { to: `${base}/environments`, label: 'Environments', current: pathname === `${base}/environments` },
  ];
  return (
    <header className="top-bar">
      <div>
        <Link to="/" className="brand" aria-label="ReleaseGate, all projects">
          <Logo />
          ReleaseGate
        </Link>
        {projectId && (
          <nav aria-label="Project">
            <ul>
              {links.map(({ to, label, current }) => (
                <li key={label}>
                  <Link to={to} aria-current={current ? 'page' : undefined}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </header>
  );
}
