import { Link } from 'react-router';
import { describeResults } from '../utils/verdicts.js';

/** One of the three checks: its status, its count and a link to its details. */
export function CheckCard({ card, children }) {
  return (
    <li className={`card tone-${card.tone}`}>
      <div className="card-head">
        <h2>{card.title}</h2>
        <span className="tag">{card.status}</span>
      </div>
      <p>{card.summary}</p>
      {children}
    </li>
  );
}

/** The three checks side by side, under the verdict. */
export function CheckCards({ check }) {
  return (
    <ul className="cards" aria-label="The three checks">
      {describeResults(check).map((card) => (
        <CheckCard key={card.id} card={card}>
          {card.id === 'release-debt' ? (
            <Link to={`/projects/${check.projectId}/debts`}>See debt</Link>
          ) : (
            <a href={`#${card.id}`}>See {card.title.toLowerCase()} details</a>
          )}
        </CheckCard>
      ))}
    </ul>
  );
}
