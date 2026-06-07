import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { createApp } from '../src/app';
import { createTestDb, GRAPH_JSON } from './helpers';
import { resetNgramCache } from '../src/ngrams';
import { writeFileSync, mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

let db: Database.Database;
let graphDir: string;
let graphPath: string;

beforeEach(() => {
  db = createTestDb();
  resetNgramCache();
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

describe('GET /', () => {
  it('API 루트 응답', async () => {
    const res = await app().request('/');
    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, string>;
    expect(body.message).toBe('Chord Explorer API');
  });
});

describe('GET /health', () => {
  it('상태 ok 반환', async () => {
    const res = await app().request('/health');
    expect(res.status).toBe(200);
    const body = await res.json() as { status: string; db_ready: boolean };
    expect(body.status).toBe('ok');
    expect(body.db_ready).toBe(true);
  });
});

describe('GET /api/songs', () => {
  it('전체 목록 반환 (centrality 내림차순)', async () => {
    const res = await app().request('/api/songs');
    expect(res.status).toBe(200);
    const songs = await res.json() as Array<{ id: string; centrality: number }>;
    expect(songs.length).toBe(4);
    // centrality 내림차순 확인
    expect(songs[0].centrality).toBeGreaterThanOrEqual(songs[1].centrality);
    expect(songs[1].centrality).toBeGreaterThanOrEqual(songs[2].centrality);
  });

  it('q 파라미터로 제목 검색', async () => {
    const res = await app().request('/api/songs?q=Dynamite');
    expect(res.status).toBe(200);
    const songs = await res.json() as Array<{ id: string; title: string }>;
    expect(songs.length).toBe(1);
    expect(songs[0].title).toBe('Dynamite');
  });

  it('q 파라미터로 아티스트 검색', async () => {
    const res = await app().request('/api/songs?q=Eagles');
    expect(res.status).toBe(200);
    const songs = await res.json() as Array<{ artist: string }>;
    expect(songs.length).toBe(1);
    expect(songs[0].artist).toBe('Eagles');
  });

  it('limit 파라미터 적용', async () => {
    const res = await app().request('/api/songs?limit=2');
    expect(res.status).toBe(200);
    const songs = await res.json() as unknown[];
    expect(songs.length).toBe(2);
  });

  it('offset 파라미터 적용', async () => {
    const all = await (await app().request('/api/songs')).json() as Array<{ id: string }>;
    const paged = await (await app().request('/api/songs?limit=2&offset=2')).json() as Array<{ id: string }>;
    expect(paged.length).toBe(2);
    expect(paged[0].id).toBe(all[2].id);
  });

  it('SongSummary 필드 구조 검증', async () => {
    const res = await app().request('/api/songs?q=Dynamite');
    const songs = await res.json() as Array<Record<string, unknown>>;
    const s = songs[0];
    expect(s).toHaveProperty('id');
    expect(s).toHaveProperty('title');
    expect(s).toHaveProperty('artist');
    expect(s).toHaveProperty('key');
    expect(s).toHaveProperty('mode');
    expect(s).toHaveProperty('community_id');
    expect(s).toHaveProperty('centrality');
    expect(s).toHaveProperty('degree');
    expect(s).toHaveProperty('source');
    // SongDetail 전용 필드는 없어야 함
    expect(s).not.toHaveProperty('normalized_chords');
    expect(s).not.toHaveProperty('raw_chords');
  });
});

describe('GET /api/songs/:id', () => {
  it('존재하는 곡 반환', async () => {
    const res = await app().request('/api/songs/song-1');
    expect(res.status).toBe(200);
    const song = await res.json() as Record<string, unknown>;
    expect(song.id).toBe('song-1');
    expect(song.title).toBe('Dynamite');
    expect(song.artist).toBe('BTS');
  });

  it('SongDetail 필드 포함 (normalized_chords, raw_chords)', async () => {
    const res = await app().request('/api/songs/song-1');
    const song = await res.json() as Record<string, unknown>;
    expect(Array.isArray(song.normalized_chords)).toBe(true);
    expect(Array.isArray(song.raw_chords)).toBe(true);
    expect((song.normalized_chords as string[]).length).toBeGreaterThan(0);
  });

  it('raw_chords가 {root, quality} 객체 배열', async () => {
    const res = await app().request('/api/songs/song-1');
    const song = await res.json() as { raw_chords: Array<{ root: string; quality: string }> };
    expect(song.raw_chords[0]).toHaveProperty('root');
    expect(song.raw_chords[0]).toHaveProperty('quality');
  });

  it('존재하지 않는 곡 → 404', async () => {
    const res = await app().request('/api/songs/non-existent');
    expect(res.status).toBe(404);
  });
});
