import styles from '@/src/features/skills/styles/SkillSet.module.css';
import Image from 'next/image';
import clsx from 'clsx';

export default function SkillSet({ data }: { data: SkillSet[] }) {
  return (
    <dl className={styles.container}>
      {data.map((skillSet) => (
        <div className={styles.inner} key={skillSet.id}>
          <dt className={styles.name}>{skillSet.category}</dt>
          <dd className={styles.description}>
            <ul className={styles.list}>
              {skillSet.skills.map(
                (skill) =>
                  !skill.hidden && (
                    <li className={styles.item} key={skill.name}>
                      {/* 名前を文字で出すので、アイコンは飾りとして alt を空にする（名前を 2 回読ませない。#132） */}
                      <Image
                        className={styles.icon}
                        src={skill.logo.url}
                        alt=""
                        width={skill.logo.width}
                        height={skill.logo.height}
                      />
                      <span className={clsx(styles.label, 'u-ellipsis')}>{skill.name}</span>
                    </li>
                  )
              )}
            </ul>
          </dd>
        </div>
      ))}
    </dl>
  );
}
