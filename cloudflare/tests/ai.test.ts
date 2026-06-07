import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { createTestEnv, post, TestEnv } from './helpers';

// ─── AI 분석 라우트 테스트 ───────────────────────────────────────────────────

/** OpenRouter 성공 응답 생성 헬퍼 */
function mockOpenRouterSuccess(data: object) {
  return vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      choices: [
        {
          message: {
            content: JSON.stringify(data),
          },
        },
      ],
    }),
  });
}

const VALID_AI_RESPONSE = {
  artist: 'Test Artist',
  key: 'C',
  mode: 'major',
  chords: ['C:maj', 'A:min', 'F:maj', 'G:maj'],
};

describe('POST /api/ai/analyze', () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv({ withNgrams: true });
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // ── 기본 요청 성공 ────────────────────────────────────────────────────────

  it('정상 분석 — 200 반환 및 결과 구조', async () => {
    vi.stubGlobal('fetch', mockOpenRouterSuccess(VALID_AI_RESPONSE));

    const res = await post('/api/ai/analyze', { title: 'Test Song', artist: 'Test Artist' }, env);
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data).toHaveProperty('title');
    expect(data).toHaveProperty('artist');
    expect(data).toHaveProperty('key');
    expect(data).toHaveProperty('mode');
    expect(data).toHaveProperty('raw_chords');
    expect(data).toHaveProperty('normalized_chords');
    expect(data).toHaveProperty('similar_songs');
    expect(data).toHaveProperty('model_used');
    expect(data).toHaveProperty('cached');
    expect(data).toHaveProperty('source');
  });

  it('raw_chords 형식 검증 (root, quality)', async () => {
    vi.stubGlobal('fetch', mockOpenRouterSuccess(VALID_AI_RESPONSE));
    const res = await post('/api/ai/analyze', { title: 'Test Song' }, env);
    const data = await res.json() as any;
    expect(Array.isArray(data.raw_chords)).toBe(true);
    expect(data.raw_chords.length).toBeGreaterThan(0);
    expect(data.raw_chords[0]).toHaveProperty('root');
    expect(data.raw_chords[0]).toHaveProperty('quality');
  });

  it('첫 요청 → cached=false', async () => {
    vi.stubGlobal('fetch', mockOpenRouterSuccess(VALID_AI_RESPONSE));
    const res = await post('/api/ai/analyze', { title: 'Fresh Song', artist: 'New Artist' }, env);
    const data = await res.json() as any;
    expect(data.cached).toBe(false);
  });

  it('같은 곡 두 번 요청 → 두 번째는 cached=true', async () => {
    vi.stubGlobal('fetch', mockOpenRouterSuccess(VALID_AI_RESPONSE));

    await post('/api/ai/analyze', { title: 'Cache Test Song', artist: 'Cache Artist' }, env);
    // 두 번째 요청 — fetch는 호출되면 안 됨
    const fetchMock = vi.fn(); // 두 번째엔 호출 안 돼야 함
    vi.stubGlobal('fetch', fetchMock);

    const res2 = await post('/api/ai/analyze', { title: 'Cache Test Song', artist: 'Cache Artist' }, env);
    const data2 = await res2.json() as any;
    expect(data2.cached).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('제목만으로도 캐시 히트 (아티스트 없이)', async () => {
    vi.stubGlobal('fetch', mockOpenRouterSuccess(VALID_AI_RESPONSE));
    await post('/api/ai/analyze', { title: 'Cache By Title' }, env);

    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res2 = await post('/api/ai/analyze', { title: 'Cache By Title' }, env);
    const data2 = await res2.json() as any;
    expect(data2.cached).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('AI가 artist 반환하면 finalArtist에 반영', async () => {
    vi.stubGlobal('fetch', mockOpenRouterSuccess({
      ...VALID_AI_RESPONSE,
      artist: 'AI Detected Artist',
    }));
    // 아티스트 없이 요청
    const res = await post('/api/ai/analyze', { title: 'Unknown Artist Song' }, env);
    const data = await res.json() as any;
    expect(data.artist).toBe('AI Detected Artist');
  });

  it('similar_songs 배열 반환', async () => {
    vi.stubGlobal('fetch', mockOpenRouterSuccess(VALID_AI_RESPONSE));
    const res = await post('/api/ai/analyze', { title: 'Song', artist: 'Art' }, env);
    const data = await res.json() as any;
    expect(Array.isArray(data.similar_songs)).toBe(true);
  });

  it('source 필드가 "ai"', async () => {
    vi.stubGlobal('fetch', mockOpenRouterSuccess(VALID_AI_RESPONSE));
    const res = await post('/api/ai/analyze', { title: 'X', artist: 'Y' }, env);
    const data = await res.json() as any;
    expect(data.source).toBe('ai');
  });

  // ── Markdown 코드 펜스 처리 ──────────────────────────────────────────────

  it('마크다운 코드펜스로 감싼 JSON도 파싱 성공', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{
          message: {
            content: '```json\n' + JSON.stringify(VALID_AI_RESPONSE) + '\n```',
          },
        }],
      }),
    }));
    const res = await post('/api/ai/analyze', { title: 'Markdown Song' }, env);
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data.key).toBe('C');
  });

  // ── 입력 검증 ─────────────────────────────────────────────────────────────

  it('title 없으면 → 422', async () => {
    const res = await post('/api/ai/analyze', { artist: 'Test' }, env);
    expect(res.status).toBe(422);
    const body = await res.json() as any;
    expect(body).toHaveProperty('detail');
  });

  it('title이 빈 문자열 → 422', async () => {
    const res = await post('/api/ai/analyze', { title: '' }, env);
    expect(res.status).toBe(422);
  });

  it('잘못된 JSON 바디 → 400', async () => {
    const res = await (await import('../src/index')).app.request(
      '/api/ai/analyze',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{ bad json',
      },
      env as any,
    );
    expect(res.status).toBe(400);
  });

  // ── API 키 없음 ──────────────────────────────────────────────────────────

  it('OPENROUTER_API_KEY 없으면 → 503', async () => {
    const noKeyEnv = { ...env, OPENROUTER_API_KEY: '' } as TestEnv;
    const res = await post('/api/ai/analyze', { title: 'Test' }, noKeyEnv);
    expect(res.status).toBe(503);
    const body = await res.json() as any;
    expect(body.detail).toMatch(/key|키/i);
  });

  // ── OpenRouter 오류 처리 ─────────────────────────────────────────────────

  it('OpenRouter 429 → 429 전달', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({}),
    }));
    const res = await post('/api/ai/analyze', { title: 'Rate Limited Song' }, env);
    expect(res.status).toBe(429);
  });

  it('OpenRouter 500 → 502 반환', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({}),
    }));
    const res = await post('/api/ai/analyze', { title: 'Error Song' }, env);
    expect(res.status).toBe(502);
  });

  it('OpenRouter 네트워크 오류 → 502', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network Error')));
    const res = await post('/api/ai/analyze', { title: 'Network Error Song' }, env);
    expect(res.status).toBe(502);
  });

  it('OpenRouter 타임아웃 (TimeoutError) → 504', async () => {
    const timeoutError = Object.assign(new Error('Timeout'), { name: 'TimeoutError' });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(timeoutError));
    const res = await post('/api/ai/analyze', { title: 'Timeout Song' }, env);
    expect(res.status).toBe(504);
  });

  it('AI가 곡을 모르면 (error 응답) → 404', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{
          message: { content: JSON.stringify({ error: 'unknown' }) },
        }],
      }),
    }));
    const res = await post('/api/ai/analyze', { title: 'Unknown Song XYZ123' }, env);
    expect(res.status).toBe(404);
  });

  it('OpenRouter choices 비어있으면 → 502', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [] }),
    }));
    const res = await post('/api/ai/analyze', { title: 'No Choice Song' }, env);
    expect(res.status).toBe(502);
  });

  it('응답 JSON 파싱 불가 → 502', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{
          message: { content: 'not json at all' },
        }],
      }),
    }));
    const res = await post('/api/ai/analyze', { title: 'Bad JSON Song' }, env);
    expect(res.status).toBe(502);
  });

  // ── rate limiting ─────────────────────────────────────────────────────────

  it('분당 20회 초과 → 429', async () => {
    const windowKey = `rl:ai:unknown:${Math.floor(Date.now() / 60_000)}`;
    (env.RATE_KV as any).preset(windowKey, '20');

    const res = await post('/api/ai/analyze', { title: 'Rate Test' }, env);
    expect(res.status).toBe(429);
    const body = await res.json() as any;
    expect(body.detail).toMatch(/rate|limit|초과/i);
  });
});
