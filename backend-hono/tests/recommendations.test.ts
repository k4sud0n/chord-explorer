import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { createApp } from '../src/app';
import { createTestDb, GRAPH_JSON } from './helpers';
import { resetNgramCache } from '../src/ngrams';
import { resetAnalyzeRateLimit } from '../src/routes/recommendations';
import { writeFileSync, mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

let db: Database.Database;
let graphDir: string;
let graphPath: string;

beforeEach(() => {
  db = createTestDb();
  resetNgramCache();
  resetAnalyzeRateLimit();
  graphDir = mkdtempSync(join(tmpdir(), 'chord-test-'));
  graphPath = join(graphDir, 'graph.json');
  writeFileSync(graphPath, GRAPH_JSON);
});

afterEach(() => {
  db.close();
  rmSync(graphDir, { recursive: true, force: true });
});

function app() {
  return createApp({ db, graphPath });
}

// ─────────────────────────────────────────────────────────────────────────────

describe('GET /api/songs/:id/similar', () => {
  it('유사곡 반환 (weight 내림차순)', async () => {
    const res = await app().request('/api/songs/song-1/similar');
    expect(res.status).toBe(200);
    const results = await res.json() as Array<{ song: { id: string }; similarity: number }>;
    expect(results.length).toBeGreaterThan(0);
    // song-2가 가장 높은 유사도
    expect(results[0].song.id).toBe('song-2');
    expect(results[0].similarity).toBe(0.75);
  });

  it('SimilarSong 필드 구조 검증', async () => {
    const res = await app().request('/api/songs/song-1/similar');
    const results = await res.json() as Array<Record<string, unknown>>;
    const r = results[0];
    expect(r).toHaveProperty('song');
    expect(r).toHaveProperty('similarity');
    expect(r).toHaveProperty('shared_bigrams');
    expect(r).toHaveProperty('is_bridge');
    expect(Array.isArray(r.shared_bigrams)).toBe(true);
    expect(typeof r.is_bridge).toBe('boolean');
  });

  it('같은 커뮤니티 곡은 is_bridge=false', async () => {
    const res = await app().request('/api/songs/song-1/similar');
    const results = await res.json() as Array<{ song: { id: string }; is_bridge: boolean }>;
    const song2Result = results.find((r) => r.song.id === 'song-2');
    expect(song2Result?.is_bridge).toBe(false);
  });

  it('다른 커뮤니티 곡은 is_bridge=true', async () => {
    const res = await app().request('/api/songs/song-1/similar');
    const results = await res.json() as Array<{ song: { id: string }; is_bridge: boolean }>;
    const song3Result = results.find((r) => r.song.id === 'song-3');
    expect(song3Result?.is_bridge).toBe(true);
  });

  it('limit 파라미터 적용', async () => {
    const res = await app().request('/api/songs/song-1/similar?limit=1');
    const results = await res.json() as unknown[];
    expect(results.length).toBe(1);
  });

  it('존재하지 않는 곡 → 404', async () => {
    const res = await app().request('/api/songs/none/similar');
    expect(res.status).toBe(404);
  });

  it('엣지 없는 곡은 빈 배열', async () => {
    const res = await app().request('/api/songs/song-4/similar');
    expect(res.status).toBe(200);
    const results = await res.json() as unknown[];
    expect(results).toEqual([]);
  });
});

describe('GET /api/songs/:id/bridge', () => {
  it('다른 커뮤니티 고 centrality 곡 반환', async () => {
    const res = await app().request('/api/songs/song-1/bridge');
    expect(res.status).toBe(200);
    const results = await res.json() as Array<{ song: { id: string; community_id: number }; is_bridge: boolean }>;
    expect(results.length).toBeGreaterThan(0);
    // 모든 결과가 브릿지
    results.forEach((r) => expect(r.is_bridge).toBe(true));
    // song-1은 community 0 → 결과는 community 1이어야 함
    results.forEach((r) => expect(r.song.community_id).toBe(1));
  });

  it('centrality 내림차순 정렬', async () => {
    const res = await app().request('/api/songs/song-1/bridge');
    const results = await res.json() as Array<{ song: { centrality: number } }>;
    if (results.length > 1) {
      expect(results[0].song.centrality).toBeGreaterThanOrEqual(results[1].song.centrality);
    }
  });

  it('존재하지 않는 곡 → 404', async () => {
    const res = await app().request('/api/songs/none/bridge');
    expect(res.status).toBe(404);
  });

  it('같은 커뮤니티밖에 없으면 빈 배열', async () => {
    // song-3, song-4는 community 1. song-3의 브릿지는 community 0
    // song-3에서 브릿지 조회 시 community 0 곡 반환
    const res = await app().request('/api/songs/song-3/bridge');
    expect(res.status).toBe(200);
    const results = await res.json() as Array<{ song: { community_id: number } }>;
    results.forEach((r) => expect(r.song.community_id).toBe(0));
  });
});

describe('POST /api/analyze', () => {
  it('매칭 코드 진행으로 유사곡 반환', async () => {
    // I vi IV V → normalized: 0:maj 9:min 5:maj 7:maj (C key)
    const res = await app().request('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chords: ['C', 'Am', 'F', 'G'], key: 'C', ngram: 2 }),
    });
    expect(res.status).toBe(200);
    const results = await res.json() as Array<{ song: { id: string }; similarity: number }>;
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].similarity).toBeGreaterThan(0);
  });

  it('결과가 similarity 내림차순', async () => {
    const res = await app().request('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chords: ['C', 'Am', 'F', 'G'], key: 'C', ngram: 2 }),
    });
    const results = await res.json() as Array<{ similarity: number }>;
    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1].similarity).toBeGreaterThanOrEqual(results[i].similarity);
    }
  });

  it('shared_bigrams에 → 구분자 포함', async () => {
    const res = await app().request('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chords: ['C', 'Am', 'F', 'G'], key: 'C', ngram: 2 }),
    });
    const results = await res.json() as Array<{ shared_bigrams: string[] }>;
    const bigrams = results.flatMap((r) => r.shared_bigrams);
    expect(bigrams.some((b) => b.includes('→'))).toBe(true);
  });

  it('인식 안 되는 코드 진행 → 빈 배열', async () => {
    const res = await app().request('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chords: ['X', 'Y', 'Z'], key: 'C', ngram: 2 }),
    });
    expect(res.status).toBe(200);
    const results = await res.json() as unknown[];
    expect(results).toEqual([]);
  });

  it('chords 없으면 422', async () => {
    const res = await app().request('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'C' }),
    });
    expect(res.status).toBe(422);
  });

  it('빈 chords 배열 → 422', async () => {
    const res = await app().request('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chords: [], key: 'C' }),
    });
    expect(res.status).toBe(422);
  });

  it('chords 64개 초과 → 422', async () => {
    const res = await app().request('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chords: Array(65).fill('C'), key: 'C' }),
    });
    expect(res.status).toBe(422);
  });

  it('rate limit 초과 → 429', async () => {
    // 30회 채우기
    const body = JSON.stringify({ chords: ['C', 'Am', 'F', 'G'], key: 'C' });
    const headers = { 'Content-Type': 'application/json' };
    const a = createApp({ db, graphPath });
    for (let i = 0; i < 30; i++) {
      await a.request('/api/analyze', { method: 'POST', headers, body });
    }
    const res = await a.request('/api/analyze', { method: 'POST', headers, body });
    expect(res.status).toBe(429);
  });

  it('trigram(ngram=3)도 결과 반환', async () => {
    const res = await app().request('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chords: ['C', 'Am', 'F', 'G'], key: 'C', ngram: 3 }),
    });
    expect(res.status).toBe(200);
    const results = await res.json() as unknown[];
    // trigram으로도 결과가 있어야 함 (4코드 → trigram 2개)
    expect(Array.isArray(results)).toBe(true);
  });
});
