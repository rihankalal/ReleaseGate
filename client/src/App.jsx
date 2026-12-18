import { useState } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { ProjectOfCheckContext, TopNav } from './components/TopNav.jsx';
import { DebtPage } from './pages/DebtPage.jsx';
import { EnvironmentsPage } from './pages/EnvironmentsPage.jsx';
import { ProjectPage } from './pages/ProjectPage.jsx';
import { ProjectsPage } from './pages/ProjectsPage.jsx';
import { ResultPage } from './pages/ResultPage.jsx';

function NotFoundPage() {
  return (
    <div className="block">
      <h1>Page not found</h1>
      <p>
        <Link to="/">Go to projects</Link>
      </p>
    </div>
  );
}

export default function App() {
  const [projectOfCheck, setProjectOfCheck] = useState(null);
  return (
    <BrowserRouter>
      <TopNav projectOfCheck={projectOfCheck} />
      <main>
        <ProjectOfCheckContext value={setProjectOfCheck}>
          <Routes>
            <Route path="/" element={<ProjectsPage />} />
            <Route path="/projects/:id" element={<ProjectPage />} />
            <Route path="/projects/:id/debts" element={<DebtPage />} />
            <Route path="/projects/:id/environments" element={<EnvironmentsPage />} />
            <Route path="/checks/:id" element={<ResultPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </ProjectOfCheckContext>
      </main>
    </BrowserRouter>
  );
}
