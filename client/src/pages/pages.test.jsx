// @vitest-environment jsdom
// Each page is rendered for real, with the server replaced by a table of answers.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { DebtPage } from './DebtPage.jsx';
import { EnvironmentsPage } from './EnvironmentsPage.jsx';
import { ProjectPage } from './ProjectPage.jsx';
import { ProjectsPage } from './ProjectsPage.jsx';
import { ResultPage } from './ResultPage.jsx';

const environment = (id, name, keys) => ({ id, name, keys: keys.map((key) => ({ name: key, isBlank: false })) });
const DEV = environment('dev', 'Development', ['DB_URL']);
const PROD = environment('prod', 'Production', []);
const project = (environments = [DEV, PROD]) => ({
  id: 'p1',
  name: 'Shop App',
  settings: [{ name: 'DB_URL', required: true }],
  environments,
});
const HIGH = { id: 'f1', kind: 'env', type: 'missing_or_blank', severity: 'high', setting: 'DB_URL', fix: 'Add it.' };
const check = (changes) => ({
  id: 'c1',
  projectId: 'p1',
  sourceEnvId: 'dev',
  targetEnvId: 'prod',
  verdict: 'blocked',
  score: 25,
  blockingReasons: [],
  findings: [HIGH],
  results: {
    secretScan: { status: 'skipped' },
    envDrift: { status: 'failed' },
    releaseDebt: { status: 'passed', open: 0, overdue: 0 },
  },
  filesChecked: [],
  filesRemoved: [],
  createdAt: '2026-12-18T12:00:00Z',
  ...changes,
});
const DEBT = {
  id: 'd1',
  projectId: 'p1',
  checkId: 'c1',
  findingType: 'missing_or_blank',
  location: { targetEnvId: 'prod', setting: 'DB_URL' },
  owner: 'Asha',
  reason: 'Not ready',
  dueDate: '2026-01-01',
  status: 'open',
  isOverdue: true,
};

/** answers: { 'METHOD /path': body | () => body }. An Error becomes a refusal with its message. */
function serve(answers) {
  const calls = [];
  vi.stubGlobal('fetch', async (path, { method, body }) => {
    calls.push({ method, path, body: body && JSON.parse(body) });
    const answer = answers[`${method} ${path}`];
    const value = typeof answer === 'function' ? answer() : answer;
    const ok = value !== undefined && !(value instanceof Error);
    return { ok, status: ok ? 200 : 500, json: async () => (ok ? value : { error: { message: value?.message ?? path } }) };
  });
  return calls;
}

const open = (path, route, page) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={route} element={page} />
        <Route path="*" element={<p>Moved on</p>} />
      </Routes>
    </MemoryRouter>,
  );
const openProjects = () => open('/', '/', <ProjectsPage />);
const openProject = () => open('/projects/p1', '/projects/:id', <ProjectPage />);
const openResult = () => open('/checks/c1', '/checks/:id', <ResultPage />);
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Projects page', () => {
  it('lists projects', async () => {
    serve({ 'GET /api/projects': [project()] });
    openProjects();
    expect((await screen.findByRole('link', { name: 'Shop App' })).getAttribute('href')).toBe('/projects/p1');
  });

  it('says when there are none, and asks for a name before creating', async () => {
    const calls = serve({ 'GET /api/projects': [], 'POST /api/projects': { id: 'p2' } });
    openProjects();
    await screen.findByText('No projects yet. Create your first one.');
    click('Create project');
    expect(screen.getByText('Enter a project name.')).toBeTruthy();
    type(/Project name/, 'Shop App');
    click('Create project');
    await screen.findByText('Moved on');
    expect(calls.at(-1)).toMatchObject({ method: 'POST', body: { name: 'Shop App' } });
  });

  it('shows a failure and can try again', async () => {
    let answer = new Error('Database unavailable');
    serve({ 'GET /api/projects': () => answer });
    openProjects();
    await screen.findByText('Database unavailable');
    answer = [];
    click('Try again');
    await screen.findByText('No projects yet. Create your first one.');
  });
});

describe('Project page', () => {
  const answers = (value) => ({ 'GET /api/projects/p1': value, 'GET /api/projects/p1/debts': [] });

  it('locks the check until there are two environments', async () => {
    serve(answers(project([])));
    openProject();
    await screen.findByText('Locked until step 1 is done');
    expect(screen.getByRole('button', { name: 'Run check' }).disabled).toBe(true);
  });

  it('saves only names, never values', async () => {
    const calls = serve({
      ...answers(project([])),
      'PUT /api/projects/p1/environments/Development': DEV,
    });
    openProject();
    await screen.findByText('Locked until step 1 is done');
    type(/Environment name/, 'Development');
    type(/paste the \.env contents/i, 'DB_URL=hidden-value');
    click('Save environment');
    await screen.findByText('Saved Development with 1 setting.');
    const sent = calls.find((call) => call.method === 'PUT');
    expect(sent.body).toEqual({ keys: [{ name: 'DB_URL', isBlank: false }] });
  });

  it('runs a check with pasted code and opens the result', async () => {
    const calls = serve({ ...answers(project()), 'POST /api/projects/p1/checks': { id: 'c9' } });
    openProject();
    await screen.findByRole('button', { name: 'Run check' });
    click('Run check');
    expect(screen.getByText('Choose where the release comes from.')).toBeTruthy();
    type(/Compare from/, 'dev');
    type(/Releasing to/, 'prod');
    type(/File name/, 'app.js');
    type('Code', 'const a = 1;');
    click('Run check');
    await screen.findByText('Moved on');
    expect(calls.at(-1).body).toMatchObject({ files: [{ name: 'app.js', content: 'const a = 1;' }] });
  });
});

describe('Result page', () => {
  const answers = (loaded, latest = loaded) => ({
    'GET /api/checks/c1': loaded,
    'GET /api/projects/p1': project(),
    'GET /api/projects/p1/checks': [latest],
  });

  it('overrides a High problem', async () => {
    const calls = serve({
      ...answers(check()),
      'POST /api/checks/c1/overrides': { check: check({ verdict: 'passed_with_notes', findings: [{ ...HIGH, covered: true }] }) },
    });
    openResult();
    await screen.findByRole('heading', { name: 'Blocked' });
    click('Override');
    click('Override and record debt');
    expect(screen.getByText('Enter who will fix it.')).toBeTruthy();
    type(/Owner/, 'Asha');
    type(/Reason/, 'Not ready');
    click('Override and record debt');
    await screen.findByRole('heading', { name: 'Passed with notes' });
    expect(calls.at(-1).body).toMatchObject({ findingId: 'f1', owner: 'Asha', reason: 'Not ready' });
  });

  it('marks a Low problem as expected', async () => {
    const low = { ...HIGH, type: 'extra_setting', severity: 'low' };
    serve({
      ...answers(check({ verdict: 'passed_with_notes', findings: [low] })),
      'PUT /api/checks/c1/findings/f1/expected': check({ verdict: 'incomplete', findings: [{ ...low, expected: true }] }),
    });
    openResult();
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as expected' }));
    await screen.findByRole('button', { name: 'Not expected after all' });
  });

  it('says the code was not scanned, and offers to add it', async () => {
    serve(answers(check({ verdict: 'incomplete', findings: [] })));
    openResult();
    const link = await screen.findByRole('link', { name: 'Add code files' });
    expect(link.getAttribute('href')).toBe('/projects/p1?from=dev&to=prod#code-files');
  });

  it('offers no changes on an older check', async () => {
    serve(answers(check(), check({ id: 'c2' })));
    openResult();
    await screen.findByRole('link', { name: 'Open the latest check' });
    expect(screen.queryByRole('button', { name: 'Override' })).toBeNull();
  });

  it('shows a failure to load', async () => {
    serve({ 'GET /api/checks/c1': new Error('Check not found') });
    openResult();
    await screen.findByText('Check not found');
  });
});

describe('Debt and environments pages', () => {
  it('shows overdue debt beside past checks', async () => {
    serve({
      'GET /api/projects/p1': project(),
      'GET /api/projects/p1/debts': [DEBT],
      'GET /api/projects/p1/checks': [check()],
    });
    open('/projects/p1/debts', '/projects/:id/debts', <DebtPage />);
    await screen.findByText(/days late/);
    expect(screen.getByRole('link', { name: 'Run a check to close this' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /View check/ }).getAttribute('href')).toBe('/checks/c1');
  });

  it('makes a setting optional', async () => {
    const calls = serve({ 'GET /api/projects/p1': project(), 'PUT /api/projects/p1/settings': project() });
    open('/projects/p1/environments', '/projects/:id/environments', <EnvironmentsPage />);
    const table = await screen.findByRole('table');
    fireEvent.click(within(table).getByRole('checkbox', { name: 'DB_URL is required' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'PUT')).toBe(true));
    expect(calls.find((call) => call.method === 'PUT').body).toEqual({ settings: [{ name: 'DB_URL', required: false }] });
  });
});
