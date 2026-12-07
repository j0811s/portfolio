import { describe, expect, it } from 'vitest';
import { isInternalNavigationClick, shouldShowHeart } from '@/src/features/mascot/libs/triggers';

const here = { origin: 'http://localhost:3000', pathname: '/blog/', search: '' };
function click(html: string, extra: Partial<MouseEvent> = {}) {
  document.body.innerHTML = html;
  const target = document.querySelector('[data-t]') as Element;
  return {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    target,
    ...extra,
  } as MouseEvent;
}

describe('isInternalNavigationClick', () => {
  it('サイト内の別ページ', () => {
    expect(
      isInternalNavigationClick(click('<a href="/resume/"><span data-t>x</span></a>'), here)
    ).toBe(true);
    expect(isInternalNavigationClick(click('<a data-t href="/blog/?page=2">x</a>'), here)).toBe(
      true
    );
  });
  it('対象外', () => {
    expect(isInternalNavigationClick(click('<a data-t href="/blog/">x</a>'), here)).toBe(false);
    expect(isInternalNavigationClick(click('<a data-t href="/blog/#top">x</a>'), here)).toBe(false);
    expect(
      isInternalNavigationClick(click('<a data-t href="https://example.com/">x</a>'), here)
    ).toBe(false);
    expect(
      isInternalNavigationClick(click('<a data-t href="/a/" target="_blank">x</a>'), here)
    ).toBe(false);
    expect(isInternalNavigationClick(click('<a data-t href="/a.pdf" download>x</a>'), here)).toBe(
      false
    );
    expect(
      isInternalNavigationClick(click('<a data-t href="/a/">x</a>', { metaKey: true }), here)
    ).toBe(false);
    expect(
      isInternalNavigationClick(click('<a data-t href="/a/">x</a>', { button: 1 }), here)
    ).toBe(false);
    expect(
      isInternalNavigationClick(
        click('<a data-t href="/a/">x</a>', { defaultPrevented: true }),
        here
      )
    ).toBe(false);
    expect(isInternalNavigationClick(click('<button data-t>x</button>'), here)).toBe(false);
  });
  it('他の修飾キーと空の target 属性', () => {
    expect(
      isInternalNavigationClick(click('<a data-t href="/a/">x</a>', { ctrlKey: true }), here)
    ).toBe(false);
    expect(
      isInternalNavigationClick(click('<a data-t href="/a/">x</a>', { shiftKey: true }), here)
    ).toBe(false);
    expect(
      isInternalNavigationClick(click('<a data-t href="/a/">x</a>', { altKey: true }), here)
    ).toBe(false);
    expect(isInternalNavigationClick(click('<a data-t href="/a/" target="">x</a>'), here)).toBe(
      true
    );
  });
  it('Element でない target や解釈できない href では false', () => {
    expect(
      isInternalNavigationClick(click('<a data-t href="/a/">x</a>', { target: null }), here)
    ).toBe(false);
    const text = document.createTextNode('x');
    expect(
      isInternalNavigationClick(click('<a data-t href="/a/">x</a>', { target: text }), here)
    ).toBe(false);
    expect(isInternalNavigationClick(click('<a data-t href="http://[">x</a>'), here)).toBe(false);
  });
});

describe('shouldShowHeart', () => {
  it('長いページの一番下で 1 回だけ', () => {
    expect(
      shouldShowHeart({ scrollY: 1196, innerHeight: 800, scrollHeight: 2000, alreadyShown: false })
    ).toBe(true);
    expect(
      shouldShowHeart({ scrollY: 1000, innerHeight: 800, scrollHeight: 2000, alreadyShown: false })
    ).toBe(false);
    expect(
      shouldShowHeart({ scrollY: 1200, innerHeight: 800, scrollHeight: 2000, alreadyShown: true })
    ).toBe(false);
  });
  it('短いページでは出さない', () => {
    expect(
      shouldShowHeart({ scrollY: 300, innerHeight: 800, scrollHeight: 1100, alreadyShown: false })
    ).toBe(false);
  });
});
