import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import type { DbInstance as DatabaseSync } from './sqlite';
import { createSongsRouter } from './routes/songs';
import { createRecommendationsRouter } from './routes/recommendations';
import { createGraphRouter } from './routes/graph';
import { createAiRouter } from './routes/ai';

export type AppOptions = {
  db: DatabaseSync;
  graphPath: string;
  allowedOrigins?: string[];
  openrouterKey?: string;
  openrouterModel?: string;
};

export function createApp(opts: AppOptions): Hono {
  const {
    db,
    graphPath,
    allowedOrigins = ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:3000'],
    openrouterKey = '',
    openrouterModel = 'nvidia/nemotron-3-super-120b-a12b:free',
  } = opts;

  const app = new Hono();

  app.use('*', logger());

  app.use(
    '*',
    cors({
      origin: allowedOrigins,
      allowMethods: ['GET', 'POST'],
      allowHeaders: ['Content-Type', 'Authorization'],
    }),
  );

  app.get('/', (c) => c.json({ message: 'Chord Explorer API', docs: '/docs' }));

  // DB 연결을 실제로 확인하는 헬스 엔드포인트
  app.get('/health', (c) => {
    let dbReady = false;
    try {
      db.prepare('SELECT 1').get();
      dbReady = true;
    } catch {
      // DB 미준비 상태
    }
    return c.json({ status: 'ok', db_ready: dbReady });
  });

  app.route('/api/songs', createSongsRouter(db));
  app.route('/api', createRecommendationsRouter(db));
  app.route('/api/graph', createGraphRouter(graphPath));
  app.route('/api/ai', createAiRouter(db, { key: openrouterKey, model: openrouterModel }));

  return app;
}
