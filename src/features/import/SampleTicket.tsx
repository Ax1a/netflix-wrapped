import styles from './home.module.css';

/**
 * The landing ticket: an original illustration framing a sample year with invented numbers.
 * Dimensions are fixed by the viewBox so the hero never shifts layout while fonts load.
 */
export function SampleTicket() {
  const holes = [1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0];
  return (
    <figure className={styles.ticketFigure}>
      <svg viewBox="0 0 420 640" className={styles.ticket} role="img" aria-labelledby="sample-ticket-title">
        <title id="sample-ticket-title">Sample poster: 2026, 212 active days, a 9-day streak and 1,204 entries. Invented example.</title>
        <defs>
          <radialGradient id="beam" cx="80%" cy="0%" r="90%">
            <stop offset="0" stopColor="#C9B6FF" stopOpacity="0.55" />
            <stop offset="1" stopColor="#C9B6FF" stopOpacity="0" />
          </radialGradient>
          <clipPath id="cover">
            <rect x="44" y="352" width="108" height="108" rx="12" />
          </clipPath>
        </defs>
        <rect x="-40" y="-40" width="500" height="380" fill="url(#beam)" />
        <path
          className={styles.ticketPaper}
          d="M34 20H346l40 40V452a22 22 0 0 0 0 44V600a20 20 0 0 1-20 20H54a20 20 0 0 1-20-20V496a22 22 0 0 0 0-44V40a20 20 0 0 1 20-20Z"
          transform="translate(-14 0)"
        />
        <line x1="44" y1="474" x2="352" y2="474" stroke="#5A5360" strokeWidth="3" strokeDasharray="2 12" strokeLinecap="round" />
        <g fill="#151317">
          <text x="44" y="68" className={styles.svgMark}>
            AFTER CREDITS
          </text>
          <text x="352" y="68" textAnchor="end" className={styles.svgSmall} fill="#5A5360">
            SAMPLE
          </text>
          <text x="40" y="188" className={styles.svgYear}>
            2026
          </text>
          <text x="40" y="306" className={styles.svgBig}>
            212
          </text>
          <text x="44" y="334" className={styles.svgLabel}>
            active days
          </text>
        </g>
        <g clipPath="url(#cover)">
          <rect x="44" y="352" width="108" height="108" fill="#151317" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <path key={i} d={`M60 470 L${40 + i * 26} 340 L${52 + i * 26} 340 Z`} fill={i % 3 === 0 ? '#C9B6FF' : '#FF634D'} />
          ))}
          <circle cx="62" cy="452" r="16" fill="#FFF2D8" />
        </g>
        <text x="168" y="392" className={styles.svgTitle} fill="#151317">
          The Quiet
        </text>
        <text x="168" y="420" className={styles.svgTitle} fill="#151317">
          Lighthouse
        </text>
        <text x="168" y="448" className={styles.svgSmall} fill="#5A5360">
          logged on 6 days
        </text>
        <text x="44" y="548" className={styles.svgStat} fill="#151317">
          1,204
        </text>
        <text x="44" y="574" className={styles.svgSmall} fill="#5A5360">
          entries
        </text>
        <text x="206" y="548" className={styles.svgStat} fill="#151317">
          9
        </text>
        <text x="206" y="574" className={styles.svgSmall} fill="#5A5360">
          day streak
        </text>
        {holes.map((on, i) => (
          <circle
            key={i}
            cx={56 + i * 26}
            cy="600"
            r={on ? 7 : 6}
            fill={on ? '#151317' : 'none'}
            stroke={on ? 'none' : '#5A5360'}
            strokeWidth="2"
          />
        ))}
      </svg>
      <figcaption className={styles.caption}>Sample poster with invented numbers</figcaption>
    </figure>
  );
}
