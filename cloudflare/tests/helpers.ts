/**
 * 테스트 헬퍼: MockD1, MockKV, 테스트 데이터, 환경 생성
 *
 * node:sqlite (Node 22+) 로 D1Database 를 인메모리 SQLite 로 모킹합니다.
 */
import { DatabaseSync } from 'node:sqlite';
import { app } from '../src/index';

// ─── D1PreparedStatement mock ─────────────────────────────────────────────────

class MockD1PreparedStatement {
  private boundValues: unknown[] = [];

  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
  ) {}

  bind(...values: unknown[]): MockD1PreparedStatement {
    const s = new MockD1PreparedStatement(this.db, this.sql);
    s.boundValues = values;
    return s;
  }

  async first<T = unknown>(_colName?: string): Promise<T | null> {
    try {
      const stmt = this.db.prepare(this.sql);
      const row = (stmt as any).get(...(this.boundValues as any[]));
      return (row ?? null) as T | null;
    } catch {
      return null;
    }
  }

  async all<T = unknown>(): Promise<{ results: T[]; success: boolean; meta: unknown }> {
    const stmt = this.db.prepare(this.sql);
    const results = (stmt as any).all(...(this.boundValues as any[])) as T[];
    return { results, success: true, meta: {} };
  }

  async run(): Promise<{ success: boolean; meta: unknown }> {
    try {
      const stmt = this.db.prepare(this.sql);
      (stmt as any).run(...(this.boundValues as any[]));
    } catch {
      /* ignore */
    }
    return { success: true, meta: {} };
  }

  async raw<T = unknown>(): Promise<T[]> {
    const stmt = this.db.prepare(this.sql);
    return (stmt as any).all(...(this.boundValues as any[])) as T[];
  }
}

// ─── D1Database mock ─────────────────────────────────────────────────────────

export class MockD1Database {
  constructor(private readonly db: DatabaseSync) {}

  prepare(sql: string): MockD1PreparedStatement {
    return new MockD1PreparedStatement(this.db, sql);
  }

  async batch(statements: MockD1PreparedStatement[]): Promise<unknown[]> {
    const results: unknown[] = [];
    for (const stmt of statements) {
      await stmt.run();
      results.push({ results: [], success: true, meta: {} });
    }
    return results;
  }

  async dump(): Promise<ArrayBuffer> {
    return new ArrayBuffer(0);
  }

  async exec(query: string): Promise<{ count: number; duration: number }> {
    this.db.exec(query);
    return { count: 0, duration: 0 };
  }
}

// ─── KVNamespace mock ────────────────────────────────────────────────────────

export class MockKV {
  private readonly store = new Map<string, string>();

  /** KV 값 직접 주입 (테스트용) */
  preset(key: string, value: string): void {
    this.store.set(key, value);
  }

  /** KV 저장소 초기화 */
  clear(): void {
    this.store.clear();
  }

  async get(key: string, typeOrOptions?: string | { type?: string }): Promise<unknown> {
    const typeStr =
      typeof typeOrOptions === 'string' ? typeOrOptions : typeOrOptions?.type;
    const val = this.store.get(key) ?? null;
    if (val === null) return null;
    if (typeStr === 'json') {
      try {
        return JSON.parse(val);
      } catch {
        return null;
      }
    }
    return val;
  }

  async put(key: string, value: string, _options?: unknown): Promise<void> {
    this.store.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async list(): Promise<{ keys: Array<{ name: string }> }> {
    return { keys: [...this.store.keys()].map((name) => ({ name })) };
  }
}

// ─── DB 스키마 ────────────────────────────────────────────────────────────────

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS songs (
  id                TEXT PRIMARY KEY,
  title             TEXT,
  artist            TEXT,
  key               TEXT,
  mode              TEXT,
  normalized_chords TEXT,
  raw_chords        TEXT,
  community_id      INTEGER,
  centrality        REAL,
  degree            INTEGER,
  source            TEXT DEFAULT 'mcgill'
);
CREATE TABLE IF NOT EXISTS edges (
  source         TEXT,
  target         TEXT,
  weight         REAL,
  shared_bigrams TEXT
);
CREATE TABLE IF NOT EXISTS ai_cache (
  cache_key         TEXT PRIMARY KEY,
  title             TEXT,
  artist            TEXT,
  raw_chords        TEXT,
  normalized_chords TEXT,
  key               TEXT,
  mode              TEXT,
  model_used        TEXT,
  created_at        TEXT,
  saved_to_songs    INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS song_ngrams (
  song_id TEXT,
  ngram   TEXT,
  n       INTEGER,
  PRIMARY KEY (song_id, ngram, n)
);
CREATE INDEX IF NOT EXISTS idx_songs_centrality ON songs(centrality DESC);
CREATE INDEX IF NOT EXISTS idx_songs_title       ON songs(title);
CREATE INDEX IF NOT EXISTS idx_songs_artist      ON songs(artist);
CREATE INDEX IF NOT EXISTS idx_edges_source      ON edges(source);
CREATE INDEX IF NOT EXISTS idx_edges_target      ON edges(target);
CREATE INDEX IF NOT EXISTS idx_ngrams            ON song_ngrams(n, ngram);
`;

// ─── 테스트 데이터 ────────────────────────────────────────────────────────────

/**
 * 4곡 · 2커뮤니티 테스트 데이터
 *
 * community 1: song_a (centrality 0.5), song_b (0.3)
 * community 2: song_c (centrality 0.8), song_d (0.2)
 *
 * 코드 진행 (normalized):
 *   song_a: [0:maj, 9:min, 5:maj, 7:maj]  ← C Am F G (key=C)
 *   song_b: [0:maj, 9:min, 5:maj, 2:min]  ← 비슷한 진행
 *   song_c: [0:min, 7:maj, 3:maj, 5:min]  ← 전혀 다른 진행
 *   song_d: [0:maj, 7:maj, 5:maj, 9:min]  ← 약간 다른 진행
 */
export const TEST_SONGS = [
  {
    id: 'song_a',
    title: 'Song Alpha',
    artist: 'Artist One',
    key: 'C',
    mode: 'major',
    normalized_chords: JSON.stringify(['0:maj', '9:min', '5:maj', '7:maj']),
    raw_chords: JSON.stringify([{ root: 'C', quality: 'maj' }, { root: 'A', quality: 'min' }]),
    community_id: 1,
    centrality: 0.5,
    degree: 10,
    source: 'test',
  },
  {
    id: 'song_b',
    title: 'Song Beta',
    artist: 'Artist Two',
    key: 'G',
    mode: 'major',
    normalized_chords: JSON.stringify(['0:maj', '9:min', '5:maj', '2:min']),
    raw_chords: JSON.stringify([{ root: 'G', quality: 'maj' }]),
    community_id: 1,
    centrality: 0.3,
    degree: 5,
    source: 'test',
  },
  {
    id: 'song_c',
    title: 'Song Gamma',
    artist: 'Artist Three',
    key: 'D',
    mode: 'minor',
    normalized_chords: JSON.stringify(['0:min', '7:maj', '3:maj', '5:min']),
    raw_chords: JSON.stringify([{ root: 'D', quality: 'min' }]),
    community_id: 2,
    centrality: 0.8,
    degree: 15,
    source: 'test',
  },
  {
    id: 'song_d',
    title: 'Song Delta',
    artist: 'Artist Four',
    key: 'F',
    mode: 'major',
    normalized_chords: JSON.stringify(['0:maj', '7:maj', '5:maj', '9:min']),
    raw_chords: JSON.stringify([{ root: 'F', quality: 'maj' }]),
    community_id: 2,
    centrality: 0.2,
    degree: 4,
    source: 'test',
  },
] as const;

export const TEST_EDGES = [
  // song_a ↔ song_b : 같은 커뮤니티, 높은 유사도
  {
    source: 'song_a',
    target: 'song_b',
    weight: 0.75,
    shared_bigrams: JSON.stringify(['0:maj→9:min', '9:min→5:maj']),
  },
  // song_a ↔ song_d : 다른 커뮤니티 (bridge)
  {
    source: 'song_a',
    target: 'song_d',
    weight: 0.15,
    shared_bigrams: JSON.stringify(['0:maj→7:maj']),
  },
  // song_b ↔ song_c : 다른 커뮤니티
  {
    source: 'song_b',
    target: 'song_c',
    weight: 0.5,
    shared_bigrams: JSON.stringify(['9:min→5:maj']),
  },
] as const;

/**
 * song_ngrams — /api/analyze 엔드포인트 테스트용
 *
 * song_a bigrams: 0:maj→9:min, 9:min→5:maj, 5:maj→7:maj
 * song_a trigrams: 0:maj→9:min→5:maj, 9:min→5:maj→7:maj
 *
 * song_b bigrams: 0:maj→9:min, 9:min→5:maj, 5:maj→2:min
 * song_b trigrams: 0:maj→9:min→5:maj, 9:min→5:maj→2:min
 *
 * song_c bigrams: 0:min→7:maj, 7:maj→3:maj, 3:maj→5:min
 * song_c trigrams: 0:min→7:maj→3:maj, 7:maj→3:maj→5:min
 */
export const TEST_NGRAMS = [
  // song_a
  { song_id: 'song_a', ngram: '0:maj→9:min', n: 2 },
  { song_id: 'song_a', ngram: '9:min→5:maj', n: 2 },
  { song_id: 'song_a', ngram: '5:maj→7:maj', n: 2 },
  { song_id: 'song_a', ngram: '0:maj→9:min→5:maj', n: 3 },
  { song_id: 'song_a', ngram: '9:min→5:maj→7:maj', n: 3 },
  // song_b
  { song_id: 'song_b', ngram: '0:maj→9:min', n: 2 },
  { song_id: 'song_b', ngram: '9:min→5:maj', n: 2 },
  { song_id: 'song_b', ngram: '5:maj→2:min', n: 2 },
  { song_id: 'song_b', ngram: '0:maj→9:min→5:maj', n: 3 },
  { song_id: 'song_b', ngram: '9:min→5:maj→2:min', n: 3 },
  // song_c — 쿼리와 겹치지 않는 진행
  { song_id: 'song_c', ngram: '0:min→7:maj', n: 2 },
  { song_id: 'song_c', ngram: '7:maj→3:maj', n: 2 },
  { song_id: 'song_c', ngram: '3:maj→5:min', n: 2 },
  { song_id: 'song_c', ngram: '0:min→7:maj→3:maj', n: 3 },
  { song_id: 'song_c', ngram: '7:maj→3:maj→5:min', n: 3 },
] as const;

// ─── DB 초기화 헬퍼 ───────────────────────────────────────────────────────────

export function createTestDb(opts?: { withNgrams?: boolean; withEdges?: boolean }): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA_SQL);

  // songs 삽입
  const insertSong = db.prepare(`
    INSERT INTO songs (id, title, artist, key, mode, normalized_chords, raw_chords,
                       community_id, centrality, degree, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const s of TEST_SONGS) {
    (insertSong as any).run(
      s.id, s.title, s.artist, s.key, s.mode,
      s.normalized_chords, s.raw_chords,
      s.community_id, s.centrality, s.degree, s.source,
    );
  }

  // edges (기본 true)
  if (opts?.withEdges !== false) {
    const insertEdge = db.prepare(
      'INSERT INTO edges (source, target, weight, shared_bigrams) VALUES (?, ?, ?, ?)',
    );
    for (const e of TEST_EDGES) {
      (insertEdge as any).run(e.source, e.target, e.weight, e.shared_bigrams);
    }
  }

  // ngrams (선택적)
  if (opts?.withNgrams) {
    const insertNgram = db.prepare(
      'INSERT OR IGNORE INTO song_ngrams (song_id, ngram, n) VALUES (?, ?, ?)',
    );
    for (const ng of TEST_NGRAMS) {
      (insertNgram as any).run(ng.song_id, ng.ngram, ng.n);
    }
  }

  return db;
}

// ─── 테스트 환경 생성 ─────────────────────────────────────────────────────────

export interface TestEnv {
  DB: MockD1Database;
  GRAPH_KV: MockKV;
  RATE_KV: MockKV;
  OPENROUTER_API_KEY: string;
  OPENROUTER_MODEL: string;
  ALLOWED_ORIGINS: string;
}

export function createTestEnv(opts?: {
  db?: DatabaseSync;
  apiKey?: string;
  graphData?: unknown;
  withNgrams?: boolean;
}): TestEnv {
  const db = opts?.db ?? createTestDb({ withNgrams: opts?.withNgrams ?? true });
  const graphKv = new MockKV();
  const rateKv = new MockKV();

  if (opts?.graphData !== undefined) {
    graphKv.preset('graph', JSON.stringify(opts.graphData));
  }

  return {
    DB: new MockD1Database(db),
    GRAPH_KV: graphKv,
    RATE_KV: rateKv,
    OPENROUTER_API_KEY: opts?.apiKey ?? 'test-api-key',
    OPENROUTER_MODEL: 'test-model',
    ALLOWED_ORIGINS: 'http://localhost:5173',
  };
}

// ─── 요청 헬퍼 ───────────────────────────────────────────────────────────────

/** app.request 의 타입을 느슨하게 감싸는 헬퍼 */
export async function req(
  path: string,
  init?: RequestInit,
  env?: TestEnv,
): Promise<Response> {
  return (app as any).request(path, init ?? {}, env ?? createTestEnv());
}

export async function get(path: string, env?: TestEnv): Promise<Response> {
  return req(path, { method: 'GET' }, env);
}

export async function post(path: string, body: unknown, env?: TestEnv): Promise<Response> {
  return req(
    path,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    env,
  );
}

// 샘플 graph 데이터
export const SAMPLE_GRAPH = {
  nodes: [
    { id: 'song_a', title: 'Song Alpha', artist: 'Artist One', community: 1, centrality: 0.5, degree: 10 },
    { id: 'song_b', title: 'Song Beta', artist: 'Artist Two', community: 1, centrality: 0.3, degree: 5 },
  ],
  edges: [
    { source: 'song_a', target: 'song_b', weight: 0.75 },
  ],
  stats: { num_songs: 2, num_edges: 1, num_communities: 1 },
};
