import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { songsRouter } from './routes/songs';
import { recommendationsRouter } from './routes/recommendations';
import { graphRouter } from './routes/graph';
import { aiRouter } from './routes/ai';

// ── Worker 환경 바인딩 타입 ────────────────────────────────────────────────────
export interface Env {
  /** Cloudflare D1 — SQLite 호환 DB */
  DB: D1Database;
  /** KV — graph.json 저장 */
  GRAPH_KV: KVNamespace;
  /** KV — rate limiting (fixed window) */
  RATE_KV: KVNamespace;
  /** Secret — wrangler secret put OPENROUTER_API_KEY */
  OPENROUTER_API_KEY: string;
  OPENROUTER_MODEL: string;
  /** 쉼표 구분 허용 오리진 목록 */
  ALLOWED_ORIGINS: string;
}

const app = new Hono<{ Bindings: Env }>();

// 요청 로깅
app.use('*', logger());

// CORS — 환경변수 기반 오리진
app.use('*', async (c, next) => {
  const origins = (c.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return cors({
    origin: origins,
    allowMethods: ['GET', 'POST'],
    allowHeaders: ['Content-Type', 'Authorization'],
  })(c, next);
});

app.get('/', (c) =>
  c.json({ message: 'Chord Explorer API', docs: '/docs' }),
);

// DB 연결 실제 확인
app.get('/health', async (c) => {
  let dbReady = false;
  try {
    await c.env.DB.prepare('SELECT 1').first();
    dbReady = true;
  } catch {
    /* D1 미연결 */
  }
  return c.json({ status: 'ok', db_ready: dbReady });
});

app.route('/api/songs', songsRouter);
app.route('/api', recommendationsRouter);
app.route('/api/graph', graphRouter);
app.route('/api/ai', aiRouter);

// 테스트에서 import 가능하도록 export
export { app };
export default { fetch: app.fetch };
