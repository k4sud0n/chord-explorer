import type { DbInstance as DatabaseSync } from './sqlite';

// ─── 모듈 레벨 캐시 ───────────────────────────────────────────────────────────
let ngramsCache: Map<string, Set<string>> | null = null;
let trigramsCache: Map<string, Set<string>> | null = null;

// ─── 핵심 함수 ────────────────────────────────────────────────────────────────

/**
 * n-gram 집합 추출. 내부 구분자로 \x00(NUL) 사용 — 코드 표기에 포함되지 않음.
 */
export function extractNgrams(progression: string[], n: number): Set<string> {
  if (progression.length < n) return new Set();
  const ngrams = new Set<string>();
  for (let i = 0; i <= progression.length - n; i++) {
    ngrams.add(progression.slice(i, i + n).join('\x00'));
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

/** 내부 NUL 구분자 → 프론트엔드 표시용 → 기호 변환 */
export function ngramToDisplay(ngram: string): string {
  return ngram.split('\x00').join('→');
}

// ─── 캐시 관리 ────────────────────────────────────────────────────────────────

function buildCache(db: DatabaseSync): void {
  const rows = db
    .prepare('SELECT id, normalized_chords FROM songs')
    .all() as Array<{ id: string; normalized_chords: string }>;

  ngramsCache = new Map();
  trigramsCache = new Map();

  for (const row of rows) {
    const prog: string[] = JSON.parse(row.normalized_chords || '[]');
    ngramsCache.set(row.id, extractNgrams(prog, 2));
    trigramsCache.set(row.id, extractNgrams(prog, 3));
  }
}

export function getNgramsCache(db: DatabaseSync): Map<string, Set<string>> {
  if (!ngramsCache) buildCache(db);
  return ngramsCache!;
}

export function getTrigramsCache(db: DatabaseSync): Map<string, Set<string>> {
  if (!trigramsCache) buildCache(db);
  return trigramsCache!;
}

/** 새 곡 저장 후 캐시 즉시 반영 — 서버 재시작 불필요 */
export function updateCache(songId: string, normChords: string[]): void {
  if (ngramsCache !== null) ngramsCache.set(songId, extractNgrams(normChords, 2));
  if (trigramsCache !== null) trigramsCache.set(songId, extractNgrams(normChords, 3));
}

/** 서버 시작 시 캐시 워밍업 */
export function warmCache(db: DatabaseSync): void {
  buildCache(db);
}

/** 테스트용: 캐시 초기화 */
export function resetNgramCache(): void {
  ngramsCache = null;
  trigramsCache = null;
}
