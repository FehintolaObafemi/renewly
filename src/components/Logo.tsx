interface LogoProps {
  className?: string;
}

/** The Renewly mark: a renewal arrow on a teal tile. Decorative, so always pair it with text. */
export function Logo({ className }: LogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <rect width="64" height="64" rx="14" fill="#0f766e" />
      <g fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M44.1 39A14 14 0 1 1 41.9 22.1L47 27.2" />
        <path d="M47 18v9.2h-9.2" />
      </g>
    </svg>
  );
}
