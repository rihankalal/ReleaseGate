/** The barrier in the verdict banner, on a round badge. CSS turns the arm for each verdict, and shows the
 * second post only while the arm rests on it (styles/result.css). */
export function GateIcon() {
  return (
    <svg className="gate" viewBox="0 0 136 136" aria-hidden="true">
      <circle className="gate-badge" cx="68" cy="68" r="68" />
      <g className="gate-drawing">
        <rect className="gate-post" x="10" y="44" width="14" height="36" rx="2" />
        <rect className="gate-post gate-rest" x="113" y="56" width="10" height="24" rx="2" />
        <g className="gate-arm">
          <rect x="17" y="46" width="108" height="11" rx="2" />
          <path d="M40 46h12l-6 11H34zM66 46h12l-6 11H60zM92 46h12l-6 11H86z" />
        </g>
        <circle className="gate-post" cx="17" cy="51" r="8" />
      </g>
    </svg>
  );
}

/** The same barrier as a small logo. public/favicon.svg is the same drawing. */
export function Logo() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="var(--action)" />
      <g transform="rotate(-24 9 18)">
        <rect x="9" y="15.5" width="18" height="5" rx="1" fill="var(--on-ink)" />
        <path d="M14 15.5h3l-1.6 5h-3zM20 15.5h3l-1.6 5h-3z" fill="var(--red)" />
      </g>
      <path d="M6.5 17h5v10h-5z" fill="var(--on-ink)" />
      <circle cx="9" cy="18" r="3.2" fill="var(--on-ink)" />
    </svg>
  );
}
