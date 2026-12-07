/** A four-point star, drawn inline so it takes its colour from the surrounding text and costs no extra file. */
export const Sparkle = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M12 0c.9 6.4 3.6 10.1 12 12-8.4 1.9-11.1 5.6-12 12-.9-6.4-3.6-10.1-12-12C8.4 10.1 11.1 6.4 12 0z" />
  </svg>
);
