'use client';

import { useEffect, useRef } from 'react';
import { topRowDetail, type SceneOf } from '@/domain/story/buildScenes';
import { usePosterArtwork } from './usePosterArtwork';
import styles from './recap.module.css';

/** Poster art at 2:3, cropped to fill; a plain title card when there is no artwork. */
function Poster({ image, title }: { image?: ImageBitmap; title: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !image) return;
    const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  }, [image]);

  if (image) return <canvas ref={ref} width={300} height={450} className={styles.topPoster} aria-hidden="true" />;
  return (
    <span className={`${styles.topPoster} ${styles.topPosterPlain}`} aria-hidden="true">
      <span>{title}</span>
    </span>
  );
}

/** "Top 5 in your season": a chart row with big outlined ranks beside the key art. */
export function TopShows({ scene }: { scene: SceneOf<'top'> }) {
  const artwork = usePosterArtwork(scene, true);

  return (
    <section className={styles.top} aria-labelledby="top-title">
      <div className="page">
        <h2 id="top-title" className="row-title">
          Top {scene.rows.length} in your season
        </h2>
        <p className={styles.rowNote}>Most-watched shows and movies, with episodes counted under their series.</p>
      </div>
      <ol className={styles.topRow}>
        {scene.rows.map((r) => (
          <li key={`${r.kind}:${r.title}`} className={styles.topItem} data-first={r.rank === 1 || undefined}>
            <span className={styles.topRank} aria-hidden="true">
              {r.rank}
            </span>
            <Poster image={artwork?.get(r.title)} title={r.title} />
            <span className={styles.topText}>
              <span className="visually-hidden">{`Rank ${r.rank}: `}</span>
              <strong>{r.title}</strong>
              <span>{topRowDetail(r)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
