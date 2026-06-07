import { describe, it, expect, beforeEach } from 'vitest';
import { createTestEnv, get, TestEnv } from './helpers';

describe('GET /api/songs', () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  it('전체 목록 반환 — centrality 내림차순', async () => {
    const res = await get('/api/songs', env);
    expect(res.status).toBe(200);
    const data = await res.json() as any[];
    expect(data.length).toBe(4);
    // centrality: song_c(0.8) > song_a(0.5) > song_b(0.3) > song_d(0.2)
    expect(data[0].id).toBe('song_c');
    expect(data[1].id).toBe('song_a');
    expect(data[2].id).toBe('song_b');
    expect(data[3].id).toBe('song_d');
  });

  it('SongSummary 필드 구조 검증', async () => {
    const res = await get('/api/songs', env);
    const [song] = await res.json() as any[];
    expect(song).toHaveProperty('id');
    expect(song).toHaveProperty('title');
    expect(song).toHaveProperty('artist');
    expect(song).toHaveProperty('key');
    expect(song).toHaveProperty('mode');
    expect(song).toHaveProperty('community_id');
    expect(song).toHaveProperty('centrality');
    expect(song).toHaveProperty('degree');
    expect(song).toHaveProperty('source');
    // SongSummary에는 normalized_chords, raw_chords 없어야 함
    expect(song).not.toHaveProperty('normalized_chords');
    expect(song).not.toHaveProperty('raw_chords');
  });

  it('제목 검색 (q 파라미터)', async () => {
    const res = await get('/api/songs?q=Alpha', env);
    expect(res.status).toBe(200);
    const data = await res.json() as any[];
    expect(data.length).toBe(1);
    expect(data[0].id).toBe('song_a');
  });

  it('아티스트 검색', async () => {
    const res = await get('/api/songs?q=Artist+Two', env);
    const data = await res.json() as any[];
    expect(data.length).toBe(1);
    expect(data[0].id).toBe('song_b');
  });

  it('검색어가 제목·아티스트 모두에 없으면 빈 배열', async () => {
    const res = await get('/api/songs?q=NoSuchSong', env);
    const data = await res.json() as any[];
    expect(data).toEqual([]);
  });

  it('검색은 대소문자 무시', async () => {
    const res = await get('/api/songs?q=alpha', env);
    const data = await res.json() as any[];
    expect(data.length).toBe(1);
    expect(data[0].id).toBe('song_a');
  });

  it('limit 파라미터 적용', async () => {
    const res = await get('/api/songs?limit=2', env);
    const data = await res.json() as any[];
    expect(data.length).toBe(2);
  });

  it('limit=100 상한 적용 — 4곡만 있으니 4개 반환', async () => {
    const res = await get('/api/songs?limit=200', env);
    const data = await res.json() as any[];
    expect(data.length).toBe(4); // 100이 상한이지만 곡이 4개
  });

  it('offset 파라미터 페이지네이션', async () => {
    const res1 = await get('/api/songs?limit=2&offset=0', env);
    const res2 = await get('/api/songs?limit=2&offset=2', env);
    const p1 = await res1.json() as any[];
    const p2 = await res2.json() as any[];
    expect(p1.length).toBe(2);
    expect(p2.length).toBe(2);
    // 두 페이지의 ID가 겹치지 않아야 함
    const ids1 = new Set(p1.map((s: any) => s.id));
    const ids2 = new Set(p2.map((s: any) => s.id));
    for (const id of ids2) {
      expect(ids1.has(id)).toBe(false);
    }
  });

  it('offset이 전체 곡 수를 초과하면 빈 배열', async () => {
    const res = await get('/api/songs?offset=100', env);
    const data = await res.json() as any[];
    expect(data).toEqual([]);
  });

  it('음수 offset은 0으로 클램프', async () => {
    const res = await get('/api/songs?offset=-5', env);
    const data = await res.json() as any[];
    expect(data.length).toBe(4);
  });

  it('LIKE 특수문자(%, _) 검색어 이스케이프 — 오류 없이 처리', async () => {
    const res = await get('/api/songs?q=%25unsafe%25', env);
    expect(res.status).toBe(200);
    const data = await res.json() as any[];
    expect(Array.isArray(data)).toBe(true);
  });
});

describe('GET /api/songs/:id', () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  it('존재하는 곡 — SongDetail 반환', async () => {
    const res = await get('/api/songs/song_a', env);
    expect(res.status).toBe(200);
    const song = await res.json() as any;
    expect(song.id).toBe('song_a');
    expect(song.title).toBe('Song Alpha');
  });

  it('SongDetail 필드 구조 검증 (normalized_chords, raw_chords 포함)', async () => {
    const res = await get('/api/songs/song_a', env);
    const song = await res.json() as any;
    expect(Array.isArray(song.normalized_chords)).toBe(true);
    expect(Array.isArray(song.raw_chords)).toBe(true);
    expect(song.normalized_chords.length).toBeGreaterThan(0);
    expect(song.raw_chords[0]).toHaveProperty('root');
    expect(song.raw_chords[0]).toHaveProperty('quality');
  });

  it('normalized_chords 값 검증', async () => {
    const res = await get('/api/songs/song_a', env);
    const song = await res.json() as any;
    expect(song.normalized_chords).toEqual(['0:maj', '9:min', '5:maj', '7:maj']);
  });

  it('존재하지 않는 ID → 404', async () => {
    const res = await get('/api/songs/nonexistent_id', env);
    expect(res.status).toBe(404);
    const body = await res.json() as any;
    expect(body).toHaveProperty('detail');
  });

  it('모든 테스트 곡 조회 가능', async () => {
    for (const id of ['song_a', 'song_b', 'song_c', 'song_d']) {
      const res = await get(`/api/songs/${id}`, env);
      expect(res.status).toBe(200);
      const song = await res.json() as any;
      expect(song.id).toBe(id);
    }
  });

  it('source 필드 반환', async () => {
    const res = await get('/api/songs/song_a', env);
    const song = await res.json() as any;
    expect(song.source).toBe('test');
  });
});
