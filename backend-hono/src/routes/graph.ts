import { Hono } from 'hono';
import { existsSync, readFileSync, statSync } from 'fs';
import type { GraphResponse } from '../types';

export function createGraphRouter(graphPath: string): Hono {
  const app = new Hono();

  // mtime 기반 파일 캐시
  let graphCache: GraphResponse | null = null;
  let graphMtime = 0;

  app.get('/', (c) => {
    if (!existsSync(graphPath)) {
      return c.json({ detail: 'graph.json이 없습니다. 파이프라인을 먼저 실행하세요.' }, 503);
    }

    const mtime = statSync(graphPath).mtimeMs;
    if (!graphCache || mtime !== graphMtime) {
      const raw = JSON.parse(readFileSync(graphPath, 'utf-8'));
      graphCache = {
        nodes: raw.nodes ?? [],
        edges: raw.edges ?? [],
        stats: raw.stats ?? {},
      };
      graphMtime = mtime;
    }

    return c.json(graphCache);
  });

  return app;
}
