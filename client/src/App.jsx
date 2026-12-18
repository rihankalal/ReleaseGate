import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { DebtPage } from './pages/DebtPage.jsx';
import { ProjectPage } from './pages/ProjectPage.jsx';
import { ProjectsPage } from './pages/ProjectsPage.jsx';
import { ResultPage } from './pages/ResultPage.jsx';

function NotFoundPage() {
  return (
    <>
      <h1>Page not found</h1>
      <p>
        <Link to="/">Go to projects</Link>
      </p>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <nav className="top-bar" aria-label="Main">
        <Link to="/" className="brand">
          ReleaseGate
        </Link>
      </nav>
      <main>
        <Routes>
          <Route path="/" element={<ProjectsPage />} />
          <Route path="/projects/:id" element={<ProjectPage />} />
          <Route path="/projects/:id/debts" element={<DebtPage />} />
          <Route path="/checks/:id" element={<ResultPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </BrowserRouter>
  );
}
