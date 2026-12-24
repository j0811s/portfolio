'use client';

import styles from '@/src/features/blog/styles/Eyecatch.module.css';
import clsx from 'clsx';
import Image from 'next/image';
import { useState, ViewTransition } from 'react';
import { SkeletonImage } from '@/src/features/skeleton';
import PlaceholderImage from '@/src/features/blog/components/PlaceholderImage';
import { openPostTransition } from '@/src/libs/blog/openPostTransition';

interface Props {
  postId: string;
  eyecatch: BlogPost['eyecatch'];
  className?: string;
  /** 開いてすぐ見える画像。遅延読み込みにせず、ほかの画像より先に読み込む */
  eager?: boolean;
}

/**
 * 記事のアイキャッチ。カードを押して記事を開くと、カードの画像が記事の先頭の画像へつながって動く。
 * 移った先でも読み込み済みの画像をすぐ出せるよう、どこに置いても同じ URL の画像を使う
 */
function Eyecatch({ postId, eyecatch, className, eager = false }: Props) {
  const [loaded, setLoaded] = useState(false);

  return (
    <ViewTransition
      name={`eyecatch-${postId}`}
      share={{ [openPostTransition(postId)]: 'eyecatch', default: 'none' }}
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
