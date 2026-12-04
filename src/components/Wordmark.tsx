import styles from './chrome.module.css';

/**
 * The Wrapflix wordmark: condensed marquee lettering in signature red, with a strip of amber
 * gift-wrap tape across the "X" (the "wrap" in Wrapflix).
 */
export function Wordmark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <span className={`${styles.wordmark} ${size === 'lg' ? styles.wordmarkLg : ''}`}>
      WRAPFLI<span className={styles.wrapX}>X</span>
    </span>
  );
}
