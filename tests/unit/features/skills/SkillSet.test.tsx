import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SkillSet } from '@/src/features/skills';

vi.mock('next/image', () => ({
  // biome-ignore lint/performance/noImgElement: next/image のモック
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

const skill = (name: string, hidden = false) => ({
  fieldId: 'skill',
  name,
  logo: { url: `https://example.com/${name}.svg`, width: 40, height: 40 },
  hidden,
});

const data: SkillSet[] = [
  {
    id: 'coding',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    publishedAt: '2026-01-01T00:00:00.000Z',
    revisedAt: '2026-01-01T00:00:00.000Z',
    category: 'コーディング',
    skills: [skill('TypeScript'), skill('Google Tag Manager'), skill('非表示のスキル', true)],
  },
];

describe('SkillSet', () => {
  it('アイコンの下にスキル名を文字で表示する', () => {
    render(<SkillSet data={data} />);
    const list = screen.getByRole('list');
    expect(within(list).getByText('TypeScript')).toBeTruthy();
    expect(within(list).getByText('Google Tag Manager')).toBeTruthy();
  });

  it('名前を文字で出すので、アイコンは alt を空にして名前を 2 回読ませない', () => {
    const { container } = render(<SkillSet data={data} />);
    const images = container.querySelectorAll('img');
    expect(images).toHaveLength(2);
    for (const img of images) {
      expect(img.getAttribute('alt')).toBe('');
    }
    // alt が空の画像は img の役割を持たないため、名前付きの画像として見つからない
    expect(screen.queryByRole('img', { name: 'TypeScript' })).toBeNull();
  });

  it('hidden のスキルは表示しない', () => {
    render(<SkillSet data={data} />);
    expect(screen.queryByText('非表示のスキル')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});
