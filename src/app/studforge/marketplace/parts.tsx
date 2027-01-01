import Image from 'next/image';
import type { CSSProperties } from 'react';
import type { Source } from '../market';
import { picture } from '@/lib/studforge/kits';
import styles from '../site.module.css';

const shade = (hex: string | null) => ({ '--shade': hex ?? '#b7b2a6' }) as CSSProperties;

export function Picture({ source }: { source: Source }) {
  const src = source.set && picture(source.set);
  return (
    <div className={styles.picture}>
      {src ? (
        <Image unoptimized src={src} alt="" width={640} height={480} />
      ) : (
        <span className={styles.swatch} style={shade(source.item?.hex ?? source.lines?.[0]?.hex ?? null)} />
      )}
    </div>
  );
}

export function Pieces({ source, title }: { source: Source; title: string }) {
  if (!source.lines?.length) return null;
  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      <ul className={styles.pieces}>
        {source.lines.map((line, i) => (
          <li key={i}>
            <i style={shade(line.hex)} />
            <span>
              {line.name}
              <small>
                {line.shade} · {line.part}
              </small>
            </span>
            <b>× {line.qty.toLocaleString('en-US')}</b>
          </li>
        ))}
      </ul>
      {source.moreLines > 0 && <p>And {source.moreLines.toLocaleString('en-US')} more kinds of piece.</p>}
    </section>
  );
}

export const day = (seconds: number) =>
  new Date(seconds * 1000).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
