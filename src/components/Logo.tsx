export function Logo({ size = 26 }: { size?: number }) {
  // Original mark: a meridian arc crossing a parallel, with a single evidence point.
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden focusable="false">
      <circle cx="16" cy="16" r="13" fill="none" stroke="var(--coast)" strokeWidth="1.6" />
      <ellipse cx="16" cy="16" rx="5.5" ry="13" fill="none" stroke="var(--cyan)" strokeWidth="1.8" />
      <path d="M3.5 19.5h25" stroke="var(--coast)" strokeWidth="1.3" />
      <circle cx="21.2" cy="12" r="2.4" fill="var(--amber)" />
    </svg>
  );
}
