'use client';

import Image from 'next/image';
import { useState } from 'react';
import styles from '../site.module.css';

/** Nothing heavy loads until someone asks for it. */
export default function Demo({ id, name, image }: { id: string; name: string; image: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.demoFrame}>
      {open ? (
        <iframe src={`/studforge/index.html?ref=${id}&standalone=1`} title={name + ' in 3D'} />
      ) : (
        <button onClick={() => setOpen(true)}>
          <Image unoptimized src={image} alt="" width={960} height={540} />
          <span className={styles.primary}>Open it in 3D</span>
        </button>
      )}
    </div>
  );
}
