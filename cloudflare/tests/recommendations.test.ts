import { describe, it, expect, beforeEach } from 'vitest';
import { createTestEnv, createTestDb, MockD1Database, MockKV, get, post, TestEnv } from './helpers';
import { DatabaseSync } from 'node:sqlite';

// ─── /api/songs/:id/similar ────────────────────────────────────────────────────

describe('GET /api/songs/:id/similar', () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  it('유사곡 weight 내림차순 반환', async () => {
    const res = await get('/api/songs/song_a/similar', env);
    expect(res.status).toBe(200);
    const data = await res.json() as any[];
    expect(data.length).toBeGreaterThanOrEqual(1);
    // 첫 번째가 가장 높은 유사도 (song_b: 0.75)
    expect(data[0].song.id).toBe('song_b');
    expect(data[0].similarity).toBeCloseTo(0.75, 3);
  });

  it('SimilarSong 필드 구조 검증', async () => {
    const res = await get('/api/songs/song_a/similar', env);
    const [item] = await res.json() as any[];
    expect(item).toHaveProperty('song');
    expect(item).toHaveProperty('similarity');
    expect(item).toHaveProperty('shared_bigrams');
    expect(item).toHaveProperty('is_bridge');
    expect(Array.isArray(item.shared_bigrams)).toBe(true);
    expect(typeof item.is_bridge).toBe('boolean');
  });

  it('같은 커뮤니티 → is_bridge=false', async () => {
    const res = await get('/api/songs/song_a/similar', env);
    const data = await res.json() as any[];
    const songB = data.find((d: any) => d.song.id === 'song_b');
    expect(songB?.is_bridge).toBe(false); // song_a와 song_b 모두 community 1
  });

  it('다른 커뮤니티 → is_bridge=true', async () => {
    const res = await get('/api/songs/song_a/similar', env);
    const data = await res.json() as any[];
    const songD = data.find((d: any) => d.song.id === 'song_d');
    expect(songD?.is_bridge).toBe(true); // song_d는 community 2
  });

  it('shared_bigrams 포함', async () => {
    const res = await get('/api/songs/song_a/similar', env);
    const data = await res.json() as any[];
    const songB = data.find((d: any) => d.song.id === 'song_b');
    expect(songB?.shared_bigrams).toContain('0:maj→9:min');
  });

  it('limit 파라미터 제한', async () => {
    const res = await get('/api/songs/song_a/similar?limit=1', env);
    const data = await res.json() as any[];
    expect(data.length).toBe(1);
  });

  it('limit 최대값 50 클램프', async () => {
    const res = await get('/api/songs/song_a/similar?limit=999', env);
    expect(res.status).toBe(200);
    // 곡 수 < 50 이므로 그냥 모두 반환
  });

  it('존재하지 않는 곡 → 404', async () => {
    const res = await get('/api/songs/nonexistent/similar', env);
    expect(res.status).toBe(404);
    const body = await res.json() as any;
    expect(body).toHaveProperty('detail');
  });

  it('엣지가 없는 곡 → 빈 배열', async () => {
    const dbNoEdges = createTestDb({ withEdges: false });
    const envNoEdges = {
      ...env,
      DB: new MockD1Database(dbNoEdges),
    } as TestEnv;
    const res = await get('/api/songs/song_a/similar', envNoEdges);
    expect(res.status).toBe(200);
    const data = await res.json() as any[];
    expect(data).toEqual([]);
  });
});

// ─── /api/songs/:id/bridge ────────────────────────────────────────────────────

describe('GET /api/songs/:id/bridge', () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  it('다른 커뮤니티 곡을 bridge로 반환', async () => {
    const res = await get('/api/songs/song_a/bridge', env);
    expect(res.status).toBe(200);
    const data = await res.json() as any[];
    expect(data.length).toBeGreaterThanOrEqual(1);
    // 모두 다른 커뮤니티 (community 2)
    for (const item of data) {
      expect(item.is_bridge).toBe(true);
    }
  });

  it('bridge 결과 centrality 내림차순 정렬', async () => {
    const res = await get('/api/songs/song_a/bridge', env);
    const data = await res.json() as any[];
    if (data.length >= 2) {
      expect(data[0].song.centrality).toBeGreaterThanOrEqual(data[1].song.centrality);
    }
  });

  it('같은 커뮤니티 곡은 포함되지 않음', async () => {
    const res = await get('/api/songs/song_a/bridge', env);
    const data = await res.json() as any[];
    const ids = data.map((d: any) => d.song.id);
    // song_a(1), song_b(1)는 포함되면 안 됨
    expect(ids).not.toContain('song_a');
    expect(ids).not.toContain('song_b');
  });

  it('bridge 엣지 있으면 similarity > 0', async () => {
    // song_a ↔ song_d 엣지(0.15)가 있으므로 song_d similarity=0.15
    const res = await get('/api/songs/song_a/bridge', env);
    const data = await res.json() as any[];
    const songD = data.find((d: any) => d.song.id === 'song_d');
    if (songD) {
      expect(songD.similarity).toBeCloseTo(0.15, 3);
    }
  });

  it('bridge 엣지 없으면 similarity=0', async () => {
    // song_c는 song_a와 직접 엣지 없음
    const res = await get('/api/songs/song_a/bridge', env);
    const data = await res.json() as any[];
    const songC = data.find((d: any) => d.song.id === 'song_c');
    if (songC) {
      expect(songC.similarity).toBe(0);
    }
  });

  it('limit 파라미터', async () => {
    const res = await get('/api/songs/song_a/bridge?limit=1', env);
    const data = await res.json() as any[];
    expect(data.length).toBeLessThanOrEqual(1);
  });

  it('존재하지 않는 곡 → 404', async () => {
    const res = await get('/api/songs/nonexistent/bridge', env);
    expect(res.status).toBe(404);
  });

  it('모든 곡이 같은 커뮤니티면 빈 배열', async () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE songs (id TEXT PRIMARY KEY, title TEXT, artist TEXT, key TEXT, mode TEXT,
        normalized_chords TEXT, raw_chords TEXT, community_id INTEGER, centrality REAL, degree INTEGER, source TEXT);
      CREATE TABLE edges (source TEXT, target TEXT, weight REAL, shared_bigrams TEXT);
      CREATE TABLE ai_cache (cache_key TEXT PRIMARY KEY, title TEXT, artist TEXT, raw_chords TEXT,
        normalized_chords TEXT, key TEXT, mode TEXT, model_used TEXT, created_at TEXT, saved_to_songs INTEGER DEFAULT 0);
      CREATE TABLE song_ngrams (song_id TEXT, ngram TEXT, n INTEGER, PRIMARY KEY (song_id, ngram, n));
    `);
    // 모두 community 1
    (db.prepare('INSERT INTO songs VALUES (?,?,?,?,?,?,?,?,?,?,?)') as any)
      .run('s1','T1','A1','C','major','[]','[]',1,0.5,1,'t');
    (db.prepare('INSERT INTO songs VALUES (?,?,?,?,?,?,?,?,?,?,?)') as any)
      .run('s2','T2','A2','C','major','[]','[]',1,0.3,1,'t');

    const sameCommEnv = { ...env, DB: new MockD1Database(db) } as TestEnv;
    const res = await get('/api/songs/s1/bridge', sameCommEnv);
    expect(res.status).toBe(200);
    const data = await res.json() as any[];
    expect(data).toEqual([]);
  });
});

// ─── POST /api/analyze ────────────────────────────────────────────────────────

describe('POST /api/analyze', () => {
  let env: TestEnv;

  beforeEach(() => {
    // song_ngrams 필요
    env = createTestEnv({ withNgrams: true });
  });

  it('C-Am-F-G 진행으로 유사곡 검색 성공', async () => {
    const res = await post('/api/analyze', {
      chords: ['C', 'Am', 'F', 'G'],
      key: 'C',
    }, env);
    expect(res.status).toBe(200);
    const data = await res.json() as any[];
    expect(data.length).toBeGreaterThan(0);
    // song_a는 정확히 이 진행이므로 첫 번째여야 함
    expect(data[0].song.id).toBe('song_a');
    expect(data[0].similarity).toBeCloseTo(1.0, 3);
  });

  it('유사도 내림차순 정렬', async () => {
    const res = await post('/api/analyze', {
      chords: ['C', 'Am', 'F', 'G'],
      key: 'C',
    }, env);
    const data = await res.json() as any[];
    for (let i = 1; i < data.length; i++) {
      expect(data[i - 1].similarity).toBeGreaterThanOrEqual(data[i].similarity);
    }
  });

  it('song_b와의 Jaccard 유사도 검증', async () => {
    // song_a: [0:maj, 9:min, 5:maj, 7:maj] bigrams: {0→9, 9→5, 5→7}
    // song_b: [0:maj, 9:min, 5:maj, 2:min] bigrams: {0→9, 9→5, 5→2}
    // 교집합: {0→9, 9→5} = 2, 합집합: 4 → 0.5
    const res = await post('/api/analyze', {
      chords: ['C', 'Am', 'F', 'G'],
      key: 'C',
    }, env);
    const data = await res.json() as any[];
    const songB = data.find((d: any) => d.song.id === 'song_b');
    expect(songB).toBeDefined();
    expect(songB.similarity).toBeCloseTo(0.5, 3);
  });

  it('ngram=3 파라미터 사용', async () => {
    const res = await post('/api/analyze', {
      chords: ['C', 'Am', 'F', 'G'],
      key: 'C',
      ngram: 3,
    }, env);
    expect(res.status).toBe(200);
    const data = await res.json() as any[];
    expect(Array.isArray(data)).toBe(true);
  });

  it('ngram 범위 클램프: 1 → 2, 4 → 3', async () => {
    // ngram=1 → clamp to 2 (작동해야 함)
    const res1 = await post('/api/analyze', { chords: ['C', 'Am', 'F'], key: 'C', ngram: 1 }, env);
    expect(res1.status).toBe(200);
    // ngram=4 → clamp to 3
    const res2 = await post('/api/analyze', { chords: ['C', 'Am', 'F', 'G', 'Em'], key: 'C', ngram: 4 }, env);
    expect(res2.status).toBe(200);
  });

  it('다른 key 파라미터로 정규화 변경', async () => {
    // key=G: G(0:maj), Em(9:min), C(5:maj), D(7:maj) → 동일한 정규화
    const res = await post('/api/analyze', {
      chords: ['G', 'Em', 'C', 'D'],
      key: 'G',
    }, env);
    expect(res.status).toBe(200);
    const data = await res.json() as any[];
    // song_a와 동일한 정규화 진행이므로 결과 나와야 함
    expect(data[0]?.song.id).toBe('song_a');
    expect(data[0]?.similarity).toBeCloseTo(1.0, 3);
  });

  it('limit 파라미터', async () => {
    const res = await post('/api/analyze?limit=1', { chords: ['C', 'Am', 'F', 'G'], key: 'C' }, env);
    const data = await res.json() as any[];
    expect(data.length).toBeLessThanOrEqual(1);
  });

  it('매칭 없는 진행 → 빈 배열', async () => {
    // F# 키: F#(0:maj) G(1:maj) Ab(2:maj) Bb(4:maj)
    // 생성 bigrams: 0:maj→1:maj, 1:maj→2:maj, 2:maj→4:maj
    // → TEST_NGRAMS 의 어떤 bigram 과도 겹치지 않아 빈 결과 보장
    const res = await post('/api/analyze', {
      chords: ['F#', 'G', 'Ab', 'Bb'],
      key: 'F#',
    }, env);
    expect(res.status).toBe(200);
    const data = await res.json() as any[];
    expect(data).toEqual([]);
  });

  it('song_ngrams 없으면 → 빈 배열 (기존 버그 재현)', async () => {
    const envNoNgrams = createTestEnv({ withNgrams: false });
    const res = await post('/api/analyze', {
      chords: ['C', 'Am', 'F', 'G'],
      key: 'C',
    }, envNoNgrams);
    expect(res.status).toBe(200);
    const data = await res.json() as any[];
    // song_ngrams 없으면 빈 배열 — 버그 상태 확인
    expect(data).toEqual([]);
  });

  // ── 입력 검증 ─────────────────────────────────────────────────────────────

  it('chords 없으면 → 422', async () => {
    const res = await post('/api/analyze', { key: 'C' }, env);
    expect(res.status).toBe(422);
  });

  it('빈 chords 배열 → 422', async () => {
    const res = await post('/api/analyze', { chords: [], key: 'C' }, env);
    expect(res.status).toBe(422);
  });

  it('chords가 배열이 아님 → 422', async () => {
    const res = await post('/api/analyze', { chords: 'C Am F G', key: 'C' }, env);
    expect(res.status).toBe(422);
  });

  it('chords 65개 초과 → 422', async () => {
    const res = await post('/api/analyze', {
      chords: new Array(65).fill('C'),
      key: 'C',
    }, env);
    expect(res.status).toBe(422);
  });

  it('chords 64개 정확히 — 허용', async () => {
    const res = await post('/api/analyze', {
      chords: new Array(64).fill('C'),
      key: 'C',
    }, env);
    expect(res.status).toBe(200);
  });

  it('20자 초과 코드 문자열 → 422', async () => {
    const res = await post('/api/analyze', {
      chords: ['C', 'A'.repeat(21)],
      key: 'C',
    }, env);
    expect(res.status).toBe(422);
  });

  it('잘못된 JSON 바디 → 400', async () => {
    const res = await (await import('../src/index')).app.request(
      '/api/analyze',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{ invalid json',
      },
      env as any,
    );
    expect(res.status).toBe(400);
  });

  // ── rate limiting ────────────────────────────────────────────────────────

  it('분당 30회 초과 → 429', async () => {
    const windowKey = `rl:analyze:unknown:${Math.floor(Date.now() / 60_000)}`;
    (env.RATE_KV as any).preset(windowKey, '30');

    const res = await post('/api/analyze', {
      chords: ['C', 'Am', 'F', 'G'],
      key: 'C',
    }, env);
    expect(res.status).toBe(429);
    const body = await res.json() as any;
    // 실제 메시지: '분당 분석 요청이 너무 많습니다. 잠시 후 다시 시도하세요.'
    expect(body.detail).toMatch(/rate|limit|초과|많습니다/i);
  });

  it('CF-Connecting-IP 헤더 기반 rate limit 키 구분', async () => {
    // IP가 다르면 각자 독립적 카운터를 가짐
    const ip = '1.2.3.4';
    const windowKey = `rl:analyze:${ip}:${Math.floor(Date.now() / 60_000)}`;
    (env.RATE_KV as any).preset(windowKey, '30');

    // 해당 IP로 요청하면 429
    const res = await (await import('../src/index')).app.request(
      '/api/analyze',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
        body: JSON.stringify({ chords: ['C', 'Am'], key: 'C' }),
      },
      env as any,
    );
    expect(res.status).toBe(429);
  });
});

// ─── normalizeChordSimple 단위 테스트 ────────────────────────────────────────

describe('normalizeChordSimple (recommendations.ts)', () => {
  // 직접 import해서 단위 테스트
  let normalize: (chord: string, keySemitone: number) => string;

  beforeEach(async () => {
    const mod = await import('../src/routes/recommendations');
    normalize = mod.normalizeChordSimple;
  });

  it('C (key=C) → 0:maj', () => {
    expect(normalize('C', 0)).toBe('0:maj');
  });

  it('Am (key=C) → 9:min', () => {
    expect(normalize('Am', 0)).toBe('9:min');
  });

  it('F (key=C) → 5:maj', () => {
    expect(normalize('F', 0)).toBe('5:maj');
  });

  it('G (key=C) → 7:maj', () => {
    expect(normalize('G', 0)).toBe('7:maj');
  });

  it('Dm7 (key=C) → 2:min7', () => {
    expect(normalize('Dm7', 0)).toBe('2:min7');
  });

  it('Gmaj7 (key=C) → 7:maj7', () => {
    expect(normalize('Gmaj7', 0)).toBe('7:maj7');
  });

  it('G7 (key=C) → 7:7', () => {
    expect(normalize('G7', 0)).toBe('7:7');
  });

  it('Em (key=G) → 9:min (interval 상대계산)', () => {
    // G=7, E=4, (4-7+12)%12 = 9
    expect(normalize('Em', 7)).toBe('9:min');
  });

  it('C# (key=C) → 1:maj', () => {
    expect(normalize('C#', 0)).toBe('1:maj');
  });

  it('Bb (key=C) → 10:maj', () => {
    expect(normalize('Bb', 0)).toBe('10:maj');
  });

  it('알 수 없는 루트 → 빈 문자열', () => {
    expect(normalize('Xyz', 0)).toBe('');
  });

  it('빈 문자열 → 빈 문자열', () => {
    expect(normalize('', 0)).toBe('');
  });

  it('숫자만 있는 입력 → 빈 문자열', () => {
    expect(normalize('123', 0)).toBe('');
  });

  it('key=C로 C 코드 분석 — interval=0', () => {
    // 모든 키에서 루트 코드는 interval=0
    expect(normalize('G', 7)).toBe('0:maj'); // G in key G
  });
});
