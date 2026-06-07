import { describe, it, expect, beforeEach } from 'vitest';
import { createTestEnv, get, MockD1Database, TestEnv } from './helpers';

describe('GET /', () => {
  it('API 정보 JSON 반환', async () => {
    const env = createTestEnv();
    const res = await get('/', env);
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data).toHaveProperty('message');
    expect(data.message).toMatch(/chord explorer/i);
  });

  it('Content-Type: application/json', async () => {
    const env = createTestEnv();
    const res = await get('/', env);
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
  });
});

describe('GET /health', () => {
  it('DB 정상 — status:ok, db_ready:true', async () => {
    const env = createTestEnv();
    const res = await get('/health', env);
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data.status).toBe('ok');
    expect(data.db_ready).toBe(true);
  });

  it('DB 오류 — db_ready:false 반환 (200 status)', async () => {
    const env = createTestEnv();
    // DB를 항상 예외 던지는 mock으로 교체
    const brokenDb = {
      prepare: () => ({
        bind: () => ({
          first: async () => { throw new Error('DB Error'); },
          all: async () => { throw new Error('DB Error'); },
          run: async () => { throw new Error('DB Error'); },
        }),
        first: async () => { throw new Error('DB Error'); },
        all: async () => { throw new Error('DB Error'); },
        run: async () => { throw new Error('DB Error'); },
      }),
      batch: async () => { throw new Error('DB Error'); },
      dump: async () => new ArrayBuffer(0),
      exec: async () => { throw new Error('DB Error'); },
    } as unknown as MockD1Database;

    const brokenEnv = { ...env, DB: brokenDb } as TestEnv;
    const res = await get('/health', brokenEnv);
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data.status).toBe('ok');
    expect(data.db_ready).toBe(false);
  });
});
