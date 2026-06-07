import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { createApp } from '../src/app';
import { createTestDb, GRAPH_JSON } from './helpers';
import { resetNgramCache } from '../src/ngrams';
import { resetAiRateLimit } from '../src/routes/ai';
import { writeFileSync, mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

let db: Database.Database;
let graphDir: string;
let graphPath: string;

beforeEach(() => {
  db = createTestDb();
  resetNgramCache();
  resetAiRateLimit();
  graphDir = mkdtempSync(join(tmpdir(), 'chord-test-'));
  graphPath = join(graphDir, 'graph.json');
  writeFileSync(graphPath, GRAPH_JSON);
  vi.restoreAllMocks();
});

afterEach(() => {
  db.close();
  rmSync(graphDir, { recursive: true, force: true });
  vi.unstubAllGlobals();
});

// OpenRouter 성공 응답 mock
function mockFetchSuccess(payload: Record<string, unknown> = {}) {
  const defaultPayload = {
    artist: 'BTS',
    key: 'C',
    mode: 'major',
    chords: ['C:maj', 'A:min', 'F:maj', 'G:maj'],
    ...payload,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          { message: { content: JSON.stringify(defaultPayload) } },
        ],
      }),
    } as unknown as Response),
  );
}

function app(key = 'test-key') {
  return createApp({
    db,
    graphPath,
    openrouterKey: key,
    openrouterModel: 'test-model',
  });
}

// ─────────────────────────────────────────────────────────────────────────────

describe('POST /api/ai/analyze', () => {
  it('API 키 없으면 503', async () => {
    const res = await app('').request('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Dynamite', artist: 'BTS' }),
    });
    expect(res.status).toBe(503);
  });

  it('title 없으면 422', async () => {
    mockFetchSuccess();
    const res = await app().request('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artist: 'BTS' }),
    });
    expect(res.status).toBe(422);
  });

  it('OpenRouter 성공 → AiAnalysisResult 반환', async () => {
    mockFetchSuccess();
    const res = await app().request('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Test Song', artist: 'Test Artist' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body).toHaveProperty('title');
    expect(body).toHaveProperty('artist');
    expect(body).toHaveProperty('key');
    expect(body).toHaveProperty('mode');
    expect(Array.isArray(body.raw_chords)).toBe(true);
    expect(Array.isArray(body.normalized_chords)).toBe(true);
    expect(Array.isArray(body.similar_songs)).toBe(true);
    expect(body).toHaveProperty('model_used');
    expect(body).toHaveProperty('cached');
    expect(body.source).toBe('ai');
  });

  it('첫 요청 후 cached=true 반환', async () => {
    mockFetchSuccess();
    const body = JSON.stringify({ title: 'Cache Test', artist: 'Artist' });
    const headers = { 'Content-Type': 'application/json' };
    const a = app();

    const first = await a.request('/api/ai/analyze', { method: 'POST', headers, body });
    expect(first.status).toBe(200);
    const firstBody = await first.json() as { cached: boolean };
    expect(firstBody.cached).toBe(false);

    // 두 번째 호출: fetch가 호출되지 않아야 함
    vi.unstubAllGlobals();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('should not call')));

    const second = await a.request('/api/ai/analyze', { method: 'POST', headers, body });
    expect(second.status).toBe(200);
    const secondBody = await second.json() as { cached: boolean };
    expect(secondBody.cached).toBe(true);
  });

  it('AI가 error 반환 → 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ error: 'unknown' }) } }],
        }),
      } as unknown as Response),
    );

    const res = await app().request('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Unknown Song XYZ123' }),
    });
    expect(res.status).toBe(404);
  });

  it('OpenRouter 429 → 429 전달', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({}),
      } as unknown as Response),
    );

    const res = await app().request('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Rate Limited Song' }),
    });
    expect(res.status).toBe(429);
  });

  it('rate limit 초과 → 429', async () => {
    mockFetchSuccess();
    const headers = { 'Content-Type': 'application/json' };
    const a = app();

    // 20회 채우기 (각각 다른 title로 캐시 미스 유도)
    for (let i = 0; i < 20; i++) {
      await a.request('/api/ai/analyze', {
        method: 'POST',
        headers,
        body: JSON.stringify({ title: `Song ${i}` }),
      });
    }

    const res = await a.request('/api/ai/analyze', {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'One More Song' }),
    });
    expect(res.status).toBe(429);
  });

  it('similar_songs가 유사도 내림차순', async () => {
    mockFetchSuccess({ chords: ['C:maj', 'A:min', 'F:maj', 'G:maj'] });
    const res = await app().request('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Similarity Order Test' }),
    });
    const body = await res.json() as { similar_songs: Array<{ similarity: number }> };
    const sims = body.similar_songs.map((s) => s.similarity);
    for (let i = 1; i < sims.length; i++) {
      expect(sims[i - 1]).toBeGreaterThanOrEqual(sims[i]);
    }
  });

  it('OpenRouter 비정상 응답 → 502', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({}),
      } as unknown as Response),
    );

    const res = await app().request('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Error Song' }),
    });
    expect(res.status).toBe(502);
  });
});
