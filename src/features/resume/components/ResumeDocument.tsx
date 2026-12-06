import styles from '@/src/features/resume/styles/ResumeDocument.module.css';
import { SectionTitle } from '@/src/components';
import { careerHeading, clean, hasProjectContent } from '@/src/libs/resume/format';
import { buildSkillUsage, splitTechnologies } from '@/src/libs/resume/technologies';

type Props = {
  resume: Resume;
  careers: Career[];
  skillSets: SkillSet[];
};

const isHttpUrl = (value: string): boolean => /^https?:\/\//i.test(value);

/** 見出し付きの節。見出しは `aria-labelledby` で節の名前にもする */
const Section = ({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) => (
  <section className={styles.section} aria-labelledby={id}>
    <SectionTitle id={id} title={title} level={2} className={styles.sectionTitle} />
    {children}
  </section>
);

const TextBlock = ({ text }: { text: string }) => <p className={styles.text}>{text}</p>;

const Labeled = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <>
    <dt className={styles.label}>{label}</dt>
    <dd className={styles.value}>{children}</dd>
  </>
);

const Project = ({ info }: { info: CareerInfo }) => {
  const project = clean(info.project);
  const url = clean(info.url);
  const role = clean(info.role);
  const details = clean(info.details);
  const member = clean(info.member);
  const achievements = clean(info.achievements);
  const technologies = splitTechnologies(info.technologies).map((technology, position) => ({
    key: `${technology}-${position}`,
    technology,
  }));

  return (
    <article className={styles.project}>
      {project && <h4 className={styles.projectName}>{project}</h4>}
      <dl className={styles.fields}>
        {url && (
          <Labeled label="URL">
            {isHttpUrl(url) ? (
              <a className={styles.link} href={url} target="_blank" rel="noreferrer">
                {url}
              </a>
            ) : (
              url
            )}
          </Labeled>
        )}
        {role && <Labeled label="役割">{role}</Labeled>}
        {details && <Labeled label="詳細">{details}</Labeled>}
        {member && <Labeled label="メンバー">{member}</Labeled>}
        {technologies.length > 0 && (
          <Labeled label="技術スタック">
            <ul className={styles.tags}>
              {technologies.map(({ key, technology }) => (
                <li key={key} className={styles.tag}>
                  {technology}
                </li>
              ))}
            </ul>
          </Labeled>
        )}
        {achievements && <Labeled label="成果">{achievements}</Labeled>}
      </dl>
    </article>
  );
};

/** 職務経歴書の本文（人間向け）。節の順番・項目名・空の項目を出さない規則は Markdown と同じ */
export default function ResumeDocument({ resume, careers, skillSets }: Props) {
  const summary = clean(resume.summary);
  const strengths = clean(resume.strengths);
  const selfPr = clean(resume.selfPr);
  const visibleCareers = careers
    .map((career) => ({
      career,
      // 繰り返しフィールドには ID が無いので、元の並びの位置でキーを作る（並べ替えは描画側で起きない）
      projects: (career.info ?? [])
        .map((info, position) => ({ key: `${career.id}-${position}`, info }))
        .filter(({ info }) => hasProjectContent(info)),
    }))
    .filter(({ projects }) => projects.length > 0);
  // カテゴリ名・スキル名が重複してもキーがぶつからないよう、位置を足して作る
  const skillUsage = buildSkillUsage(skillSets, careers).map((entry, categoryPosition) => ({
    ...entry,
    key: `${entry.category}-${categoryPosition}`,
    skills: entry.skills.map((skill, skillPosition) => ({
      ...skill,
      key: `${skill.name}-${skillPosition}`,
    })),
  }));

  return (
    <div className={styles.container}>
      {summary && (
        <Section id="resume-summary" title="職務要約">
          <TextBlock text={summary} />
        </Section>
      )}
      {strengths && (
        <Section id="resume-strengths" title="活かせる経験・スキル">
          <TextBlock text={strengths} />
        </Section>
      )}
      {visibleCareers.length > 0 && (
        <Section id="resume-careers" title="職務経歴">
          {visibleCareers.map(({ career, projects }) => {
            const heading = careerHeading(career);
            return (
              <div key={career.id} className={styles.career}>
                {heading && <h3 className={styles.careerHeading}>{heading}</h3>}
                {projects.map(({ key, info }) => (
                  <Project key={key} info={info} />
                ))}
              </div>
            );
          })}
        </Section>
      )}
      {skillUsage.length > 0 && (
        <Section id="resume-skills" title="技術スキル">
          {skillUsage.map(({ key, category, skills }) => (
            <div key={key} className={styles.career}>
              <h3 className={styles.careerHeading}>{category}</h3>
              <ul className={styles.skills}>
                {skills.map(({ key, name, projects }) => (
                  <li key={key} className={styles.skillChip}>
                    {name}
                    {projects.length > 0 && (
                      // 件数は見た目の目印。読み上げは下の案件名の一覧に任せる
                      <span className={styles.skillCount} aria-hidden="true">
                        ×{projects.length}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {skills.some(({ projects }) => projects.length > 0) && (
                // 案件名をチップの下に添えるとチップの間隔が崩れるため、並びの下にまとめる
                <dl className={styles.skillUsage}>
                  {skills
                    .filter(({ projects }) => projects.length > 0)
                    .map(({ key, name, projects }) => (
                      <div key={key} className={styles.skillUsageRow}>
                        <dt className={styles.skillUsageName}>{name}</dt>
                        <dd className={styles.skillUsageProjects}>{projects.join('、')}</dd>
                      </div>
                    ))}
                </dl>
              )}
            </div>
          ))}
        </Section>
      )}
      {selfPr && (
        <Section id="resume-self-pr" title="自己PR">
          <TextBlock text={selfPr} />
        </Section>
      )}
    </div>
  );
}
