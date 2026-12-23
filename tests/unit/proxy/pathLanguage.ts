import { DFA, JS, NFA, type NoParent, type Concatenation, Words } from 'refa';

/** 正規表現が受け付ける文字列の集合。長さの上限なしに、すべての文字列を表す */
export type PathLanguage = DFA;

const OPTIONS = { maxCharacter: 0xffff };

const minimized = (dfa: DFA): DFA => {
  dfa.minimize();
  return dfa;
};

export const complement = (language: DFA): DFA => {
  const copy = language.copy();
  copy.complement();
  return minimized(copy);
};

export const intersect = (a: DFA, b: DFA): DFA => minimized(DFA.fromIntersection(a, b));

export const union = (a: DFA, b: DFA): DFA => complement(intersect(complement(a), complement(b)));

/** a に含まれて b に含まれない文字列の例（短い順に最大 limit 件）。空なら a は b に収まっている */
export const examplesOutside = (a: DFA, b: DFA, limit = 5): string[] => {
  const examples: string[] = [];
  for (const word of intersect(a, complement(b)).words()) {
    examples.push(Words.fromUTF16ToString(word));
    if (examples.length === limit) break;
  }
  return examples;
};

export const accepts = (language: DFA, path: string): boolean =>
  language.test(Words.fromStringToUTF16(path));

type Element = NoParent<Concatenation>['elements'][number];

const hasAssertion = (element: Element): boolean => {
  if (element.type === 'Assertion') return true;
  if (element.type === 'CharacterClass' || element.type === 'Unknown') return false;
  return element.alternatives.some((alternative) => alternative.elements.some(hasAssertion));
};

const isStartAnchor = (element: Element | undefined): boolean =>
  element?.type === 'Assertion' &&
  element.kind === 'behind' &&
  element.negate &&
  element.alternatives.length === 1 &&
  element.alternatives[0].elements.length === 1 &&
  element.alternatives[0].elements[0].type === 'CharacterClass' &&
  element.alternatives[0].elements[0].characters.isAll;

/**
 * alternatives のどれかに一致し、残りが rest に入る文字列の集合。
 * 先読みは「その位置から文字列の終わりまで」の条件なので、残り全体の集合との共通部分・差として正確に求める
 */
const followedBy = (alternatives: readonly NoParent<Concatenation>[], rest: DFA): DFA =>
  alternatives
    .map(({ elements }) => elements.reduceRight<DFA>((tail, element) => step(element, tail), rest))
    .reduce(union, DFA.empty(OPTIONS));

const step = (element: Element, rest: DFA): DFA => {
  if (!hasAssertion(element)) {
    const nfa = NFA.fromRegex([{ type: 'Concatenation', elements: [element] }], OPTIONS, {
      assertions: 'throw',
      unknowns: 'throw',
    });
    nfa.appendInto(NFA.fromFA(rest));
    return minimized(DFA.fromFA(nfa));
  }
  if (element.type === 'Assertion' && element.kind === 'ahead') {
    const ahead = followedBy(element.alternatives, DFA.all(OPTIONS));
    return intersect(rest, element.negate ? complement(ahead) : ahead);
  }
  if (element.type === 'Alternation') return followedBy(element.alternatives, rest);
  if (element.type === 'Quantifier' && element.min === 0 && element.max === 1) {
    return union(rest, followedBy(element.alternatives, rest));
  }
  throw new Error(
    `この正規表現の ${element.type} は変換に対応していません（後読み・先読みの繰り返しなど）`
  );
};

/** `new RegExp(source).exec(文字列)` が一致する文字列の集合。`^` で始まる正規表現だけを受け付ける */
export const languageOf = (source: string): PathLanguage => {
  const { expression } = JS.Parser.fromLiteral({ source, flags: '' }).parse({
    assertions: 'parse',
    backreferences: 'throw',
  });
  const alternatives = expression.alternatives.map(({ elements }) => {
    if (!isStartAnchor(elements[0])) throw new Error(`^ で始まらない正規表現です: ${source}`);
    return { type: 'Concatenation' as const, elements: elements.slice(1) };
  });
  return followedBy(alternatives, DFA.all(OPTIONS));
};
