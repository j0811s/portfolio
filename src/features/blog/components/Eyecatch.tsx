'use client';

import styles from '@/src/features/blog/styles/Eyecatch.module.css';
import clsx from 'clsx';
import Image from 'next/image';
import { useState, ViewTransition } from 'react';
import { SkeletonImage } from '@/src/features/skeleton';
import PlaceholderImage from '@/src/features/blog/components/PlaceholderImage';
import { openPostOf } from '@/src/libs/blog/openPostTransition';

interface Props {
  postId: string;
  eyecatch: BlogPost['eyecatch'];
  className?: string;
  /** 開いてすぐ見える画像。遅延読み込みにせず、ほかの画像より先に読み込む */
  eager?: boolean;
}

function Eyecatch({ postId, eyecatch, className, eager = false }: Props) {
  const [loaded, setLoaded] = useState(false);

  return (
    <ViewTransition
      name={`eyecatch-${postId}`}
      share={{ [openPostOf(postId)]: 'eyecatch', default: 'none' }}
      default="none"
    >
      <figure className={clsx(styles.postListEyecatchContainer, className)}>
        {!eyecatch && <PlaceholderImage />}

        {eyecatch && !loaded && <SkeletonImage />}

        {eyecatch && (
          <Image
            className={clsx(styles.postListEyecatch, loaded && styles.isLoaded)}
            src={`${eyecatch.url}?auto=format&w=880&ar=16:9&fit=crop&q=50`}
            alt=""
            width={eyecatch.width}
            height={eyecatch.height}
            loading={eager ? 'eager' : 'lazy'}
            fetchPriority={eager ? 'high' : undefined}
            onLoad={() => setLoaded(true)}
          />
        )}
      </figure>
    </ViewTransition>
  );
}

export default Eyecatch;
