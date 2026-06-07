/**
 * N-gram 유틸리티 — Workers/Node.js 모두 사용 가능한 순수 함수.
 *
 * D1 저장 형식: "0:maj→9:min" (→ 구분자)
 * NUL(\x00) 대신 → 를 사용해 SQLite TEXT 컬럼 호환성 확보.
 */

/** n-gram 집합 추출 (→ 구분자) */
export function extractNgrams(progression: string[], n: number): Set<string> {
  if (progression.length < n) return new Set();
  const ngrams = new Set<string>();
  for (let i = 0; i <= progression.length - n; i++) {
    ngrams.add(progression.slice(i, i + n).join('→'));
  }
  return ngrams;
}

/** Jaccard 유사도: |교집합| / |합집합| */
export function jaccard(s1: Set<string>, s2: Set<string>): number {
  if (s1.size === 0 && s2.size === 0) return 0;
  let intersectionSize = 0;
  for (const item of s1) {
    if (s2.has(item)) intersectionSize++;
  }
  const unionSize = s1.size + s2.size - intersectionSize;
  return unionSize === 0 ? 0 : intersectionSize / unionSize;
}

/** n-gram 문자열을 그대로 표시용으로 반환 (이미 → 구분자 사용) */
export function ngramToDisplay(ngram: string): string {
  return ngram;
}
