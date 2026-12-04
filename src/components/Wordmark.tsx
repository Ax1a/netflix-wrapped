import styles from './chrome.module.css';

/** The project's own wordmark: a torn ticket stub and condensed lettering. */
export function Wordmark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <span className={`${styles.wordmark} ${size === 'lg' ? styles.wordmarkLg : ''}`}>
      <TicketIcon />
      <span>After Credits</span>
    </span>
  );
}

export function TicketIcon({ className }: { className?: string }) {
  return (
    <svg className={className ?? styles.ticketIcon} viewBox="0 0 58 36" aria-hidden="true" focusable="false">
      <path
        d="M6 0H36a6 6 0 0 0 12 0H52l6 6V30a6 6 0 0 1-6 6H48a6 6 0 0 0-12 0H6a6 6 0 0 1-6-6V6a6 6 0 0 1 6-6Z"
        fill="currentColor"
      />
    </svg>
  );
}
