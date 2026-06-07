import { describe, it, expect } from 'vitest';
import { extractNgrams, jaccard, ngramToDisplay } from '../src/ngrams';

describe('extractNgrams', () => {
  it('빈 배열 → 빈 Set 반환', () => {
    expect(extractNgrams([], 2).size).toBe(0);
  });

  it('진행이 n보다 짧으면 빈 Set', () => {
    expect(extractNgrams(['0:maj'], 2).size).toBe(0);
    expect(extractNgrams(['0:maj', '9:min'], 3).size).toBe(0);
  });

  it('n=2 : 정확한 bigram 생성', () => {
    const result = extractNgrams(['0:maj', '9:min', '5:maj'], 2);
    expect(result.size).toBe(2);
    expect(result.has('0:maj→9:min')).toBe(true);
    expect(result.has('9:min→5:maj')).toBe(true);
  });

  it('n=3 : 정확한 trigram 생성', () => {
    const result = extractNgrams(['0:maj', '9:min', '5:maj', '7:maj'], 3);
    expect(result.size).toBe(2);
    expect(result.has('0:maj→9:min→5:maj')).toBe(true);
    expect(result.has('9:min→5:maj→7:maj')).toBe(true);
  });

  it('진행 길이 = n → ngram 1개', () => {
    const result = extractNgrams(['0:maj', '9:min'], 2);
    expect(result.size).toBe(1);
    expect(result.has('0:maj→9:min')).toBe(true);
  });

  it('중복 코드 → Set이므로 중복 제거', () => {
    // AABBA — bigrams: A→A, A→B, B→B, B→A (A→A is unique, A→B unique, etc.)
    const result = extractNgrams(['A', 'A', 'B', 'B', 'A'], 2);
    expect(result.has('A→A')).toBe(true);
    expect(result.has('A→B')).toBe(true);
    expect(result.has('B→B')).toBe(true);
    expect(result.has('B→A')).toBe(true);
    // A→A appears at idx 0,3 but Set deduplicates
    expect(result.size).toBe(4);
  });

  it('같은 코드만 반복 → bigram 1개', () => {
    const result = extractNgrams(['0:maj', '0:maj', '0:maj'], 2);
    expect(result.size).toBe(1);
    expect(result.has('0:maj→0:maj')).toBe(true);
  });

  it('긴 진행도 정확히 처리', () => {
    const prog = ['A', 'B', 'C', 'D', 'E'];
    const result = extractNgrams(prog, 2);
    // AB, BC, CD, DE
    expect(result.size).toBe(4);
    expect([...result]).toEqual(expect.arrayContaining(['A→B', 'B→C', 'C→D', 'D→E']));
  });
});

describe('jaccard', () => {
  it('둘 다 빈 집합 → 0', () => {
    expect(jaccard(new Set(), new Set())).toBe(0);
  });

  it('한쪽이 빈 집합 → 0', () => {
    expect(jaccard(new Set(['a']), new Set())).toBe(0);
    expect(jaccard(new Set(), new Set(['a']))).toBe(0);
  });

  it('완전히 겹치는 집합 → 1', () => {
    const s = new Set(['a', 'b', 'c']);
    expect(jaccard(s, s)).toBe(1);
  });

  it('동일한 두 집합 → 1', () => {
    expect(jaccard(new Set(['x', 'y']), new Set(['x', 'y']))).toBe(1);
  });

  it('전혀 겹치지 않으면 → 0', () => {
    expect(jaccard(new Set(['a', 'b']), new Set(['c', 'd']))).toBe(0);
  });

  it('부분 겹침: |교집합|/|합집합|', () => {
    // {a,b} ∩ {b,c} = {b}, {a,b} ∪ {b,c} = {a,b,c}
    // jaccard = 1/3 ≈ 0.333
    const result = jaccard(new Set(['a', 'b']), new Set(['b', 'c']));
    expect(result).toBeCloseTo(1 / 3, 5);
  });

  it('큰 집합 부분 겹침', () => {
    const s1 = new Set(['0:maj→9:min', '9:min→5:maj', '5:maj→7:maj']);
    const s2 = new Set(['0:maj→9:min', '9:min→5:maj', '5:maj→2:min']);
    // 교집합: {0:maj→9:min, 9:min→5:maj} = 2
    // 합집합: {0:maj→9:min, 9:min→5:maj, 5:maj→7:maj, 5:maj→2:min} = 4
    // jaccard = 2/4 = 0.5
    expect(jaccard(s1, s2)).toBeCloseTo(0.5, 5);
  });

  it('단일 원소 완전 일치', () => {
    expect(jaccard(new Set(['x']), new Set(['x']))).toBe(1);
  });

  it('단일 원소 불일치', () => {
    expect(jaccard(new Set(['x']), new Set(['y']))).toBe(0);
  });
});

describe('ngramToDisplay', () => {
  it('그대로 반환 (현재 구현은 identity)', () => {
    expect(ngramToDisplay('0:maj→9:min')).toBe('0:maj→9:min');
  });

  it('빈 문자열 → 빈 문자열', () => {
    expect(ngramToDisplay('')).toBe('');
  });

  it('화살표 없는 일반 문자열도 반환', () => {
    expect(ngramToDisplay('0:maj')).toBe('0:maj');
  });
});
