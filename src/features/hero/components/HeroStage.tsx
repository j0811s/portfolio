'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import styles from '@/src/features/hero/styles/Hero.module.css';
import { whenIdle } from '@/src/features/mascot/components/whenIdle';
import HeroShapes from './HeroShapes';
import { type Board, mountBoard } from './mountBoard';

const LOGO_RIPPLE_STRENGTH = 0.55;

interface Props {
  skills: SkillInfo;
  children: ReactNode;
}

export default function HeroStage({ skills, children }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<Board | null>(null);

  useEffect(() => {
    const cancel = whenIdle(() => {
      if (!canvasRef.current || !textRef.current) return;
      boardRef.current = mountBoard(canvasRef.current, textRef.current);
    });
    return () => {
      cancel();
      boardRef.current?.unmount();
      boardRef.current = null;
    };
  }, []);

  const rippleFromLogo = (logo: Element) => {
    const { left, top, width, height } = logo.getBoundingClientRect();
    boardRef.current?.ripple(left + width / 2, top + height / 2, LOGO_RIPPLE_STRENGTH);
  };

  return (
    <>
      <div className={styles.board} aria-hidden="true">
        <canvas ref={canvasRef} className={styles.boardCanvas} />
      </div>
      <section className={styles.hero}>
        <HeroShapes skills={skills} onLogoAppear={rippleFromLogo} />
        <div ref={textRef} className={styles.inner}>
          {children}
        </div>
      </section>
    </>
  );
}
